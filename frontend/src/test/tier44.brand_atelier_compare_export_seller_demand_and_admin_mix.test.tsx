import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { ComparePage } from "../pages/ComparePage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminAnalyticsTab } from "../pages/admin/AdminAnalyticsTab";
import type { VehicleListing } from "../types/domain";

const VEH_A: VehicleListing = {
  public_id: "veh-taycan-t44",
  slug: "porsche-taycan-4s-t44",
  title: "Porsche Taycan 4S Performance",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Taycan",
  year: 2024,
  mileage_km: 9500,
  power_cv: 476,
  fuel_type: "electrico",
  transmission: "automatico",
  price_eur: 89500,
  monthly_from_eur: 980,
  province: "Madrid",
  city: "Madrid",
  color: "Gris Hielo",
  status: "published",
  is_featured: true,
  is_favorited: false,
  published_at: "2026-10-22T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/taycan-performance.jpg",
  gallery_preview_urls: ["/media/vehicles/taycan-performance.jpg"],
  image_count: 1,
  environmental_badge: {
    code: "0",
    label: "Etiqueta 0 Emisiones",
    zbe_summary: "Acceso libre ZBE",
  },
};

const VEH_B: VehicleListing = {
  ...VEH_A,
  public_id: "veh-911-t44",
  slug: "porsche-911-carrera-s-t44",
  title: "Porsche 911 Carrera S",
  model_name: "911 Carrera",
  year: 2023,
  mileage_km: 14000,
  power_cv: 450,
  fuel_type: "gasolina",
  price_eur: 134000,
  monthly_from_eur: 1420,
  environmental_badge: {
    code: "C",
    label: "Etiqueta C",
    zbe_summary: "Acceso sujeto a ordenanza",
  },
};

