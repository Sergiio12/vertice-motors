import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { FinancingSimulator } from "../components/FinancingSimulator";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import type { VehicleListing } from "../types/domain";

const SAMPLE_SUV: VehicleListing = {
  public_id: "veh-cayenne-t45",
  slug: "porsche-cayenne-e-hybrid-t45",
  title: "Porsche Cayenne E-Hybrid",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Cayenne",
  year: 2024,
  mileage_km: 11200,
  power_cv: 470,
  fuel_type: "hibrido",
  transmission: "automatico",
  price_eur: 96000,
  monthly_from_eur: 1050,
  province: "Madrid",
  city: "Madrid",
  color: "Gris",
  status: "published",
  is_featured: true,
  is_favorited: false,
  published_at: "2026-10-25T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  environmental_badge: {
    code: "0",
    label: "Etiqueta 0 Emisiones",
    zbe_summary: "Acceso libre ZBE",
  },
};

function installMockFetch(asAdmin = false) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || "GET").toUpperCase();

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
              categories_section_title: "Explora por segmento y estilo",
              cars_card_title: "Coches",
              cars_card_description: "Deportivos, berlinas y SUV revisados.",
              motos_card_title: "Motocicletas",
              motos_card_description: "Superbikes y modelos naked.",
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero", "featured_vehicles", "categories_showcase"],
              sections_visibility: {
                hero: true,
                featured_vehicles: true,
                categories_showcase: true,
              },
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
              allowed_fuel_types: [{ value: "hibrido", label: "Híbrido" }],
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
      if (asAdmin) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              public_id: "usr-admin-t45",
              email: "admin@verticemotors.es",
              full_name: "Admin T45",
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
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true }],
          models: [],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/home-curated/")) {
      return new Response(
        JSON.stringify({
          summary: { published_total: 2, dgt_eco_zero_count: 2, min_monthly_from_eur: 1050, brands_active_count: 1 },
          featured_vehicles: [SAMPLE_SUV],
          latest_arrivals: [SAMPLE_SUV],
          exclusive_opportunities: [],
          most_searched_brands: [],
          sports_vehicles: [],
          premium_suvs: [SAMPLE_SUV],
          executive_sedans: [],
          hybrid_electric_vehicles: [SAMPLE_SUV],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/quote/") && method === "POST") {
      return new Response(
        JSON.stringify({
          regions_available: ["Madrid"],
          terms_available_months: [36, 60, 84],
          transfer: {
            price_eur: 96000,
            region: "Madrid",
            sale_mode: "private",
            itp_rate_pct: 4.0,
            estimated_tax_base_eur: 76800,
            itp_tax_eur: 3072,
            dgt_fee_eur: 55,
            total_acquisition_eur: 99127,
          },
          financing: {
            price_eur: 96000,
            down_payment_pct: 20,
            down_payment_eur: 19200,
            principal_eur: 76800,
            months: 60,
            tin_pct: 6.45,
            tae_pct: 7.25,
            opening_fee_pct: 1.5,
            opening_fee_eur: 1152,
            monthly_installment_eur: 1501,
            total_interest_eur: 13260,
            total_owed_eur: 91212,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/target-installment/") && method === "POST") {
      return new Response(
        JSON.stringify({
          feasible: true,
          target_monthly_eur: 1150,
          months: 60,
          required_down_payment_eur: 37200,
          required_down_payment_pct: 38.8,
          recommended_slider_pct: 40,
          resulting_monthly_eur: 1126,
          extra_prepayment_eur: 8000,
          interest_saved_with_prepayment_eur: 2140,
          months_reduced_with_prepayment: 7,
          summary_es:
            "Para situar tu cuota en torno a 1.150 €/mes a 60 meses necesitas una entrada aproximada de 37.200 € (40 %).",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/admin/moderation/listings/")) {
      return new Response(
        JSON.stringify({
          counts: { draft: 0, pending_moderation: 1, published: 1, paused: 0, sold: 0, rejected: 0 },
          results: [
            {
              ...SAMPLE_SUV,
              public_id: "veh-anom-t45",
              title: "BMW M4 Competition Sospechoso",
              price_eur: 14000,
              status: "pending_moderation",
              status_label: "Pendiente de moderación",
              description: "Texto breve.",
              seller_badge_es: "Vendedor particular",
              moderation_hints_es: ["Descripción breve"],
              price_triage: {
                tier: "great_deal",
                label_es: "Desviación acusada de precio",
                reference_eur: 84000,
                deviation_pct: -83.3,
                is_anomalous: true,
                anomaly_warning_es:
                  "Atención: el importe solicitado (14.000 €) está un 83 % por debajo de la referencia estimada (84.000 €). Verifique posible error tipográfico o señal antifraude.",
              },
              quick_review_templates_es: [
                "Por favor, confirme el precio de venta e incorpore al menos 3 fotografías nítidas del exterior e interior.",
                "Amplíe la descripción indicando historial de mantenimiento oficial y número de propietarios.",
              ],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ results: [], counts: {} }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 45 — Lifestyle Curators & SUV Tab, Target Installment Optimizer & Admin Moderation Price Triage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders HomePage Lifestyle Curators + SUV de referencia collection and Target Installment Optimizer with 0 axe violations", async () => {
    installMockFetch(false);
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

    const curators = await screen.findByTestId("vm-home-lifestyle-curators");
    expect(within(curators).getByText(/Gran Turismo y Deportivos/i)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /SUV de referencia/i })).toBeInTheDocument();
    expect((await axe.run(homeRender.container)).violations).toHaveLength(0);
    homeRender.unmount();

    const finRender = render(
      <MemoryRouter>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <FinancingSimulator slug="porsche-cayenne-e-hybrid-t45" priceEur={96000} />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const openTargetBtn = await screen.findByRole("button", {
      name: /Ajustar entrada para llegar a mi cuota ideal/i,
    });
    await user.click(openTargetBtn);

    await user.click(screen.getByRole("button", { name: /Calcular entrada necesaria/i }));
    const targetPanel = await screen.findByTestId("vm-target-installment-panel");
    expect(within(targetPanel).getAllByText(/37\.200\s*€/i).length).toBeGreaterThan(0);
    expect(within(targetPanel).getAllByText(/2\.140\s*€/i).length).toBeGreaterThan(0);

    await user.click(within(targetPanel).getByRole("button", { name: /Aplicar entrada recomendada/i }));
    expect((await axe.run(finRender.container)).violations).toHaveLength(0);
  });

  it("displays Price Anomaly Triage & 1-tap Quick Review Templates inside Admin Moderation Drawer with 0 axe violations", async () => {
    installMockFetch(true);
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=moderation"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/panel-admin" element={<AdminWorkspacePage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const inspectBtn = await screen.findByRole("button", { name: /Inspeccionar ficha/i });
    await user.click(inspectBtn);

    const triageBox = await screen.findByTestId("vm-admin-moderation-price-triage");
    expect(within(triageBox).getByText(/posible error tipográfico o señal antifraude/i)).toBeInTheDocument();

    const tplBtn = screen.getByRole("button", {
      name: /Por favor, confirme el precio de venta/i,
    });
    await user.click(tplBtn);

    const noteInput = document.getElementById("vm-drawer-review-note") as HTMLInputElement;
    expect(noteInput.value).toMatch(/confirme el precio de venta/i);

    expect((await axe.run(container)).violations).toHaveLength(0);
  });
});
