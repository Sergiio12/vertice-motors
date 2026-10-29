import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { apiRequest, resetCryptoChannelForTests } from "../api/client";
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

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

describe("Tier 13 TDD — Prueba de Posesión HMAC-SHA256 por Petición, Contado vs. Financiado y Simulador de Precio Vendedor", () => {
  beforeEach(() => {
    resetCryptoChannelForTests();
    vi.restoreAllMocks();
  });

  it("firma cada petición del canal con X-Vertice-Request-MAC (HKDF + HMAC-SHA256) demostrando posesión criptográfica del secreto ECDH", async () => {
    let serverMacKey: CryptoKey | null = null;
    let verifiedMacOnWire = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const hdrs = (init?.headers ?? {}) as Record<string, string>;

        if (url.includes("/api/v1/security/channel/handshake/")) {
          const channelId = "vch-t13-pop-test";
          const body = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
          const serverKeyPair = await globalThis.crypto.subtle.generateKey(
            { name: "ECDH", namedCurve: "P-256" },
            true,
            ["deriveBits"]
          );
          const serverSpki = await globalThis.crypto.subtle.exportKey("spki", serverKeyPair.publicKey);
          const clientPub = await globalThis.crypto.subtle.importKey(
            "spki",
            base64ToBytes(body.clientPublicKeySpkiB64).buffer,
            { name: "ECDH", namedCurve: "P-256" },
            false,
            []
          );
          const sharedBits = await globalThis.crypto.subtle.deriveBits(
            { name: "ECDH", public: clientPub },
            serverKeyPair.privateKey,
            256
          );
          const hkdfBase = await globalThis.crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
          serverMacKey = await globalThis.crypto.subtle.deriveKey(
            {
              name: "HKDF",
              hash: "SHA-256",
              salt: new TextEncoder().encode(channelId),
              info: new TextEncoder().encode("vertice-api-request-mac-v1"),
            },
            hkdfBase,
            { name: "HMAC", hash: "SHA-256", length: 256 },
            false,
            ["verify"]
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

        if (url.includes("/api/v1/catalog/pulse/")) {
          const reqId = hdrs["X-Vertice-Request-Id"] ?? "";
          const macHdr = hdrs["X-Vertice-Request-MAC"] ?? "";
          const [tsPart, hexPart] = macHdr.split(".");
          expect(Boolean(tsPart && hexPart && hexPart.length === 64)).toBe(true);
          const msg = new TextEncoder().encode(`GET:/api/v1/catalog/pulse/:${reqId}:${tsPart}`);
          verifiedMacOnWire = await globalThis.crypto.subtle.verify(
            "HMAC",
            serverMacKey!,
            hexToBytes(hexPart).buffer,
            msg
          );
          return new Response(JSON.stringify({ published_total: 24 }), { status: 200 });
        }

        return new Response("{}", { status: 200 });
      })
    );

    const res = await apiRequest<{ published_total: number }>("/api/v1/catalog/pulse/");
    expect(res.published_total).toBe(24);
    expect(verifiedMacOnWire).toBe(true);
  });

  it("compara en la ficha Pago al Contado vs. Financiado llave en mano (100 % Backend) sin violaciones WCAG", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/security/channel/handshake/")) {
          return new Response("{}", { status: 404 });
        }
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t13" }), { status: 200 });
        }
        if (url.includes("/api/v1/config/public/")) {
          return new Response(
            JSON.stringify({
              version: 1,
              sections: {
                feature_flags: {
                  favorites: true,
                  vehicle_comparison: true,
                  financing_simulator: true,
                  appointments: true,
                },
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/cupra-formentor-vz/cash-vs-financing/")) {
          return new Response(
            JSON.stringify({
              region: "Madrid",
              sale_mode: "dealer",
              cash_option: {
                label_es: "Pago al contado llave en mano",
                vehicle_price_eur: 34900,
                taxes_and_dgt_eur: 56,
                initial_outlay_eur: 34956,
                total_outlay_eur: 34956,
                summary_es: "Un único pago inicial con cambio de nombre incluido, sin intereses ni comisiones.",
              },
              financed_option: {
                label_es: "Financiado en 60 meses llave en mano",
                down_payment_pct: 20,
                down_payment_eur: 6980,
                opening_fee_eur: 419,
                taxes_and_dgt_eur: 56,
                initial_outlay_eur: 7455,
                months: 60,
                monthly_installment_eur: 546,
                tin_pct: 6.45,
                tae_pct: 7.26,
                total_interest_eur: 4840,
                total_outlay_eur: 40215,
                summary_es: "Entrada más trámites iniciales y 60 cuotas fijas orientativas.",
              },
              extra_financing_cost_eur: 5259,
              liquidity_preserved_day_one_eur: 27501,
              recommendation_es:
                "Pagando al contado ahorras 5.259 € en intereses y comisión de apertura. Financiando a 60 meses conservas 27.501 € de liquidez el primer día a cambio de una cuota orientativa de 546 €/mes.",
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/cupra-formentor-vz/similar/")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/cupra-formentor-vz/")) {
          return new Response(
            JSON.stringify({
              public_id: "77777777-7777-4777-8777-777777777777",
              slug: "cupra-formentor-vz",
              title: "CUPRA Formentor VZ e-HYBRID",
              category_slug: "suv-4x4",
              category_name: "SUV y 4x4",
              brand_name: "CUPRA",
              brand_slug: "cupra",
              model_name: "Formentor",
              year: 2024,
              price_eur: 34900,
              mileage_km: 12000,
              power_cv: 245,
              fuel_type: "hibrido_enchufable",
              transmission: "automatico",
              color: "Gris Magnético",
              doors: 5,
              seats: 5,
              province: "Madrid",
              city: "Madrid",
              description: "Unidad nacional certificada en estado impecable.",
              commercial_tags: ["Certificado VÉRTICE"],
              dynamic_attributes: {},
              images: [],
              primary_image: "",
              is_featured: true,
              status: "published",
              is_favorited: false,
              views_count: 35,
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
      <MemoryRouter initialEntries={["/vehiculo/cupra-formentor-vz"]}>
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

    const compareBtn = await screen.findByRole("button", {
      name: /¿Al contado o financiado\? Ver diferencia real/i,
    });
    await user.click(compareBtn);

    expect(await screen.findByText(/Pago al contado llave en mano/i)).toBeInTheDocument();
    expect(screen.getByText(/Financiado en 60 meses llave en mano/i)).toBeInTheDocument();
    expect(screen.getByText(/Pagando al contado ahorras 5\.259 €/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("permite al vendedor simular el impacto comercial de un cambio de precio y aplicarlo en 1 clic sin violaciones WCAG", async () => {
    const user = userEvent.setup();
    const listingId = "66666666-6666-4666-8666-666666666666";
    let patchedNewPrice = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/api/v1/security/channel/handshake/")) {
          return new Response("{}", { status: 404 });
        }
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-seller-t13",
              mfaSatisfied: true,
              reauthenticatedRecently: false,
              user: {
                id: 9,
                email: "vendedor.demo@verticemotors.local",
                full_name: "Marcos Vendedor",
                phone: "+34600111333",
                seller_type: "dealer",
                dealer_company_name: "Vértice Norte",
                dealer_slug: "vertice-norte",
                dealer_verified: true,
                role_slug: "seller",
                role_name: "Vendedor",
                permissions: ["marketplace.create_listings", "marketplace.manage_own_listings"],
                mfa_enabled: false,
                requires_mfa: false,
                preferred_theme: "dark",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes(`/api/v1/seller/listings/${listingId}/price-impact/`) && method === "POST") {
          return new Response(
            JSON.stringify({
              listing_public_id: listingId,
              current_price_eur: 32000,
              simulated_price_eur: 30400,
              delta_eur: -1600,
              delta_pct: -5.0,
              current_market_indicator: {
                tier: "fair_price",
                label: "Precio en mercado",
                reference_eur: 32500,
                deviation_pct: -1.5,
                explanation_es: "Alineado con su segmento.",
              },
              new_market_indicator: {
                tier: "good_price",
                label: "Buen precio",
                reference_eur: 32500,
                deviation_pct: -6.5,
                explanation_es: "Importe competitivo.",
              },
              buyer_monthly_from_eur: 474,
              qualifies_for_homepage_drop_spotlight: true,
              plain_explanation_es:
                "Con una rebaja de 1.600 € (-5,0 %), tu vehículo mostrará la etiqueta «Buen precio» y una cuota orientativa desde 474 €/mes. Además, al tratarse de un vehículo publicado, destacará automáticamente en la portada dentro de «Oportunidades con rebaja reciente».",
            }),
            { status: 200 }
          );
        }
        if (url.includes(`/api/v1/seller/listings/${listingId}/`) && method === "PATCH") {
          const body = JSON.parse(String(init?.body ?? "{}")) as { price_eur?: number };
          patchedNewPrice = Number(body.price_eur ?? 0);
          return new Response(JSON.stringify({ public_id: listingId, price_eur: patchedNewPrice }), { status: 200 });
        }
        if (url.includes("/api/v1/seller/listings/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: listingId,
                  slug: "bmw-320d-touring",
                  title: "BMW 320d Touring M Sport",
                  category_slug: "coches",
                  category_name: "Turismos",
                  brand_name: "BMW",
                  brand_slug: "bmw",
                  model_name: "320d",
                  year: 2023,
                  price_eur: patchedNewPrice || 32000,
                  mileage_km: 28000,
                  power_cv: 190,
                  fuel_type: "diesel",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Certificado VÉRTICE"],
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

    const openSimBtn = await screen.findByRole("button", { name: /Simular cambio de precio/i });
    await user.click(openSimBtn);

    const calcBtn = screen.getByRole("button", { name: /Calcular impacto del precio/i });
    await user.click(calcBtn);

    expect(await screen.findByText(/Oportunidades con rebaja reciente/i)).toBeInTheDocument();
    const applyBtn = screen.getByRole("button", { name: /Aplicar este nuevo precio/i });
    await user.click(applyBtn);

    await waitFor(() => {
      expect(patchedNewPrice).toBe(30400);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });
});
