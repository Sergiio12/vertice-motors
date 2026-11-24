import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { TransferCostCalculator } from "../components/TransferCostCalculator";
import type { VehicleListing } from "../types/domain";

const FLAGSHIP_VEHICLE: VehicleListing = {
  public_id: "veh-gt3-t43",
  slug: "porsche-911-gt3-t43",
  title: "Porsche 911 GT3 Touring",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911 GT3",
  year: 2024,
  mileage_km: 5400,
  power_cv: 510,
  fuel_type: "gasolina",
  transmission: "automatico",
  price_eur: 189000,
  monthly_from_eur: 1790,
  province: "Madrid",
  city: "Madrid",
  color: "Negro Jet",
  status: "published",
  is_featured: true,
  is_favorited: false,
  published_at: "2026-10-20T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  environmental_badge: {
    code: "C",
    label: "Etiqueta C (Verde)",
    zbe_summary: "Circulación permitida",
  },
};

function installMockFetch() {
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
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero", "featured_vehicles"],
              sections_visibility: {
                hero: true,
                featured_vehicles: true,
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
              allowed_fuel_types: [
                { value: "gasolina", label: "Gasolina" },
                { value: "electrico", label: "Eléctrico" },
              ],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            regional: {
              transfer_tax_rates_by_region: { Madrid: 4.0 },
            },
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
          summary: {
            published_total: 1,
            dgt_eco_zero_count: 0,
            min_monthly_from_eur: 1790,
            brands_active_count: 1,
          },
          featured_vehicles: [FLAGSHIP_VEHICLE],
          latest_arrivals: [FLAGSHIP_VEHICLE],
          exclusive_opportunities: [],
          most_searched_brands: [],
          sports_vehicles: [FLAGSHIP_VEHICLE],
          hybrid_electric_vehicles: [],
          editorial_selection: {
            vehicle: FLAGSHIP_VEHICLE,
            curatorial_headline_es:
              "Porsche 911 GT3: arquitectura atmosférica de 510 CV con procedencia contrastada en Madrid",
            curatorial_note_es:
              "Configuración Touring de colección con libro sellado e historial íntegro verificable.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/?")) {
      return new Response(
        JSON.stringify({ count: 1, total_pages: 1, results: [FLAGSHIP_VEHICLE] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/porsche-911-gt3-t43/inspection-guide/")) {
      return new Response(
        JSON.stringify({
          vehicle_slug: "porsche-911-gt3-t43",
          powertrain_summary_es: "Motor bóxer atmosférico de 510 CV: conviene revisar régimen en frío y frenos.",
          inspection_points: [
            {
              area: "Frenos cerámicos y neumáticos",
              what_to_look_for_es: "Comprobar espesor de pastillas y fecha DOT de neumáticos.",
              why_it_matters_es: "Elemento de desgaste clave en deportivos de altas prestaciones.",
            },
            {
              area: "Libro de mantenimiento oficial",
              what_to_look_for_es: "Verificar intervalos sellados por fecha y kilometraje.",
              why_it_matters_es: "Acredita trazabilidad real del kilometraje.",
            },
          ],
          suggested_questions_es: ["¿Dispone de facturas de las revisiones anuales?"],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/inspection-score/") && method === "POST") {
      return new Response(
        JSON.stringify({
          checked_count: 2,
          total_points: 2,
          attention_count: 1,
          completion_pct: 100,
          readiness_score_pct: 78,
          verdict_level: "negotiate_adjustments",
          verdict_title_es: "Puntos con observación para aclarar antes de cerrar",
          recommended_next_step_es: "Solicite aclaración sobre los puntos marcados antes de formalizar señal.",
          followup_message_es:
            "Hola, tras revisar la guía técnica del Porsche 911 GT3 Touring me gustaría aclarar el estado de: Frenos cerámicos y neumáticos.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/trip-energy-estimate/") && method === "POST") {
      return new Response(
        JSON.stringify({
          consumption_label_es: "10,6 L/100 km",
          unit_price_label_es: "1,62 €/L orientativo",
          cost_per_100km_eur: 17,
          trip_distance_km: 300,
          trip_one_way_eur: 52,
          trip_round_trip_eur: 103,
          monthly_distance_km: 1200,
          monthly_energy_eur: 206,
          summary_es: "Un trayecto de 300 km supone aprox. 52 € (103 € ida y vuelta).",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/porsche-911-gt3-t43/")) {
      if (url.includes("/similar/")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.includes("/quote/")) {
        return new Response(
          JSON.stringify({
            regions_available: ["Madrid"],
            terms_available_months: [60],
            transfer: {
              price_eur: 189000,
              region: "Madrid",
              sale_mode: "private",
              itp_rate_pct: 4.0,
              estimated_tax_base_eur: 151200,
              itp_tax_eur: 6048,
              dgt_fee_eur: 55,
              total_acquisition_eur: 195103,
            },
            financing: {
              price_eur: 189000,
              down_payment_pct: 20,
              down_payment_eur: 37800,
              principal_eur: 151200,
              months: 60,
              tin_pct: 6.45,
              tae_pct: 7.21,
              opening_fee_pct: 1.5,
              opening_fee_eur: 2268,
              monthly_installment_eur: 2955,
              total_interest_eur: 26100,
              total_owed_eur: 177300,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          ...FLAGSHIP_VEHICLE,
          description: "Unidad nacional con libro oficial sellado.",
          images: [
            {
              id: 1,
              image_url: "/media/vehicles/porsche-911-gt.jpg",
              alt_text: "Porsche 911 GT3 Touring",
              display_order: 0,
            },
          ],
          seller: {
            display_name: "Carlos Propietario",
            seller_type: "private",
            city: "Madrid",
          },
          price_history: [],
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

describe("Tier 43 — Editorial Spotlight Stage, Interactive Inspection Scorecard & Trip Energy Calculator", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders Flagship Editorial Spotlight on HomePage and Trip Energy Estimator in TransferCostCalculator with 0 axe violations", async () => {
    installMockFetch();
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div>
                <HomePage />
                <TransferCostCalculator slug="porsche-911-gt3-t43" priceEur={189000} />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const spotlight = await screen.findByTestId("vm-home-editorial-spotlight");
    expect(within(spotlight).getByText(/arquitectura atmosférica de 510 CV/i)).toBeInTheDocument();

    const openTripBtn = screen.getByRole("button", { name: /Calcular gasto real por viaje o al mes/i });
    await user.click(openTripBtn);

    const tripPanel = await screen.findByTestId("vm-trip-energy-panel");
    expect(within(tripPanel).getByText(/10,6 L\/100 km/i)).toBeInTheDocument();
    expect(within(tripPanel).getAllByText(/103\s*€/i).length).toBeGreaterThan(0);

    expect((await axe.run(container)).violations).toHaveLength(0);
  });

  it("evaluates interactive Buyer Inspection Scorecard on VehicleDetailPage and prefills follow-up observations into contact form", async () => {
    installMockFetch();
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-gt3-t43"]}>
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

    const guideBtn = await screen.findByRole("button", { name: /Guía de revisión/i });
    await user.click(guideBtn);

    const obsBtn = await screen.findByRole("button", {
      name: /Marcar observación en Frenos cerámicos y neumáticos/i,
    });
    await user.click(obsBtn);

    const okBtn = screen.getByRole("button", {
      name: /Marcar correcto en Libro de mantenimiento oficial/i,
    });
    await user.click(okBtn);

    await user.click(screen.getByRole("button", { name: /Obtener dictamen de visita/i }));

    const verdictCard = await screen.findByTestId("vm-inspection-scorecard-verdict");
    expect(within(verdictCard).getByText(/Puntos con observación para aclarar/i)).toBeInTheDocument();

    await user.click(within(verdictCard).getByRole("button", { name: /Pasar observaciones a la consulta/i }));

    const msgArea = document.getElementById("cnt-msg") as HTMLTextAreaElement;
    expect(msgArea.value).toMatch(/Frenos cerámicos y neumáticos/i);

    expect((await axe.run(container)).violations).toHaveLength(0);
  });
});
