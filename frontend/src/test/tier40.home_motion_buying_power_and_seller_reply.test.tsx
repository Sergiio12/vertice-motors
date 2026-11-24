import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { HelpManualPage } from "../pages/HelpManualPage";
import { PublicContentPage } from "../pages/PublicContentPage";
import { NotFoundPage } from "../pages/NotFoundPage";

const SAMPLE_VEHICLE = {
  public_id: "pub-t40-car",
  slug: "porsche-macan-s-2024",
  title: "Porsche Macan S AWD",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Macan S",
  year: 2024,
  mileage_km: 14200,
  power_cv: 380,
  fuel_type: "gasolina" as const,
  fuel_type_label: "Gasolina",
  transmission: "automatico" as const,
  transmission_label: "Automático",
  price_eur: 68000,
  monthly_from_eur: 726,
  province: "Madrid",
  city: "Madrid",
  color: "Gris Vulcano",
  seller_name: "Lucía P.",
  status: "published" as const,
  published_at: "2026-10-20T10:00:00Z",
  is_featured: true,
  is_favorited: false,
  environmental_badge: {
    code: "C",
    label: "Etiqueta C",
    zbe_summary: "Acceso general permitido conforme a normativa local.",
  },
  price_indicator: {
    tier: "good_price",
    label: "Buen precio",
    reference_eur: 70500,
    deviation_pct: -3.5,
    explanation_es: "Situado por debajo de unidades equivalentes.",
  },
  primary_image: "/media/vehicles/taycan-performance.jpg",
  images: [
    {
      id: 1,
      image_url: "/media/vehicles/taycan-performance.jpg",
      alt_text: "Porsche Macan S",
      width: 1200,
      height: 800,
      display_order: 0,
    },
  ],
  dynamic_attributes: {},
  commercial_tags: ["Historial completo"],
  description: "Unidad impecable.",
};

