import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import {
  apiRequest,
  ApiRequestError,
  resetCryptoChannelForTests,
  revokeActiveCryptoChannel,
} from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function deriveTestServerAesKey(
  serverPrivateKey: CryptoKey,
  clientPublicSpkiB64: string,
  channelId: string
): Promise<CryptoKey> {
  const clientPub = await globalThis.crypto.subtle.importKey(
    "spki",
    base64ToBytes(clientPublicSpkiB64).buffer,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    { name: "ECDH", public: clientPub },
    serverPrivateKey,
    256
  );
  const hkdfBase = await globalThis.crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(channelId),
      info: new TextEncoder().encode("vertice-api-channel-v1"),
    },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

describe("Tier 12 TDD — Correlación X-Vertice-Request-Id, Revocación de Canal, Asistente Calidad Vendedor y Resumen Claro", () => {
  beforeEach(() => {
    resetCryptoChannelForTests();
    vi.restoreAllMocks();
  });

  it("vincula cada respuesta cifrada a X-Vertice-Request-Id (AAD), bloquea respuestas cruzadas y revoca el canal en servidor", async () => {
    let handshakeCalls = 0;
    let revokeCalls = 0;
    let revokedChannelId = "";
    let currentServerKey: CryptoKey | null = null;
    let capturedCiphertextFromOtherReq = "";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const hdrs = (init?.headers ?? {}) as Record<string, string>;

        if (url.includes("/api/v1/auth/csrf/")) {
          return new Response(JSON.stringify({ csrfToken: "csrf-t12" }), { status: 200 });
        }

        if (url.includes("/api/v1/security/channel/handshake/")) {
          handshakeCalls += 1;
          const channelId = `vch-t12-${handshakeCalls}`;
          const body = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
          const serverKeyPair = await globalThis.crypto.subtle.generateKey(
            { name: "ECDH", namedCurve: "P-256" },
            true,
            ["deriveBits"]
          );
          const serverSpki = await globalThis.crypto.subtle.exportKey("spki", serverKeyPair.publicKey);
          currentServerKey = await deriveTestServerAesKey(
            serverKeyPair.privateKey,
            body.clientPublicKeySpkiB64,
            channelId
          );
          return new Response(
            JSON.stringify({
              channelId,
              serverPublicKeySpkiB64: bytesToBase64(new Uint8Array(serverSpki)),
              algorithm: "ECDH-P256-HKDF-SHA256-AES256GCM",
              expiresInSeconds: 1800,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/security/channel/revoke/")) {
          revokeCalls += 1;
          const body = JSON.parse(String(init?.body ?? "{}")) as { channelId?: string };
          revokedChannelId = body.channelId ?? "";
          return new Response(JSON.stringify({ revoked: true }), { status: 200 });
        }

        if (url.includes("/api/v1/catalog/pulse/")) {
          const reqId = hdrs["X-Vertice-Request-Id"] ?? "";
          expect(reqId.startsWith("vreq-")).toBe(true);
          const ts = Math.floor(Date.now() / 1000);
          const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
          const aad = new TextEncoder().encode(`RESP:200:/api/v1/catalog/pulse/:${ts}:${reqId}`);
          const ct = await globalThis.crypto.subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: aad },
            currentServerKey!,
            new TextEncoder().encode(JSON.stringify({ published_total: 19 }))
          );
          capturedCiphertextFromOtherReq = JSON.stringify({
            v: 1,
            alg: "A256GCM",
            iv: bytesToBase64(iv),
            ts,
            ct: bytesToBase64(new Uint8Array(ct)),
          });
          return new Response(capturedCiphertextFromOtherReq, {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Vertice-Encrypted": "1",
              "X-Vertice-Request-Id": reqId,
            },
          });
        }

        if (url.includes("/api/v1/catalog/cross-replay/")) {
          const reqId = hdrs["X-Vertice-Request-Id"] ?? "";
          const ts = Math.floor(Date.now() / 1000);
          const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
          // Atacante sella o captura respuesta de OTRA petición (vreq-attacker-other) e intenta falsificar la cabecera
          const wrongAad = new TextEncoder().encode(
            `RESP:200:/api/v1/catalog/cross-replay/:${ts}:vreq-attacker-other`
          );
          const ct = await globalThis.crypto.subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: wrongAad },
            currentServerKey!,
            new TextEncoder().encode(JSON.stringify({ poisoned: true }))
          );
          return new Response(
            JSON.stringify({
              v: 1,
              alg: "A256GCM",
              iv: bytesToBase64(iv),
              ts,
              ct: bytesToBase64(new Uint8Array(ct)),
            }),
            {
              status: 200,
              headers: {
                "Content-Type": "application/json",
                "X-Vertice-Encrypted": "1",
                "X-Vertice-Request-Id": reqId,
              },
            }
          );
        }

        return new Response("{}", { status: 200 });
      })
    );

    const pulse = await apiRequest<{ published_total: number }>("/api/v1/catalog/pulse/");
    expect(pulse.published_total).toBe(19);
    expect(handshakeCalls).toBe(1);

    // Respuesta reinyectada de otra petición falla criptográficamente en AES-GCM AAD
    await expect(apiRequest("/api/v1/catalog/cross-replay/")).rejects.toMatchObject({
      code: "response_correlation_mismatch",
    } satisfies Partial<ApiRequestError>);

    // Revocación explícita destruye el canal en servidor y obliga a nuevo handshake ECDH
    await revokeActiveCryptoChannel();
    expect(revokeCalls).toBe(1);
    expect(revokedChannelId).toBe("vch-t12-1");

    const pulseAfterRevoke = await apiRequest<{ published_total: number }>("/api/v1/catalog/pulse/");
    expect(pulseAfterRevoke.published_total).toBe(19);
    expect(handshakeCalls).toBe(2);
  });

  it("muestra el Asistente de Calidad Comercial en Mis anuncios (100 % backend) y cumple WCAG 0 violaciones", async () => {
    const user = userEvent.setup();
    const listingId = "88888888-8888-4888-8888-888888888888";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/security/channel/handshake/")) {
          return new Response("{}", { status: 404 });
        }
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-seller",
              mfaSatisfied: true,
              reauthenticatedRecently: false,
              user: {
                id: 7,
                email: "vendedor.demo@verticemotors.local",
                full_name: "Elena Vendedora",
                phone: "+34600111222",
                seller_type: "dealer",
                dealer_company_name: "Vértice Selección",
                dealer_slug: "vertice-seleccion",
                dealer_verified: true,
                role_slug: "seller",
                role_name: "Vendedor",
                permissions: ["create_own_listings", "edit_own_listings", "upload_listing_media"],
                mfa_enabled: false,
                requires_mfa: false,
                preferred_theme: "dark",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/config/public/")) {
          return new Response(
            JSON.stringify({
              version: 1,
              sections: {
                catalog_schema: {
                  allowed_fuel_types: [{ value: "hibrido", label: "Híbrido" }],
                  allowed_transmissions: [{ value: "automatico", label: "Automático" }],
                  commercial_tags: ["Certificado VÉRTICE"],
                },
                forms_workflows: { listing_min_description_chars: 40 },
                feature_flags: { favorites: true, vehicle_comparison: true, saved_searches: true, appointments: true },
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes(`/api/v1/seller/listings/${listingId}/quality-score/`)) {
          return new Response(
            JSON.stringify({
              listing_public_id: listingId,
              listing_title: "Volvo XC60 Recharge Plus",
              score_pct: 88,
              grade_label_es: "Anuncio sobresaliente",
              completed_strengths_es: [
                "Galería fotográfica amplia (4 fotos verificadas).",
                "Posicionamiento competitivo en el mercado (Buen precio).",
              ],
              next_improvements_es: [
                "Añada etiquetas de confianza (libro de mantenimiento, único propietario o garantía) si aplican.",
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/seller/listings/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: listingId,
                  slug: "volvo-xc60-recharge-plus",
                  title: "Volvo XC60 Recharge Plus",
                  category_slug: "suv-4x4",
                  category_name: "SUV y 4x4",
                  brand_name: "Volvo",
                  brand_slug: "volvo",
                  model_name: "XC60",
                  year: 2024,
                  price_eur: 44900,
                  mileage_km: 14000,
                  power_cv: 350,
                  fuel_type: "hibrido_enchufable",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: [],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_featured: false,
                  status: "published",
                  allowed_actions: ["pause", "mark_sold", "withdraw"],
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/categories/") || url.includes("/api/v1/catalog/brands/") || url.includes("/api/v1/seller/inquiries/") || url.includes("/api/v1/seller/appointments/") || url.includes("/api/v1/buyer/")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response("{}", { status: 200 });
      })
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AccountPortalPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const coachBtn = await screen.findByRole("button", { name: /Analizar calidad comercial/i });
    await user.click(coachBtn);

    expect(await screen.findByText(/88\/100/i)).toBeInTheDocument();
    expect(screen.getByText(/Anuncio sobresaliente/i)).toBeInTheDocument();
    expect(screen.getByText(/Galería fotográfica amplia/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("genera el Resumen Claro en Español en la ficha del vehículo para copiar o descargar sin violaciones WCAG", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/security/channel/handshake/")) {
          return new Response("{}", { status: 404 });
        }
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-pub" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/audi-q5-sportback/summary-sheet/")) {
          return new Response(
            JSON.stringify({
              filename: "resumen-audi-q5-sportback.txt",
              vehicle_title: "Audi Q5 Sportback 40 TDI quattro",
              plain_text_summary_es:
                "VÉRTICE MOTORS — RESUMEN CLARO DEL VEHÍCULO\n==========================================\nVehículo: Audi Q5 Sportback 40 TDI quattro\n• Precio al contado: 41.900 €\n• Total orientativo llave en mano (con impuestos y gestoría): 42.150 €\n• Cuota orientativa (20 % entrada, 60 meses): desde 654 €/mes\n• Distintivo ambiental: Etiqueta C (Verde)",
              highlights: {
                price_eur: 41900,
                total_key_in_hand_eur: 42150,
                monthly_from_eur: 654,
                annual_tco_eur: 2140,
                dgt_label: "Etiqueta C (Verde)",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/audi-q5-sportback/similar/")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/audi-q5-sportback/")) {
          return new Response(
            JSON.stringify({
              public_id: "99999999-9999-4999-9999-999999999999",
              slug: "audi-q5-sportback",
              title: "Audi Q5 Sportback 40 TDI quattro",
              category_slug: "suv-4x4",
              category_name: "SUV y 4x4",
              brand_name: "Audi",
              brand_slug: "audi",
              model_name: "Q5 Sportback",
              year: 2023,
              price_eur: 41900,
              mileage_km: 24000,
              power_cv: 204,
              fuel_type: "diesel",
              transmission: "automatico",
              color: "Gris Daytona",
              doors: 5,
              seats: 5,
              province: "Madrid",
              city: "Madrid",
              description: "Unidad nacional con mantenimiento oficial completo y estado impecable.",
              commercial_tags: ["Certificado VÉRTICE"],
              dynamic_attributes: {},
              images: [],
              primary_image: "",
              is_featured: true,
              status: "published",
              is_favorited: false,
              views_count: 42,
              published_at: "2026-10-20T10:00:00Z",
              seller: {
                display_name: "Vértice Madrid",
                seller_type: "dealer",
                dealer_slug: "vertice-madrid",
                dealer_verified: true,
              },
            }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 200 });
      })
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/audi-q5-sportback"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const summaryBtn = await screen.findByRole("button", { name: /Resumen claro para compartir o guardar/i });
    await user.click(summaryBtn);

    expect(await screen.findByText(/RESUMEN CLARO DEL VEHÍCULO/i)).toBeInTheDocument();
    const copyBtn = screen.getByRole("button", { name: /Copiar resumen/i });
    await user.click(copyBtn);
    await waitFor(() => {
      expect(screen.getByText(/Resumen copiado al portapapeles/i)).toBeInTheDocument();
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });
});
