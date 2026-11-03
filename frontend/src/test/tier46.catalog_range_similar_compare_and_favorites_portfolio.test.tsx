import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import type { VehicleListing } from "../types/domain";

const BASE_CAR: VehicleListing = {
  public_id: "veh-base-t46",
  slug: "porsche-macan-s-t46",
  title: "Porsche Macan S",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Macan",
  year: 2024,
  mileage_km: 12000,
  power_cv: 380,
  fuel_type: "hibrido",
  transmission: "automatico",
  price_eur: 82000,
  monthly_from_eur: 920,
  province: "Madrid",
  city: "Madrid",
  color: "Gris",
  status: "published",
  is_featured: true,
  is_favorited: true,
  published_at: "2026-10-25T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  environmental_badge: {
    code: "ECO",
    label: "Etiqueta ECO",
    zbe_summary: "Acceso ZBE permitido",
  },
};

const ALT_CAR: VehicleListing = {
  ...BASE_CAR,
  public_id: "veh-alt-t46",
  slug: "porsche-macan-gts-t46",
  title: "Porsche Macan GTS",
  year: 2023,
  mileage_km: 24000,
  power_cv: 440,
  fuel_type: "gasolina",
  price_eur: 74000,
  monthly_from_eur: 830,
  affinity_reason_es: "Mismo segmento SUV y marca Porsche",
  comparison_delta: {
    price_diff_eur: -8000,
    monthly_diff_eur: -90,
    delta_badge_es: "8.000 € menos que esta unidad",
  },
};

function installMockFetch(asUser = false) {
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
              hero_title: "Vehículos seleccionados",
              hero_subtitle: "Cálculo en servidor.",
              hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
              hero_primary_cta_label: "Catálogo",
              hero_primary_cta_href: "/catalogo",
              hero_secondary_cta_label: "Publicar",
              hero_secondary_cta_href: "/mi-cuenta",
              show_quick_search: true,
              featured_section_title: "Destacados",
              featured_section_subtitle: "",
              categories_section_title: "Segmentos",
              cars_card_title: "Coches",
              cars_card_description: "Turismos",
              motos_card_title: "Motos",
              motos_card_description: "Motocicletas",
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero"],
              sections_visibility: { hero: true },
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
              default_sort: "-published_at",
              sort_options: [
                { value: "-published_at", label: "Más recientes" },
                { value: "power_desc", label: "Mayor potencia" },
              ],
              allowed_fuel_types: [
                { value: "hibrido", label: "Híbrido" },
                { value: "gasolina", label: "Gasolina" },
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
              saved_search_alerts: true,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/auth/me/")) {
      if (asUser) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              public_id: "usr-buyer-t46",
              email: "buyer@verticemotors.es",
              full_name: "Comprador T46",
              phone: "+34 600 111 222",
              city: "Madrid",
              seller_type: "private",
              company_name: "",
              role_slug: "user",
              role_name: "Usuario",
              account_status: "active",
              email_verified: true,
              mfa_enabled: false,
              requires_mfa: false,
              marketing_opt_in: false,
              permissions: [],
              created_at: "2026-10-01T10:00:00Z",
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
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true }],
          models: [],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/?")) {
      return new Response(
        JSON.stringify({
          count: 2,
          total_pages: 1,
          current_page: 1,
          page_size: 12,
          next: null,
          previous: null,
          results: [BASE_CAR, ALT_CAR],
          facets: {
            by_category: { coches: 2 },
            by_fuel_type: { hibrido: 1, gasolina: 1 },
            by_transmission: { automatico: 2 },
            by_province: { Madrid: 2 },
            price_range: { min_eur: 74000, avg_eur: 78000, max_eur: 82000 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/porsche-macan-s-t46/similar/")) {
      return new Response(JSON.stringify({ results: [ALT_CAR] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/v1/catalog/listings/porsche-macan-s-t46/")) {
      return new Response(
        JSON.stringify({
          ...BASE_CAR,
          description: "SUV híbrido con mantenimiento oficial completo y único propietario.",
          images: [],
          price_history: [],
          seller: { display_name: "Particular Madrid", seller_type: "private", city: "Madrid" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/favorites/")) {
      return new Response(
        JSON.stringify({
          results: [BASE_CAR, ALT_CAR],
          portfolio_summary: {
            saved_count: 2,
            min_price_eur: 74000,
            max_price_eur: 82000,
            min_monthly_from_eur: 830,
            eco_zero_count: 1,
            price_drops_count: 1,
            max_price_drop_eur: 4500,
            headline_es: "2 unidades guardadas · 1 rebaja reciente verificada de hasta 4.500 €.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ results: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 46 — Catalog Market Range & Power Filter, 1-Tap Similar Compare Delta & Saved Garage Portfolio", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders Catalog Market Range Bar + Min Power chip and Detail 1-Tap Similar Compare with 0 axe violations", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const catRender = render(
      <MemoryRouter initialEntries={["/catalogo?min_power=260&body_style=suv"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CatalogPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const rangeBar = await screen.findByTestId("vm-catalog-market-range");
    expect(within(rangeBar).getAllByText(/78\.000\s*€/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /Quitar filtro Potencia mín\.: 260 CV/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quitar filtro Estilo: SUV/i })).toBeInTheDocument();
    expect((await axe.run(catRender.container)).violations).toHaveLength(0);
    catRender.unmount();

    const detRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-macan-s-t46"]}>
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

    const simSection = await screen.findByTestId("vm-similar-vehicles-section");
    expect(within(simSection).getByText(/8\.000 € menos que esta unidad/i)).toBeInTheDocument();

    const directCmpBtn = within(simSection).getByRole("button", {
      name: /Comparar frente a esta unidad/i,
    });
    await user.click(directCmpBtn);

    const rawStored = window.sessionStorage.getItem("vm_compare_public_v1") || "[]";
    expect(rawStored).toContain("veh-base-t46");
    expect(rawStored).toContain("veh-alt-t46");
    expect((await axe.run(detRender.container)).violations).toHaveLength(0);
  });

  it("renders 100%-Backend Saved Garage Portfolio Summary in AccountPortalPage (?tab=favorites) with 0 axe violations", async () => {
    installMockFetch(true);

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=favorites"]}>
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

    const summaryCard = await screen.findByTestId("vm-favorites-portfolio-summary");
    expect(within(summaryCard).getByText(/1 rebaja reciente verificada de hasta 4\.500 €/i)).toBeInTheDocument();
    expect(within(summaryCard).getAllByText(/830\s*€\/mes/i).length).toBeGreaterThan(0);
    expect((await axe.run(container)).violations).toHaveLength(0);
  });
});
