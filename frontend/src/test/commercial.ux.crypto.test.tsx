import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { apiRequest, resetCryptoChannelForTests } from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";

function renderWithProviders(initialRoute = "/") {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <AppShell />
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

describe("VÉRTICE Motors — Cifrado E2E WebCrypto, 0% Cálculo Frontend, UX Comercial y Manual Funcional", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetCryptoChannelForTests();
  });

  it("negocia canal ECDH P-256 + HKDF-SHA256 + AES-256-GCM en cliente y cifra/descifra cargas JSON extremo a extremo", async () => {
    const subtle = globalThis.crypto.subtle;
    const serverKeyPair = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const serverSpki = new Uint8Array(await subtle.exportKey("spki", serverKeyPair.publicKey));
    const channelId = "vch-test-e2e-channel-01";
    let derivedServerAesKey: CryptoKey | null = null;
    let capturedWireBody = "";
    let capturedEncryptedHeader = "";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/csrf/")) {
          return new Response(JSON.stringify({ csrfToken: "csrf-e2e" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/security/channel/handshake/")) {
          const reqJson = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
          const clientPubBytes = b64ToBytes(reqJson.clientPublicKeySpkiB64);
          const clientPubKey = await subtle.importKey(
            "spki",
            clientPubBytes,
            { name: "ECDH", namedCurve: "P-256" },
            false,
            []
          );
          const sharedBits = await subtle.deriveBits(
            { name: "ECDH", public: clientPubKey },
            serverKeyPair.privateKey,
            256
          );
          const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
          derivedServerAesKey = await subtle.deriveKey(
            {
              name: "HKDF",
              hash: "SHA-256",
              salt: new TextEncoder().encode(channelId),
              info: new TextEncoder().encode("vertice-api-channel-v1"),
            },
            hkdfKey,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
          );
          return new Response(
            JSON.stringify({
              channelId,
              serverPublicKeySpkiB64: bytesToB64(serverSpki),
              algorithm: "ECDH-P256-HKDF-SHA256-AES256GCM",
              expiresInSeconds: 1800,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/auth/login/") && derivedServerAesKey) {
          const hdrs = (init?.headers ?? {}) as Record<string, string>;
          capturedEncryptedHeader = hdrs["X-Vertice-Encrypted"] ?? "";
          capturedWireBody = String(init?.body ?? "");

          const env = JSON.parse(capturedWireBody) as {
            v: number;
            alg: string;
            iv: string;
            ts: number;
            nonce: string;
            ct: string;
          };
          const aad = new TextEncoder().encode(`POST:/api/v1/auth/login/:${env.ts}:${env.nonce}`);
          const plainBuf = await subtle.decrypt(
            { name: "AES-GCM", iv: b64ToBytes(env.iv), additionalData: aad },
            derivedServerAesKey,
            b64ToBytes(env.ct)
          );
          const loginPayload = JSON.parse(new TextDecoder().decode(plainBuf)) as {
            email: string;
            password: string;
          };
          expect(loginPayload.email).toBe("cliente@vertice.es");
          expect(loginPayload.password).toBe("ClaveUltraSecreta!2026");

          // Responder cifrado desde el servidor con AES-256-GCM
          const respIv = globalThis.crypto.getRandomValues(new Uint8Array(12));
          const respTs = Math.floor(Date.now() / 1000);
          const respAad = new TextEncoder().encode(`RESP:200:/api/v1/auth/login/:${respTs}`);
          const respPlain = new TextEncoder().encode(
            JSON.stringify({ authenticated: true, user: { full_name: "Elena Segura" } })
          );
          const respCt = new Uint8Array(
            await subtle.encrypt({ name: "AES-GCM", iv: respIv, additionalData: respAad }, derivedServerAesKey, respPlain)
          );
          return new Response(
            JSON.stringify({
              v: 1,
              alg: "A256GCM",
              iv: bytesToB64(respIv),
              ts: respTs,
              ct: bytesToB64(respCt),
            }),
            {
              status: 200,
              headers: {
                "Content-Type": "application/json",
                "X-Vertice-Encrypted": "1",
              },
            }
          );
        }
        return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
      })
    );

    const res = await apiRequest<{ authenticated: boolean; user: { full_name: string } }>(
      "/api/v1/auth/login/",
      {
        method: "POST",
        body: { email: "cliente@vertice.es", password: "ClaveUltraSecreta!2026" },
      }
    );

    expect(capturedEncryptedHeader).toBe("1");
    expect(capturedWireBody).not.toContain("ClaveUltraSecreta!2026");
    expect(capturedWireBody).not.toContain("cliente@vertice.es");
    expect(res.authenticated).toBe(true);
    expect(res.user.full_name).toBe("Elena Segura");
  });

  it("delega el 100 % de los cálculos fiscales y financieros al endpoint del servidor (/quote/) sin aritmética local", async () => {
    let quoteEndpointCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-q" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/bmw-m3-touring/quote/") && init?.method === "POST") {
          quoteEndpointCalled = true;
          return new Response(
            JSON.stringify({
              regions_available: ["Madrid", "Extremadura"],
              terms_available_months: [36, 48, 60, 72],
              transfer: {
                price_eur: 112000,
                region: "Extremadura",
                sale_mode: "private",
                itp_rate_pct: 6.0,
                estimated_tax_base_eur: 89600,
                itp_tax_eur: 5376,
                dgt_fee_eur: 55,
                total_acquisition_eur: 117431,
              },
              financing: {
                price_eur: 112000,
                down_payment_pct: 20,
                down_payment_eur: 22400,
                principal_eur: 89600,
                months: 60,
                tin_pct: 6.45,
                tae_pct: 7.29,
                opening_fee_pct: 1.5,
                opening_fee_eur: 1344,
                monthly_installment_eur: 1751,
                total_interest_eur: 15460,
                total_owed_eur: 106404,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/bmw-m3-touring/")) {
          return new Response(
            JSON.stringify({
              public_id: "77777777-7777-7777-7777-777777777777",
              slug: "bmw-m3-touring",
              title: "BMW M3 Competition M xDrive Touring",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "BMW",
              brand_slug: "bmw",
              model_name: "M3 Touring",
              year: 2025,
              price_eur: 112000,
              mileage_km: 4200,
              power_cv: 530,
              fuel_type: "gasolina",
              transmission: "automatico",
              color: "Verde Isla de Man",
              province: "Extremadura",
              city: "Cáceres",
              commercial_tags: ["Único propietario"],
              dynamic_attributes: {},
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [],
              price_history: [],
              seller: {
                display_name: "Especialistas Automoción Extremadura",
                seller_type: "private",
                city: "Cáceres",
              },
              is_featured: true,
              status: "published",
              status_label: "Publicado",
              allowed_actions: [],
              is_favorited: false,
              is_owner: false,
              moderation_notes: "",
              description: "Unidad nacional con mantenimiento oficial incluido.",
              published_at: "2026-10-25T10:00:00Z",
              created_at: "2026-10-24T10:00:00Z",
              updated_at: "2026-10-25T10:00:00Z",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderWithProviders("/vehiculo/bmw-m3-touring");

    const openFinanceBtn = await screen.findByRole("button", { name: /Calcular cuota orientativa/i });
    fireEvent.click(openFinanceBtn);

    await waitFor(() => {
      expect(quoteEndpointCalled).toBe(true);
    });

    // Verifica que los valores exactos provienen del backend (1.751 €/mes, TAE 7.29%)
    await waitFor(() => {
      expect(screen.getByText(/7\.29%|7,29%/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1\.751|1751/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Calcular gastos de transferencia/i }));
    await waitFor(() => {
      expect(screen.getByText(/117\.431|117431/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("ofrece Manual Funcional interactivo (/ayuda) en lenguaje llano y sin tecnicismos con 0 violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ authenticated: false, categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 }))
    );

    const { container } = renderWithProviders("/ayuda");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Guía práctica de uso paso a paso/i })).toBeInTheDocument();
    });

    const searchInput = screen.getByLabelText(/Buscar una duda o función/i);
    fireEvent.change(searchInput, { target: { value: "cita" } });

    expect(screen.getByText(/Cómo reservar una visita o prueba/i)).toBeInTheDocument();
    await expectZeroAxeViolations(container);
  });
});
