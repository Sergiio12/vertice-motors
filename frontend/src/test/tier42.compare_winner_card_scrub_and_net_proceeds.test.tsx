import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { VehicleCard } from "../components/VehicleCard";
import { CompareComparisonSurface } from "../components/CompareModal";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import type { VehicleListing } from "../types/domain";
import React, { useEffect } from "react";

const SAMPLE_MULTI_PHOTO_VEHICLE: VehicleListing = {
  public_id: "veh-taycan-t42",
  slug: "porsche-taycan-t42",
  title: "Porsche Taycan Performance",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Taycan",
  year: 2025,
  mileage_km: 8000,
  power_cv: 408,
  fuel_type: "electrico",
  transmission: "automatico",
  price_eur: 64000,
  monthly_from_eur: 615,
  province: "Madrid",
  city: "Madrid",
  color: "Blanco Hielo",
  status: "published",
  is_featured: true,
  is_favorited: false,
  published_at: "2026-10-15T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/taycan-performance.jpg",
  gallery_preview_urls: [
    "/media/vehicles/taycan-performance.jpg",
    "/media/vehicles/porsche-911-gt.jpg",
    "/media/vehicles/audi-rs-avant.jpg",
  ],
  image_count: 3,
  environmental_badge: {
    code: "0",
    label: "Etiqueta 0 Emisiones",
    zbe_summary: "Acceso libre ZBE",
  },
};

const SAMPLE_SECOND_VEHICLE: VehicleListing = {
  ...SAMPLE_MULTI_PHOTO_VEHICLE,
  public_id: "veh-m4-t42",
  slug: "bmw-m4-comp-t42",
  title: "BMW M4 Competition Coupé",
  brand_slug: "bmw",
  brand_name: "BMW",
  model_name: "M4 Competition",
  year: 2023,
  mileage_km: 22000,
  power_cv: 510,
  fuel_type: "gasolina",
  price_eur: 82000,
  monthly_from_eur: 790,
  primary_image: "/media/vehicles/bmw-m4-coupe.jpg",
  gallery_preview_urls: ["/media/vehicles/bmw-m4-coupe.jpg"],
  image_count: 1,
};