function installMockFetch(authenticated = false) {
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
              promo_banner_enabled: true,
              promo_banner_title: "Transparencia total",
              promo_banner_body: "Impuestos y cambio de nombre calculados en servidor.",
              promo_banner_cta_label: "Ver inventario",
              promo_banner_cta_href: "/catalogo",
              sections_order: [
                "hero",
                "featured_vehicles",
                "categories_showcase",
                "value_pillars",
                "promo_banner",
                "faq_section",
              ],
              sections_visibility: {
                hero: true,
                featured_vehicles: true,
                categories_showcase: true,
                value_pillars: true,
                promo_banner: true,
                faq_section: true,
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
              allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            forms_workflows: {
              contact_topics: ["Información general", "Propuesta de compra"],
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
              notifications_center: true,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/auth/me/")) {
      return new Response(
        JSON.stringify(
          authenticated
            ? {
                authenticated: true,
                user: {
                  id: 11,
                  email: "lucia@verticemotors.es",
                  full_name: "Lucía Propietaria",
                  role_slug: "user",
                  city: "Madrid",
                  phone: "+34 600 123 456",
                  mfa_enabled: false,
                  permissions: [],
                },
              }
            : { authenticated: false, user: null }
        ),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/metadata/")) {
      return new Response(
        JSON.stringify({
          categories: [
            { id: 1, slug: "coches", name: "Coches" },
            { id: 2, slug: "motos", name: "Motos" },
          ],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "DE", category_slugs: ["coches"], is_active: true }],
          models: [{ id: 1, slug: "macan-s", name: "Macan S", brand_slug: "porsche", category_slug: "coches", default_body_style: "SUV" }],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/home-curated/")) {
      return new Response(
        JSON.stringify({
          summary: {
            published_total: 4,
            dgt_eco_zero_count: 2,
            min_monthly_from_eur: 295,
          },
          featured: [SAMPLE_VEHICLE],
          recent_arrivals: [SAMPLE_VEHICLE],
          opportunities: [SAMPLE_VEHICLE],
          sport_selection: [SAMPLE_VEHICLE],
          eco_selection: [],
          top_brands: [{ slug: "porsche", name: "Porsche", published_count: 2, min_price_eur: 58900 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/affordability/") && method === "POST") {
      return new Response(
        JSON.stringify({
          max_monthly_eur: 420,
          down_payment_eur: 6000,
          months: 60,
          region: "Madrid",
          max_vehicle_price_eur: 26380,
          estimated_transfer_eur: 900,
          matching_vehicles_count: 3,
          summary_es:
            "Con hasta 420 €/mes durante 60 meses y 6.000 € de entrada en Madrid, puedes adquirir un vehículo de hasta 26.380 €.",
          recommended_listings: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/cms/faqs/")) {
      return new Response(
        JSON.stringify({
          results: [
            {
              id: 1,
              question: "¿Cómo se calculan los gastos de cambio de nombre?",
              answer: "El servidor aplica el tipo oficial de ITP de tu Comunidad Autónoma y la tasa DGT.",
              category: "finanzas",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/cms/pages/sobre-nosotros/")) {
      return new Response(
        JSON.stringify({
          slug: "sobre-nosotros",
          title: "Sobre VÉRTICE Motors",
          summary: "Plataforma especializada en compraventa transparente de coches y motocicletas.",
          reading_time_label_es: "2 min de lectura",
          body_markdown: "",
          content_blocks: [
            { type: "heading", text: "Criterio de selección editorial" },
            { type: "paragraph", text: "Cada solicitud pasa por revisión antes de mostrarse en el escaparate." },
            { type: "heading", text: "Cálculo fiscal y financiero exacto" },
            { type: "paragraph", text: "Todas las cifras llave en mano se calculan en servidor." },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/inquiries/77/smart-reply/") && method === "POST") {
      return new Response(
        JSON.stringify({
          intent: "counteroffer",
          intent_label_es: "Contraoferta cordial",
          counter_price_eur: 66500,
          reply_text_es:
            "Hola Javier Comprador, muchas gracias por tu interés en mi Porsche Macan S AWD. Podría ajustar el importe a 66.500 € manteniendo todas las revisiones al día. Quedo a tu disposición para verlo en Madrid.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/seller/inquiries/")) {
      return new Response(
        JSON.stringify({
          results: [
            {
              id: 77,
              listing_title: "Porsche Macan S AWD",
              listing_slug: "porsche-macan-s-2024",
              sender_name: "Javier Comprador",
              sender_email: "javier@ejemplo.es",
              topic: "Propuesta de compra",
              message: "Hola Lucía, ¿podríamos cerrar en 64.500 €?",
              status: "new",
              reply_message: "",
              created_at: "2026-10-28T11:00:00Z",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (
      url.includes("/api/v1/seller/appointments/") ||
      url.includes("/api/v1/inquiries/mine/") ||
      url.includes("/api/v1/appointments/mine/") ||
      url.includes("/api/v1/notifications/")
    ) {
      return new Response(JSON.stringify({ results: [], unread_count: 0 }), {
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

describe("Tier 40 — Flagship Home Motion & Buying Power Studio, Seller Smart Reply & Inner-Surface Facelift", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("delivers interactive Home Buying-Power Studio, 3D tilt showcase & Buyer/Seller journey switcher with 0 axe violations", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const { container } = render(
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

    expect(await screen.findByTestId("vm-hero-tilt-frame")).toBeInTheDocument();
    expect(screen.getByTestId("vm-hero-slide-progress")).toBeInTheDocument();

    // Switch Hero Command Dock to server-backed Buying-Power mode
    const monthlyModeBtn = screen.getByRole("button", { name: /Por cuota mensual/i });
    await user.click(monthlyModeBtn);

    const studio = screen.getByTestId("vm-home-buying-power-studio");
    const monthlyInput = within(studio).getByLabelText(/Cuota mensual cómoda/i);
    await user.clear(monthlyInput);
    await user.type(monthlyInput, "420");

    await user.click(within(studio).getByRole("button", { name: /Calcular qué vehículo puedo comprar/i }));
    expect((await within(studio).findAllByText(/26\.380\s*€/i)).length).toBeGreaterThanOrEqual(1);
    expect(within(studio).getByRole("link", { name: /Ver catálogo hasta este precio/i })).toHaveAttribute(
      "href",
      "/catalogo?max_price=26380"
    );

    // Switch interactive Buyer vs Seller process timeline
    const sellerTrackBtn = screen.getByRole("button", { name: /Quiero vender mi vehículo/i });
    await user.click(sellerTrackBtn);
    expect(screen.getByText(/Revisión editorial y publicación segura/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("provides 1-tap server-generated Smart Replies for sellers in AccountPortalPage (?tab=inquiries)", async () => {
    installMockFetch(true);
    const user = userEvent.setup();

    const { container } = render(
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

    expect(await screen.findByText(/Javier Comprador/i)).toBeInTheDocument();
    const smartCounterBtn = screen.getByRole("button", { name: /Proponer contraoferta/i });
    await user.click(smartCounterBtn);

    const replyInput = screen.getByLabelText(/Responder a Javier Comprador/i) as HTMLInputElement;
    await vi.waitFor(() => {
      expect(replyInput.value).toContain("66.500 €");
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("elevates HelpManualPage, PublicContentPage (in-page section index) & NotFoundPage with 0 axe violations", async () => {
    installMockFetch(false);

    const { container: helpContainer, unmount: unmountHelp } = render(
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
    expect(await screen.findByText(/Cómo funcionan tu presupuesto mensual/i)).toBeInTheDocument();
    expect((await axe.run(helpContainer)).violations).toHaveLength(0);
    unmountHelp();

    const { container: cmsContainer, unmount: unmountCms } = render(
      <MemoryRouter initialEntries={["/pagina/sobre-nosotros"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/pagina/:slug" element={<PublicContentPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    const tocNav = await screen.findByTestId("vm-cms-section-index");
    expect(within(tocNav).getByText(/Criterio de selección editorial/i)).toBeInTheDocument();
    expect((await axe.run(cmsContainer)).violations).toHaveLength(0);
    unmountCms();

    const { container: nfContainer } = render(
      <MemoryRouter initialEntries={["/enlace-antiguo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    expect(await screen.findByTestId("vm-404-quick-searches")).toBeInTheDocument();
    expect((await axe.run(nfContainer)).violations).toHaveLength(0);
  });
});
