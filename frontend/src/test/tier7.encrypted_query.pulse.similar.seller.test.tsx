import { render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest, resetCryptoChannelForTests } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { HomePage } from "../pages/HomePage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";

function renderAppRoute(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
              <Route path="/mi-cuenta" element={<AccountPortalPage />} />
            </Routes>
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
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

describe("VÉRTICE Motors — Tier 7: Túnel Cifrado GET, Termómetro de Precio, Pulso de Portada, Similares y Resumen Vendedor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetCryptoChannelForTests();
    window.localStorage.clear();
  });

  it("cifra parámetros GET sensibles en X-Vertice-Encrypted-Query con WebCrypto ECDH+AES-256-GCM eliminándolos de la URL en red", async () => {
    const subtle = globalThis.crypto.subtle;
    const srvPair = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const srvSpkiB64 = bytesToB64(new Uint8Array(await subtle.exportKey("spki", srvPair.publicKey)));

    let observedWireUrl = "";
    let observedEncryptedQueryHeader = "";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/v1/security/channel/handshake/") {
          return new Response(
            JSON.stringify({
              channelId: "vch-tier7-query-test",
              serverPublicKeySpkiB64: srvSpkiB64,
              algorithm: "ECDH-P256-HKDF-SHA256-AES256GCM",
              expiresInSeconds: 1800,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        observedWireUrl = url;
        const hdrs = new Headers(init?.headers);
        observedEncryptedQueryHeader = hdrs.get("X-Vertice-Encrypted-Query") ?? "";
        return new Response(JSON.stringify({ count: 0, results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    await apiRequest("/api/v1/catalog/listings/?q=Taycan+Confidencial&max_monthly_eur=450");

    // En el cable jamás viaja la query string en texto plano
    expect(observedWireUrl).toBe("/api/v1/catalog/listings/");
    expect(observedWireUrl).not.toContain("Taycan");
    expect(observedEncryptedQueryHeader.length).toBeGreaterThan(40);
    expect(observedEncryptedQueryHeader).not.toContain("Taycan");
  });

  it("muestra pulso comercial verificado, accesos directos por estilo de vida, oportunidades rebajadas y termómetro de precio en portada", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null, csrfToken: "csrf-t7" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [
                { slug: "coches", name: "Coches", singular_name: "Coche" },
                { slug: "motos", name: "Motos", singular_name: "Moto" },
              ],
              brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/pulse/")) {
          return new Response(
            JSON.stringify({
              published_total: 18,
              verified_dealers_count: 4,
              dgt_eco_zero_count: 9,
              min_monthly_from_eur: 189,
              recent_price_drops_count: 2,
              price_drop_highlights: [
                {
                  slug: "porsche-macan-s-oportunidad",
                  title: "Porsche Macan S Oportunidad",
                  brand_name: "Porsche",
                  previous_price_eur: 46900,
                  new_price_eur: 42900,
                  drop_eur: 4000,
                },
              ],
              categories_summary: [
                { slug: "coches", name: "Coches", published_count: 12, from_price_eur: 18500 },
                { slug: "motos", name: "Motos", published_count: 6, from_price_eur: 8900 },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({
              count: 1,
              page: 1,
              page_size: 6,
              total_pages: 1,
              results: [
                {
                  public_id: "99999999-9999-9999-9999-999999999991",
                  slug: "porsche-macan-s-oportunidad",
                  title: "Porsche Macan S Oportunidad",
                  status: "published",
                  is_featured: true,
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_slug: "porsche",
                  brand_name: "Porsche",
                  model_name: "Macan S",
                  year: 2025,
                  price_eur: 42900,
                  monthly_from_eur: 515,
                  price_indicator: {
                    tier: "great_deal",
                    label: "Precio excelente",
                    reference_eur: 52000,
                    deviation_pct: -17.5,
                    explanation_es: "Situado un 17,5 % por debajo de la referencia orientativa.",
                  },
                  mileage_km: 8000,
                  power_cv: 380,
                  fuel_type: "gasolina",
                  transmission: "automatico",
                  province: "Cáceres",
                  city: "Cáceres",
                  commercial_tags: ["Nacional"],
                  dynamic_attributes: {},
                  environmental_badge: {
                    code: "C",
                    label: "Etiqueta C (Verde)",
                    zbe_summary: "Circulación permitida en ZBE.",
                  },
                  primary_image: "",
                  is_favorited: false,
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/cms/faqs/")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = renderAppRoute("/");

    await waitFor(() => {
      expect(screen.getByText(/Precio excelente/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Oportunidades con rebaja reciente/i)).toBeInTheDocument();
    expect(screen.getByText(/Circular libre por ciudad/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("muestra explicación del termómetro de precio y alternativas similares del servidor en la ficha, y resumen comercial en Mi cuenta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-t7",
              user: {
                public_id: "99999999-9999-9999-9999-999999999999",
                email: "vendedor@test.local",
                full_name: "Laura Vendedora",
                phone: "+34 611 000 111",
                city: "Cáceres",
                seller_type: "private",
                company_name: "",
                role_slug: "seller",
                role_name: "Vendedor",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["listings.create_own", "listings.manage_own"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches", singular_name: "Coche" }],
              brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-carrera/similar/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "99999999-9999-9999-9999-999999999992",
                  slug: "porsche-cayman-gts-2024",
                  title: "Porsche 718 Cayman GTS 4.0",
                  status: "published",
                  is_featured: false,
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_slug: "porsche",
                  brand_name: "Porsche",
                  model_name: "718 Cayman",
                  year: 2024,
                  price_eur: 89500,
                  monthly_from_eur: 1075,
                  price_indicator: {
                    tier: "good_price",
                    label: "Buen precio",
                    reference_eur: 94000,
                    deviation_pct: -4.8,
                    explanation_es: "Importe competitivo.",
                  },
                  mileage_km: 9500,
                  power_cv: 400,
                  fuel_type: "gasolina",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: [],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_favorited: false,
                  affinity_reason_es: "Alternativa seleccionada por misma categoría, misma marca (Porsche), presupuesto muy similar.",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-carrera/")) {
          return new Response(
            JSON.stringify({
              public_id: "99999999-9999-9999-9999-999999999993",
              slug: "porsche-911-carrera",
              title: "Porsche 911 Carrera Coupé",
              status: "published",
              is_featured: true,
              category_slug: "coches",
              category_name: "Coches",
              brand_slug: "porsche",
              brand_name: "Porsche",
              model_name: "911 Carrera",
              year: 2024,
              price_eur: 98000,
              monthly_from_eur: 1177,
              price_indicator: {
                tier: "good_price",
                label: "Buen precio",
                reference_eur: 104000,
                deviation_pct: -5.8,
                explanation_es: "Importe competitivo (un 5,8 % inferior a la media estimada de su segmento).",
              },
              mileage_km: 11000,
              power_cv: 385,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "Estado impecable.",
              commercial_tags: ["Nacional"],
              dynamic_attributes: {},
              primary_image: "",
              images: [],
              price_history: [],
              is_favorited: false,
              seller: {
                seller_type: "private",
                display_name: "Laura V.",
                city: "Cáceres",
                dealer_slug: null,
                dealer_verified: false,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/seller/dashboard-summary/")) {
          return new Response(
            JSON.stringify({
              published_count: 2,
              pending_moderation_count: 0,
              draft_count: 1,
              sold_count: 1,
              total_portfolio_eur: 140900,
              favorites_received_count: 7,
              unanswered_inquiries_count: 3,
              pending_appointments_count: 1,
              action_tips_es: [
                "Tienes 3 consulta(s) de interesados sin responder: contestar rápido multiplica tus opciones de cerrar la venta.",
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const detailRender = renderAppRoute("/vehiculo/porsche-911-carrera");
    await waitFor(() => {
      expect(screen.getByText(/Porsche 718 Cayman GTS 4\.0/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/5,8 % inferior a la media estimada/i)).toBeInTheDocument();
    expect(screen.getByText(/Alternativa seleccionada por misma categoría/i)).toBeInTheDocument();
    await expectZeroAxeViolations(detailRender.container);
    detailRender.unmount();

    const accountRender = renderAppRoute("/mi-cuenta");
    await waitFor(() => {
      expect(screen.getByText(/Tienes 3 consulta\(s\) de interesados sin responder/i)).toBeInTheDocument();
    });
    await expectZeroAxeViolations(accountRender.container);
  });
});