const PreloadCompareHelper: React.FC = () => {
  const { addToCompare } = useCompare();
  useEffect(() => {
    addToCompare(SAMPLE_MULTI_PHOTO_VEHICLE);
    addToCompare(SAMPLE_SECOND_VEHICLE);
  }, [addToCompare]);
  return <CompareComparisonSurface embeddedInPage />;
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
              allowed_fuel_types: [
                { value: "gasolina", label: "Gasolina" },
                { value: "electrico", label: "Eléctrico" },
              ],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            regional: {
              transfer_tax_rates_by_region: { Madrid: 4.0, Extremadura: 6.0 },
            },
            forms_workflows: {
              contact_topics: ["Información general"],
              contact_require_phone: false,
              contact_max_message_chars: 1200,
              listing_min_description_chars: 40,
            },
            feature_toggles: {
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
      return new Response(
        JSON.stringify({
          authenticated: true,
          user: {
            id: 21,
            email: "elena@verticemotors.es",
            full_name: "Elena Vendedora",
            role_slug: "user",
            city: "Madrid",
            phone: "+34 600 111 222",
            mfa_enabled: false,
            permissions: [],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/metadata/")) {
      return new Response(
        JSON.stringify({
          categories: [{ id: 1, slug: "coches", name: "Coches" }],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "DE", category_slugs: ["coches"], is_active: true }],
          models: [{ id: 1, slug: "taycan", name: "Taycan", brand_slug: "porsche", category_slug: "coches", default_body_style: "Berlina" }],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/compare/") && method === "POST") {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      const profile = body.priority_profile || "balanced";
      const winnerIsPerf = profile === "performance";
      return new Response(
        JSON.stringify({
          vehicles: [SAMPLE_MULTI_PHOTO_VEHICLE, SAMPLE_SECOND_VEHICLE],
          highlights: {
            priority_profile: profile,
            priority_label_es: winnerIsPerf ? "Prestaciones y potencia" : "Equilibrio global",
            recommended_winner_public_id: winnerIsPerf ? "veh-m4-t42" : "veh-taycan-t42",
            recommended_winner_title: winnerIsPerf ? "BMW M4 Competition Coupé" : "Porsche Taycan Performance",
            recommended_reason_es: winnerIsPerf
              ? "Lidera en potencia pura con 510 CV para conducción deportiva."
              : "Mejor equilibrio global entre desembolso llave en mano, etiqueta CERO y kilometraje.",
            profile_scores_pct: winnerIsPerf
              ? { "veh-taycan-t42": 74, "veh-m4-t42": 94 }
              : { "veh-taycan-t42": 92, "veh-m4-t42": 78 },
            turnkey_price_eur: { "veh-taycan-t42": 66105, "veh-m4-t42": 84679 },
            annual_tco_eur: { "veh-taycan-t42": 1820, "veh-m4-t42": 3690 },
            horizon_total_outlay_eur: { "veh-taycan-t42": 75205, "veh-m4-t42": 103129 },
            verdict_es: "Comparativa calculada en servidor.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/seller-net-proceeds/") && method === "POST") {
      return new Response(
        JSON.stringify({
          asking_price_eur: 48900,
          outstanding_loan_eur: 12400,
          pre_sale_prep_eur: 350,
          net_in_pocket_eur: 36150,
          buyer_monthly_from_eur: 472,
          buyer_turnkey_eur: 50520,
          has_loan_payoff: true,
          summary_es: "Recibirás 36.150 € limpios tras cancelar reserva/préstamo y preparación previa.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ results: [], unread_count: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 42 — Priority-Weighted Comparator Winner, Multi-Photo Card Scrub & Seller Net Proceeds", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("supports multi-photo scrubbing inside VehicleCard and priority-weighted server winner in CompareComparisonSurface", async () => {
    installMockFetch();
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div>
                <VehicleCard vehicle={SAMPLE_MULTI_PHOTO_VEHICLE} />
                <PreloadCompareHelper />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    // Multi-photo VehicleCard scrub
    const nextPhotoBtn = screen.getByRole("button", {
      name: /Foto siguiente de Porsche Taycan Performance/i,
    });
    await user.click(nextPhotoBtn);
    expect(screen.getByText(/2\s*\/\s*3/)).toBeInTheDocument();

    // Priority-weighted Comparator Winner Banner
    const winnerBanner = await screen.findByTestId("vm-compare-winner-banner");
    expect(within(winnerBanner).getByText(/Porsche Taycan Performance/i)).toBeInTheDocument();

    const prioritySelect = screen.getByLabelText(/Prioridad:/i);
    await user.selectOptions(prioritySelect, "performance");

    const updatedBanner = await screen.findByTestId("vm-compare-winner-banner");
    expect(within(updatedBanner).getByText(/BMW M4 Competition Coupé/i)).toBeInTheDocument();
    expect(screen.getByText(/Encaje 94\/100/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
  });

  it("computes clean seller net proceeds and buyer monthly attractiveness in AccountPortalPage (?tab=publish)", async () => {
    installMockFetch();
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=publish"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AccountPortalPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const openNetBtn = await screen.findByRole("button", { name: /Calcular cuánto recibiré limpio/i });
    await user.click(openNetBtn);

    const loanInput = screen.getByLabelText(/Préstamo o reserva pendiente/i);
    await user.clear(loanInput);
    await user.type(loanInput, "12400");

    const prepInput = screen.getByLabelText(/Puesta a punto o ITV opcional/i);
    await user.clear(prepInput);
    await user.type(prepInput, "350");

    await user.click(screen.getByRole("button", { name: /Ver importe limpio en cuenta/i }));

    const netPanel = await screen.findByTestId("vm-seller-net-proceeds-panel");
    expect(within(netPanel).getAllByText(/36\.150\s*€/i).length).toBeGreaterThan(0);
    expect(within(netPanel).getByText(/472\s*€\/mes/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
  });
});
