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
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { HelpManualPage } from "../pages/HelpManualPage";
import type { VehicleListing } from "../types/domain";

const FEATURED_CAR: VehicleListing = {
  public_id: "veh-t47-01",
  slug: "porsche-911-carrera-gts-t47",
  title: "Porsche 911 Carrera GTS",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911",
  year: 2024,
  mileage_km: 6800,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  price_eur: 162900,
  monthly_from_eur: 1840,
  province: "Madrid",
  city: "Madrid",
  color: "Negro",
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
    code: "C",
    label: "Etiqueta C",
    zbe_summary: "Acceso ZBE según ordenanza",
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
              default_sort: "-published_at",
              sort_options: [{ value: "-published_at", label: "Más recientes" }],
              allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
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
              notifications_center: true,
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
              public_id: "usr-t47",
              email: "usuario@verticemotors.es",
              full_name: "Elena Vendedora",
              role: "user",
              permissions: [],
              mfa_enabled: false,
              seller_type: "private",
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

    if (url.includes("/api/v1/catalog/home-curated/")) {
      return new Response(
        JSON.stringify({
          summary: {
            published_total: 4,
            dgt_eco_zero_count: 2,
            min_monthly_from_eur: 620,
            brands_active_count: 3,
          },
          featured_vehicles: [FEATURED_CAR],
          latest_arrivals: [FEATURED_CAR],
          exclusive_opportunities: [FEATURED_CAR],
          most_searched_brands: [
            { slug: "porsche", name: "Porsche", country_origin: "Alemania", published_count: 2, min_price_eur: 112000 },
          ],
          price_drop_highlights: [
            {
              slug: FEATURED_CAR.slug,
              title: "Porsche 911 Carrera GTS",
              brand_name: "Porsche",
              city: "Madrid",
              previous_price_eur: 172900,
              new_price_eur: 162900,
              drop_eur: 10000,
              drop_pct: 5.8,
              monthly_from_eur: 1840,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/listings/?")) {
      return new Response(JSON.stringify({ count: 1, results: [FEATURED_CAR] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes(`/api/v1/catalog/listings/${FEATURED_CAR.slug}/similar/`)) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes(`/api/v1/catalog/listings/${FEATURED_CAR.slug}/`)) {
      return new Response(
        JSON.stringify({
          ...FEATURED_CAR,
          description: "Unidad nacional con libro sellado y configuración exclusiva.",
          images: [{ id: 1, image_url: "/media/vehicles/porsche-911-gt.jpg", is_primary: true }],
          price_history: [
            { previous_price_eur: 167900, new_price_eur: 162900, created_at: "2026-10-30T10:00:00Z" },
            { previous_price_eur: 172900, new_price_eur: 167900, created_at: "2026-10-20T10:00:00Z" },
          ],
          price_evolution_summary: {
            has_history: true,
            events_count: 2,
            initial_price_eur: 172900,
            current_price_eur: 162900,
            net_change_eur: -10000,
            total_drop_eur: 10000,
            total_drop_pct: 5.8,
            trend: "dropped",
            headline_es: "Rebaja acumulada verificada de 10.000 € (-5,8 %)",
            events: [
              {
                previous_price_eur: 167900,
                new_price_eur: 162900,
                delta_eur: -5000,
                delta_pct: -3.0,
                direction: "down",
                label_es: "-5.000 € (-3,0 %)",
                created_at: "2026-10-30T10:00:00Z",
              },
              {
                previous_price_eur: 172900,
                new_price_eur: 167900,
                delta_eur: -5000,
                delta_pct: -2.9,
                direction: "down",
                label_es: "-5.000 € (-2,9 %)",
                created_at: "2026-10-20T10:00:00Z",
              },
            ],
          },
          seller: { display_name: "Elena V.", seller_type_label: "Particular", member_since_year: 2025 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/inquiries/")) {
      return new Response(
        JSON.stringify({
          summary: {
            total_count: 2,
            pending_count: 1,
            answered_count: 1,
            response_rate_pct: 50,
            avg_response_minutes: 35,
            status_label_es: "1 consulta pendiente · 50 % respondidas",
          },
          results: [
            {
              id: 701,
              listing_title: "Porsche 911 Carrera GTS",
              listing_slug: FEATURED_CAR.slug,
              sender_name: "Carlos Interesado",
              sender_email: "carlos@ejemplo.es",
              topic: "estado",
              message: "¿Aceptarías revisión en centro oficial?",
              status: "new",
              reply_message: "",
              created_at: "2026-11-01T10:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/appointments/")) {
      return new Response(
        JSON.stringify({
          summary: { total_count: 1, pending_count: 1, confirmed_count: 0, cancelled_count: 0 },
          results: [
            {
              public_id: "appt-seller-t47",
              listing_title: "Porsche 911 Carrera GTS",
              listing_slug: FEATURED_CAR.slug,
              requester_name: "Marta Visita",
              requester_email: "marta@ejemplo.es",
              appointment_kind: "visita_presencial",
              scheduled_for: "2026-11-10T11:00:00Z",
              status: "pending",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/inquiries/mine/")) {
      return new Response(
        JSON.stringify({
          summary: { total_count: 1, answered_count: 1, awaiting_reply_count: 0 },
          results: [
            {
              id: 801,
              listing_title: "Audi RS6 Avant",
              listing_slug: "audi-rs6-avant",
              sender_name: "Elena Vendedora",
              sender_email: "usuario@verticemotors.es",
              topic: "estado",
              message: "¿Tiene neumáticos de invierno?",
              status: "answered",
              reply_message: "Sí, incluye juego Michelin Pilot Alpin.",
              created_at: "2026-10-29T10:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/appointments/mine/")) {
      return new Response(
        JSON.stringify({
          summary: { total_count: 1, pending_count: 0, confirmed_count: 1, cancelled_count: 0 },
          results: [
            {
              public_id: "appt-mine-t47",
              listing_title: "Audi RS6 Avant",
              listing_slug: "audi-rs6-avant",
              requester_name: "Elena Vendedora",
              requester_email: "usuario@verticemotors.es",
              appointment_kind: "prueba_dinamica",
              scheduled_for: "2026-11-12T17:00:00Z",
              status: "confirmed",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/notifications/")) {
      return new Response(JSON.stringify({ unread_count: 0, results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("/api/v1/cms/faqs/")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ results: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 47 — Price Drop Spotlight, Verified Price Evolution, Communications Pulse & Help Quick Chips", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders server-computed price_drop_highlights spotlight on HomePage with 0 axe violations", async () => {
    installMockFetch(false);
    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/" element={<HomePage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const dropSection = await screen.findByTestId("home-price-drop-spotlight");
    expect(within(dropSection).getByText(/Rebajas verificadas en escaparate/i)).toBeInTheDocument();
    expect(within(dropSection).getByText(/-10\.000 €/)).toBeInTheDocument();
    expect(within(dropSection).getByText(/5,8 %/)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
    unmount();
  });

  it("renders server-computed price_evolution_summary timeline card on VehicleDetailPage with 0 axe violations", async () => {
    installMockFetch(false);
    const { container, unmount } = render(
      <MemoryRouter initialEntries={[`/vehiculo/${FEATURED_CAR.slug}`]}>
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

    const evoCard = await screen.findByTestId("vm-price-evolution-card");
    expect(
      within(evoCard).getByText(/Rebaja acumulada verificada de 10\.000 € \(-5,8 %\)/i)
    ).toBeInTheDocument();
    expect(within(evoCard).getByText(/-5\.000 € \(-3,0 %\)/)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
    unmount();
  });

  it("renders server-computed communications executive strip and 1-tap triage filter on AccountPortalPage (?tab=inquiries) with 0 axe violations", async () => {
    installMockFetch(true);
    const user = userEvent.setup();

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=inquiries"]}>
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

    const strip = await screen.findByTestId("vm-inquiries-executive-strip");
    expect(within(strip).getAllByText(/50 %/).length).toBeGreaterThanOrEqual(1);
    expect(within(strip).getByText(/35 min/i)).toBeInTheDocument();

    // Filter to Citas only
    const citasFilterBtn = within(strip).getByRole("button", { name: /Solo citas/i });
    await user.click(citasFilterBtn);
    expect(screen.queryByText(/¿Tiene neumáticos de invierno\?/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Marta Visita/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
    unmount();
  });

  it("provides 1-tap quick-search topic chips on HelpManualPage (/ayuda) with 0 axe violations", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/ayuda"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/ayuda" element={<HelpManualPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const chipBar = await screen.findByTestId("help-quick-search-chips");
    const chip = within(chipBar).getByRole("button", { name: /Cambio de nombre/i });
    await user.click(chip);

    const searchInput = screen.getByLabelText(/Buscar una duda o función/i) as HTMLInputElement;
    expect(searchInput.value.toLowerCase()).toContain("cambio de nombre");

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
    unmount();
  });
});