function installMockFetch(mode: "anon" | "seller" | "admin") {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes("/api/v1/config/public/")) {
      return new Response(
        JSON.stringify({
          version: 1,
          isPreview: false,
          sections: {
            visual_identity: {
              brand_name: "VÉRTICE Motors",
              brand_monogram: "VM",
              brand_tagline: "Compra y venta selecta",
              logo_primary_url: "",
              logo_alt_url: "",
              favicon_url: "",
              theme_mode: "dark",
              allow_user_theme_toggle: false,
              bg_primary: "#050706",
              bg_surface: "#090D0A",
              bg_elevated: "#0F1612",
              brand_forest: "#103D2B",
              brand_accent: "#35C879",
              text_on_accent: "#04110A",
              text_primary: "#EDF3EF",
              text_secondary: "#A3ADA6",
              border_subtle: "#19231D",
              status_success: "#35C879",
              status_warning: "#EAB308",
              status_danger: "#EF4444",
              font_display: "Outfit",
              font_body: "Manrope",
              font_mono: "IBM Plex Mono",
              radius_profile: "precision",
              card_density: "comfortable",
              ui_labels: {},
            },
            homepage: {
              hero_title: "Vehículos seleccionados con criterio técnico",
              hero_subtitle: "Cálculo fiscal y financiero en tiempo real.",
              hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
              hero_primary_cta_label: "Explorar catálogo",
              hero_primary_cta_href: "/catalogo",
              hero_secondary_cta_label: "Solicitar publicación",
              hero_secondary_cta_href: "/mi-cuenta",
              show_quick_search: true,
              featured_section_title: "Selección destacada",
              featured_section_subtitle: "Unidades listas para entrega.",
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero", "featured_vehicles"],
              sections_visibility: { hero: true, featured_vehicles: true },
            },
            content_pages: {
              announcement_enabled: false,
              announcement_text: "",
              header_links: [{ label: "Catálogo", href: "/catalogo" }],
              footer_links: [{ label: "Aviso Legal", href: "/pagina/aviso-legal-operador" }],
              corporate_info: {
                legal_entity_placeholder: "VÉRTICE Motors S.L.",
                contact_email: "contacto@verticemotors.es",
                contact_phone: "+34 910 608 420",
                headquarters_address: "Madrid",
                business_hours: "L-V 09:30-20:00",
              },
            },
            catalog_schema: {
              allowed_fuel_types: [
                { value: "gasolina", label: "Gasolina" },
                { value: "electrico", label: "Eléctrico" },
              ],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            regional: { transfer_tax_rates_by_region: { Madrid: 4.0 } },
            forms_workflows: {
              contact_topics: ["Información general"],
              contact_require_phone: false,
              contact_max_message_chars: 1200,
              listing_min_description_chars: 40,
            },
            feature_toggles: {
              featured_vehicles: true,
              financing_simulator: true,
              transfer_cost_calculator: true,
              vehicle_comparison: true,
              favorites: true,
              seller_contact: true,
              appointments: true,
              user_listing_publication: true,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/auth/me/")) {
      if (mode === "seller") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              public_id: "usr-seller-t44",
              email: "seller@verticemotors.es",
              full_name: "Elena Propietaria",
              role_slug: "user",
              role_name: "Usuario",
              permissions: [],
              mfa_enabled: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (mode === "admin") {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              public_id: "usr-admin-t44",
              email: "admin@verticemotors.es",
              full_name: "Admin T44",
              role_slug: "admin",
              role_name: "Administrador",
              permissions: [
                "config.view_admin",
                "config.edit_settings",
                "moderation.review_listings",
                "catalog.manage_schema",
                "users.manage_accounts",
                "audit.view_logs",
              ],
              mfa_enabled: true,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ authenticated: false, user: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/v1/catalog/metadata/")) {
      return new Response(
        JSON.stringify({
          categories: [{ id: 1, slug: "coches", name: "Coches" }],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "DE", category_slugs: ["coches"], is_active: true }],
          models: [],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/home-curated/")) {
      return new Response(
        JSON.stringify({
          summary: { published_total: 2, dgt_eco_zero_count: 1, min_monthly_from_eur: 980, brands_active_count: 2 },
          featured_vehicles: [VEH_A],
          latest_arrivals: [VEH_A],
          exclusive_opportunities: [],
          most_searched_brands: [
            { slug: "porsche", name: "Porsche", country_origin: "DE", published_count: 2, min_price_eur: 89500 },
            { slug: "ducati", name: "Ducati", country_origin: "IT", published_count: 1, min_price_eur: 26900 },
          ],
          sports_vehicles: [VEH_A],
          hybrid_electric_vehicles: [VEH_A],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/compare/")) {
      return new Response(
        JSON.stringify({
          vehicles: [VEH_A, VEH_B],
          highlights: {
            priority_profile: "balanced",
            priority_label_es: "Equilibrio global",
            recommended_winner_public_id: "veh-taycan-t44",
            recommended_winner_title: "Porsche Taycan 4S Performance",
            recommended_reason_es: "Menor desembolso real a 5 años y etiqueta 0 Emisiones.",
            profile_scores_pct: { "veh-taycan-t44": 94, "veh-911-t44": 81 },
            horizon_saving_vs_max_eur: 51200,
            price_per_cv_eur: { "veh-taycan-t44": 188, "veh-911-t44": 298 },
            turnkey_price_eur: { "veh-taycan-t44": 92420, "veh-911-t44": 138340 },
            annual_tco_eur: { "veh-taycan-t44": 1950, "veh-911-t44": 3290 },
            horizon_total_outlay_eur: { "veh-taycan-t44": 102170, "veh-911-t44": 153370 },
            plain_text_comparison_es:
              "COMPARATIVA VÉRTICE MOTORS — Madrid (5 años · 15.000 km/año)\nGanador recomendado: Porsche Taycan 4S Performance",
            comparison_filename: "comparativa-vertice-motors.txt",
            verdict_es: "Porsche Taycan 4S Performance ofrece el menor desembolso total real.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/listings/") && url.includes("/quality-score/")) {
      return new Response(
        JSON.stringify({
          listing_public_id: "veh-taycan-t44",
          listing_title: "Porsche Taycan 4S Performance",
          score_pct: 90,
          grade_label_es: "Anuncio excelente — listo para destacar",
          completed_strengths_es: ["Fotografías listas para escaparate"],
          next_improvements_es: [],
          matching_saved_alerts_count: 3,
          inquiries_count: 2,
          ideal_market_price_eur: 87900,
          estimated_sale_window_label_es: "Rotación ágil estimada (15–30 días)",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/listings/")) {
      return new Response(JSON.stringify({ results: [VEH_A] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/v1/admin/analytics/overview/")) {
      return new Response(
        JSON.stringify({
          inventory: {
            total: 2,
            published: 2,
            pendingModeration: 0,
            sold: 0,
            avgPublishedPriceEur: 111750,
            publishedPortfolioValueEur: 223500,
            byCategory: [{ name: "Coches", published_count: 2, share_pct: 100, bar_width_pct: 100 }],
          },
          inquiries: { total: 2, new: 1, answered: 1, responseRatePct: 50, activeSavedSearchAlerts: 3 },
          appointments: { total: 1, pending: 0, confirmed: 1, completed: 0 },
          community: { activeBuyers: 4, activeSellers: 2, openAbuseReports: 0, resolvedAbuseReports: 0 },
          marketMix: {
            ecoAndZeroPublished: 1,
            ecoAndZeroSharePct: 50,
            byFuelType: [
              { fuel_type: "electrico", label: "Eléctrico", published_count: 1, share_pct: 50, bar_width_pct: 50 },
              { fuel_type: "gasolina", label: "Gasolina", published_count: 1, share_pct: 50, bar_width_pct: 50 },
            ],
            topInquiredListing: {
              title: "Porsche Taycan 4S Performance",
              slug: "porsche-taycan-4s-t44",
              inquiries_count: 2,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ results: [], sessions: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 44 — Brand Atelier Showcase, Shareable Comparison Dossier, Seller Alert Demand & Admin Market Mix", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders sculpted Brand Atelier cards on HomePage and Shareable Comparison Dossier in ComparePage with 0 axe violations", async () => {
    installMockFetch("anon");
    const user = userEvent.setup();

    const homeRender = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <HomePage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const atelier = await screen.findByTestId("vm-home-brand-atelier");
    expect(within(atelier).getByText("Ducati")).toBeInTheDocument();
    expect((await axe.run(homeRender.container)).violations).toHaveLength(0);
    homeRender.unmount();

    window.sessionStorage.setItem("vm_compare_public_v1", JSON.stringify([VEH_A, VEH_B]));
    const cmpRender = render(
      <MemoryRouter initialEntries={["/comparar"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <ComparePage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const winnerBanner = await screen.findByTestId("vm-compare-winner-banner");
    expect(within(winnerBanner).getByText(/Ahorro a 5 años/i)).toBeInTheDocument();

    const copyBtn = within(winnerBanner).getByRole("button", { name: /Copiar comparativa/i });
    await user.click(copyBtn);
    expect(within(winnerBanner).getByText(/Comparativa copiada/i)).toBeInTheDocument();

    expect((await axe.run(cmpRender.container)).violations).toHaveLength(0);
  });

  it("displays Seller Alert Demand & 1-tap optimal price in AccountPortalPage and Admin Market Mix in AdminAnalyticsTab with 0 axe violations", async () => {
    installMockFetch("seller");
    const user = userEvent.setup();

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/mi-cuenta"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/mi-cuenta" element={<AccountPortalPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const analyzeBtn = await screen.findByRole("button", { name: /Analizar calidad/i });
    await user.click(analyzeBtn);

    const qualityCard = await screen.findByTestId("vm-seller-quality-card");
    expect(within(qualityCard).getByText(/3 alertas activas compatibles/i)).toBeInTheDocument();

    await user.click(within(qualityCard).getByRole("button", { name: /Aplicar precio óptimo/i }));
    const priceInput = document.getElementById("own-price-veh-taycan-t44") as HTMLInputElement;
    expect(priceInput.value).toBe("87900");

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();

    installMockFetch("admin");
    const adminRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=analytics"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AdminAnalyticsTab />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const mixPanel = await screen.findByTestId("vm-admin-market-mix");
    expect(within(mixPanel).getAllByText(/50\s*%/i).length).toBeGreaterThan(0);
    expect(within(mixPanel).getByText(/Porsche Taycan 4S Performance/i)).toBeInTheDocument();
    expect((await axe.run(adminRender.container)).violations).toHaveLength(0);
  });
});
