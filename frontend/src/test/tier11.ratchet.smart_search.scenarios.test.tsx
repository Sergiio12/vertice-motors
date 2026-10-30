import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { apiRequest, ApiRequestError, resetCryptoChannelForTests } from "../api/client";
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

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

describe("TDD Tier 11 — Anti-Replay de Respuesta + Ratchet ECDH, Buscador en Lenguaje Cotidiano y Escenarios 36/60/84 Meses", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetCryptoChannelForTests();
  });

  it("bloquea respuestas cifradas con marca temporal expirada (response_replay_expired) y renueva canal automáticamente ante channel_ratchet_required", async () => {
    let handshakeCalls = 0;
    let firstChannelAttempted = false;
    let currentServerKey: CryptoKey | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const subtle = globalThis.crypto.subtle;

        if (url.includes("/api/v1/security/channel/handshake/")) {
          handshakeCalls += 1;
          const bodyObj = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
          const cliPubBytes = base64ToBytes(bodyObj.clientPublicKeySpkiB64);
          const cliPub = await subtle.importKey(
            "spki",
            cliPubBytes,
            { name: "ECDH", namedCurve: "P-256" },
            false,
            []
          );
          const srvPair = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
          const srvSpki = new Uint8Array(await subtle.exportKey("spki", srvPair.publicKey));
          const channelId = `vch-t11-${handshakeCalls}`;
          const shared = await subtle.deriveBits({ name: "ECDH", public: cliPub }, srvPair.privateKey, 256);
          const hkdf = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
          currentServerKey = await subtle.deriveKey(
            {
              name: "HKDF",
              hash: "SHA-256",
              salt: new TextEncoder().encode(channelId),
              info: new TextEncoder().encode("vertice-api-channel-v1"),
            },
            hkdf,
            { name: "AES-GCM", length: 256 },
            false,
            ["encrypt", "decrypt"]
          );
          return new Response(
            JSON.stringify({
              channelId,
              serverPublicKeySpkiB64: bytesToBase64(srvSpki),
              algorithm: "ECDH-P256-HKDF-SHA256-AES256GCM",
              expiresInSeconds: 1800,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/catalog/stale-replay/")) {
          // Simula un atacante que reinyecta un paquete cifrado antiguo (ts hace 900 segundos)
          const staleTs = Math.floor(Date.now() / 1000) - 900;
          const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
          const aad = new TextEncoder().encode(`RESP:200:/api/v1/catalog/stale-replay/:${staleTs}`);
          const ct = await subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: aad },
            currentServerKey!,
            new TextEncoder().encode(JSON.stringify({ ok: true }))
          );
          const wire = JSON.stringify({
            v: 1,
            alg: "A256GCM",
            iv: bytesToBase64(iv),
            ts: staleTs,
            ct: bytesToBase64(new Uint8Array(ct)),
          });
          return new Response(wire, {
            status: 200,
            headers: { "Content-Type": "application/json", "X-Vertice-Encrypted": "1" },
          });
        }

        if (url.includes("/api/v1/catalog/pulse/")) {
          if (!firstChannelAttempted) {
            firstChannelAttempted = true;
            return new Response(
              JSON.stringify({ error: { code: "channel_ratchet_required", message: "Renovar canal." } }),
              { status: 401, headers: { "Content-Type": "application/json" } }
            );
          }
          const ts = Math.floor(Date.now() / 1000);
          const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
          const aad = new TextEncoder().encode(`RESP:200:/api/v1/catalog/pulse/:${ts}`);
          const ct = await subtle.encrypt(
            { name: "AES-GCM", iv, additionalData: aad },
            currentServerKey!,
            new TextEncoder().encode(JSON.stringify({ published_total: 14 }))
          );
          return new Response(
            JSON.stringify({
              v: 1,
              alg: "A256GCM",
              iv: bytesToBase64(iv),
              ts,
              ct: bytesToBase64(new Uint8Array(ct)),
            }),
            { status: 200, headers: { "Content-Type": "application/json", "X-Vertice-Encrypted": "1" } }
          );
        }

        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    // 1. Renovación automática transparente tras 401 channel_ratchet_required
    const pulse = await apiRequest<{ published_total: number }>("/api/v1/catalog/pulse/");
    expect(pulse.published_total).toBe(14);
    expect(handshakeCalls).toBe(2);

    // 2. Bloqueo de respuesta cifrada reinyectada fuera de ventana temporal
    await expect(apiRequest("/api/v1/catalog/stale-replay/")).rejects.toMatchObject({
      code: "response_replay_expired",
    } satisfies Partial<ApiRequestError>);
  });

  it("ofrece buscador en lenguaje cotidiano en Catálogo y comparativa instantánea 36/60/84 meses en la ficha sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t11" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/smart-search/") && method === "POST") {
          return new Response(
            JSON.stringify({
              query_es: "SUV híbrido automático en Madrid hasta 450 euros al mes",
              understood_filters: { category: "suv-4x4", transmission: "automatico", province: "Madrid", max_monthly_eur: 450 },
              catalog_params: { category: "suv-4x4", transmission: "automatico", province: "Madrid", max_monthly_eur: 450 },
              detected_chips: ["SUV y 4x4", "Cambio automático", "Ubicación: Madrid", "Hasta 450 €/mes"],
              interpretation_es:
                "Hemos traducido tu búsqueda en 4 criterios claros (SUV y 4x4, Cambio automático, Ubicación: Madrid, Hasta 450 €/mes) y encontrado 1 vehículo disponible.",
              results: [
                {
                  public_id: "44444444-4444-4444-4444-444444444444",
                  slug: "lexus-nx-350h",
                  title: "Lexus NX 350h Executive",
                  category_slug: "suv-4x4",
                  category_name: "SUV y 4x4",
                  brand_name: "Lexus",
                  brand_slug: "lexus",
                  model_name: "NX 350h",
                  year: 2024,
                  price_eur: 36900,
                  monthly_from_eur: 443,
                  mileage_km: 15000,
                  power_cv: 244,
                  fuel_type: "hibrido",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Único propietario"],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-20T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/lexus-nx-350h/financing-scenarios/")) {
          return new Response(
            JSON.stringify({
              price_eur: 36900,
              down_payment_pct: 20,
              scenarios: [
                {
                  months: 36,
                  badge_es: "Menos intereses totales",
                  tip_es: "Ideal si quieres terminar de pagarlo pronto ahorrando intereses.",
                  down_payment_eur: 7380,
                  principal_eur: 29520,
                  monthly_installment_eur: 904,
                  tae_pct: 7.64,
                  tin_pct: 6.45,
                  total_cost_of_credit_eur: 3467,
                  total_owed_eur: 32987,
                },
                {
                  months: 60,
                  badge_es: "Equilibrio recomendado",
                  tip_es: "La opción más elegida entre cuota cómoda y coste total.",
                  down_payment_eur: 7380,
                  principal_eur: 29520,
                  monthly_installment_eur: 577,
                  tae_pct: 7.26,
                  tin_pct: 6.45,
                  total_cost_of_credit_eur: 5543,
                  total_owed_eur: 35063,
                },
                {
                  months: 84,
                  badge_es: "Cuota mensual más baja",
                  tip_es: "Pensado para reducir al máximo el pago de cada mes.",
                  down_payment_eur: 7380,
                  principal_eur: 29520,
                  monthly_installment_eur: 438,
                  tae_pct: 7.09,
                  tin_pct: 6.45,
                  total_cost_of_credit_eur: 7715,
                  total_owed_eur: 37235,
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/lexus-nx-350h/quote/")) {
          return new Response(
            JSON.stringify({
              terms_available_months: [24, 36, 48, 60, 72, 84],
              transfer: {
                price_eur: 36900,
                region: "Madrid",
                sale_mode: "professional",
                itp_rate_pct: 0,
                estimated_tax_base_eur: 36900,
                itp_tax_eur: 0,
                dgt_fee_eur: 0,
                total_acquisition_eur: 36900,
              },
              financing: {
                price_eur: 36900,
                down_payment_pct: 20,
                down_payment_eur: 7380,
                principal_eur: 29520,
                months: 60,
                tin_pct: 6.45,
                tae_pct: 7.26,
                opening_fee_pct: 1.5,
                opening_fee_eur: 443,
                monthly_installment_eur: 577,
                total_interest_eur: 5100,
                total_owed_eur: 35063,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/lexus-nx-350h/")) {
          return new Response(
            JSON.stringify({
              public_id: "44444444-4444-4444-4444-444444444444",
              slug: "lexus-nx-350h",
              title: "Lexus NX 350h Executive",
              category_slug: "suv-4x4",
              category_name: "SUV y 4x4",
              brand_name: "Lexus",
              brand_slug: "lexus",
              model_name: "NX 350h",
              year: 2024,
              price_eur: 36900,
              monthly_from_eur: 443,
              mileage_km: 15000,
              power_cv: 244,
              fuel_type: "hibrido",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "SUV híbrido autorrecargable impecable.",
              commercial_tags: ["Único propietario"],
              dynamic_attributes: {},
              primary_image: "",
              images: [],
              price_history: [],
              is_featured: true,
              status: "published",
              is_favorited: false,
              published_at: "2026-10-20T10:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            count: 0,
            total_pages: 1,
            current_page: 1,
            page_size: 12,
            next: null,
            previous: null,
            results: [],
          }),
          { status: 200 }
        );
      })
    );

    const { container, unmount } = renderWithProviders("/catalogo");

    const nlInput = await screen.findByLabelText(/Escribe con tus palabras qué vehículo buscas/i);
    fireEvent.change(nlInput, {
      target: { value: "SUV híbrido automático en Madrid hasta 450 euros al mes" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Buscar con mis palabras/i }));

    expect(await screen.findByText(/Hemos traducido tu búsqueda en 4 criterios claros/i)).toBeInTheDocument();
    expect(screen.getByText(/Lexus NX 350h Executive/i)).toBeInTheDocument();
    await expectZeroAxeViolations(container);
    unmount();

    const detailRender = renderWithProviders("/vehiculo/lexus-nx-350h");
    expect(await screen.findByText(/Lexus NX 350h Executive/i)).toBeInTheDocument();

    const compareScenariosBtn = screen.getByRole("button", {
      name: /Comparar plazos de un vistazo \(36, 60 y 84 meses\)/i,
    });
    fireEvent.click(compareScenariosBtn);

    expect(await screen.findByText(/Menos intereses totales/i)).toBeInTheDocument();
    expect(screen.getByText(/Cuota mensual más baja/i)).toBeInTheDocument();
    await expectZeroAxeViolations(detailRender.container);
  });
});
