import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { App } from "../App";

const BASE_PUBLIC_CONFIG = {
  version: 6,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_tagline: "Selección transparente de coches y motocicletas",
      brand_monogram: "VM",
      logo_primary_url: "",
      favicon_url: "",
      theme_mode: "dark",
      allow_user_theme_toggle: false,
      bg_primary: "#050706",
      bg_surface: "#0B100D",
      bg_elevated: "#111915",
      text_primary: "#EDF3EF",
      text_secondary: "#A3ADA6",
      accent_primary: "#35C879",
      accent_hover: "#4AD98C",
      border_subtle: "#19231D",
      status_success: "#35C879",
      status_warning: "#E5B24A",
      status_danger: "#E86A6A",
      font_heading: "Outfit",
      font_body: "DM Sans",
      font_mono: "IBM Plex Mono",
      heading_scale: 1,
      border_radius_preset: "rounded",
      button_style_preset: "solid",
      card_density: "comfortable",
    },
    content_pages: {
      home_hero: {
        headline: "Coches y motocicletas con historial transparente",
        subheadline: "Unidades contrastadas en España.",
        primary_cta_label: "Ver catálogo",
        secondary_cta_label: "Solicitar publicación",
        hero_image_url: "",
        show_live_stock_counter: true,
        featured_section_title: "Vehículos publicados destacados",
        featured_section_subtitle: "Selección verificada",
      },
      announcement_enabled: false,
      announcement_text: "",
      header_links: [
        { label: "Catálogo", href: "/catalogo" },
        { label: "Coches", href: "/catalogo?category=coches" },
        { label: "Motos", href: "/catalogo?category=motos" },
      ],
      footer_columns: [],
      corporate_info: {
        legal_entity_name: "Operador Comercial VÉRTICE Motors",
        contact_email: "clientes@verticemotors.es",
        contact_phone: "+34 910 608 420",
        headquarters_address: "Madrid",
        business_hours: "L-V 09:30-20:00",
        copyright_notice: "© 2026 VÉRTICE Motors",
      },
      ui_labels: {},
    },
    modules_features: {
      catalog_public: true,
      advanced_search: true,
      favorites: true,
      vehicle_comparison: true,
      user_registration: true,
      user_listing_publication: true,
      prior_moderation: true,
      seller_contact: true,
      featured_vehicles: true,
      notifications_center: true,
      saved_search_alerts: true,
      transfer_cost_calculator: true,
      financing_simulator: true,
      appointment_booking: true,
      abuse_reporting: true,
      promotional_banners: false,
    },
    forms_workflows: {
      contact_require_phone: false,
      registration_require_phone: false,
      listing_require_vin: false,
      listing_require_city: true,
    },
    regional: {
      currency_code: "EUR",
      currency_symbol: "€",
      locale: "es-ES",
      measurement_unit: "km",
      dgt_transfer_fee_eur: 55.7,
      transfer_tax_rates_by_region: {
        Madrid: 4,
        Extremadura: 6,
      },
    },
    operational_public: {
      max_Vehicle_comparison: 3,
      catalog_page_size: 12,
      maintenance_banner_active: false,
      maintenance_message: "",
    },
  },
};

const BASE_METADATA = {
  categories: [
    { id: 1, slug: "coches", name: "Coches", description: "Turismos y SUV" },
    { id: 2, slug: "motos", name: "Motos", description: "Motocicletas" },
  ],
  brands: [
    { id: 10, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"] },
    { id: 20, slug: "ducati", name: "Ducati", country_origin: "Italia", category_slugs: ["motos"] },
  ],
  dynamicAttributes: [],
};

function renderWithApp(initialEntry: string) {
  window.history.pushState({}, "", initialEntry);
  return render(<App />);
}

describe("Tier 25 — Filtro DGT + Búsqueda Inteligente, Guía de Revisión y Resumen en Ficha, Calidad/Tasación Vendedor y Verificación de Auditoría", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("filtra por etiqueta DGT y traduce búsqueda en lenguaje natural en Catálogo sin violaciones WCAG", async () => {
    let smartSearchCalledWith = "";
    const catalogUrls: string[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : {};

      if (url.includes("/api/v1/platform-config/public/")) {
        return new Response(JSON.stringify(BASE_PUBLIC_CONFIG), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify(BASE_METADATA), { status: 200 });
      }
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/smart-search/") && method === "POST") {
        smartSearchCalledWith = String(rawBody.query_es ?? "");
        return new Response(
          JSON.stringify({
            query_es: rawBody.query_es,
            catalog_params: {
              category: "coches",
              fuel_type: "hibrido",
              environmental_badge: "ECO",
              max_price: "45000",
            },
            interpretation_es: "Coches híbridos con etiqueta ECO hasta 45.000 €.",
            results: [],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        catalogUrls.push(url);
        return new Response(JSON.stringify({ count: 0, results: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const { container } = renderWithApp("/catalogo");

    const dgtSelect = await screen.findByLabelText(/Etiqueta DGT/i);
    fireEvent.change(dgtSelect, { target: { value: "CERO" } });

    await waitFor(() => {
      expect(catalogUrls.some((u) => u.includes("environmental_badge=CERO"))).toBe(true);
    });
    expect(screen.getByRole("button", { name: /Quitar filtro DGT: CERO/i })).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Búsqueda/i);
    fireEvent.change(searchInput, { target: { value: "híbrido etiqueta eco hasta 45000" } });
    fireEvent.click(screen.getByRole("button", { name: /Interpretar con lenguaje natural/i }));

    await waitFor(() => {
      expect(smartSearchCalledWith).toBe("híbrido etiqueta eco hasta 45000");
    });
    expect(await screen.findByText(/Coches híbridos con etiqueta ECO hasta 45\.000 €/i)).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("despliega bajo demanda la Guía de revisión (rellenando pregunta en 1 clic) y el Resumen para guardar en la ficha del vehículo", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/api/v1/platform-config/public/")) {
        return new Response(JSON.stringify(BASE_PUBLIC_CONFIG), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify(BASE_METADATA), { status: 200 });
      }
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url.includes("/inspection-guide/")) {
        return new Response(
          JSON.stringify({
            vehicle_slug: "porsche-taycan-4s",
            vehicle_title: "Porsche Taycan 4S",
            powertrain_summary_es: "Vehículo 100 % eléctrico: verificar certificado SoH de batería.",
            inspection_points: [
              {
                area: "Salud de batería",
                what_to_look_for_es: "Solicitar lectura oficial SoH superior al 90 %.",
                why_it_matters_es: "Garantiza autonomía real.",
              },
            ],
            suggested_questions_es: [
              "¿Dispone de certificado reciente del estado de salud de la batería (SoH)?",
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/summary-sheet/")) {
        return new Response(
          JSON.stringify({
            filename: "resumen-porsche-taycan-4s.txt",
            vehicle_title: "Porsche Taycan 4S",
            plain_text_summary_es: "RESUMEN CLARO — Porsche Taycan 4S · 74.900 € · Etiqueta CERO.",
            highlights: {
              price_eur: 74900,
              total_key_in_hand_eur: 77952,
              monthly_from_eur: 801,
              annual_tco_eur: 1420,
              dgt_label: "0 Emisiones",
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/similar/")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/")) {
        return new Response(
          JSON.stringify({
            public_id: "veh-taycan",
            slug: "porsche-taycan-4s",
            title: "Porsche Taycan 4S",
            category_slug: "coches",
            category_name: "Coches",
            brand_slug: "porsche",
            brand_name: "Porsche",
            model_name: "Taycan 4S",
            year: 2024,
            mileage_km: 12000,
            fuel_type: "electrico",
            transmission: "automatico",
            power_cv: 544,
            price_eur: 74900,
            province: "Madrid",
            city: "Madrid",
            color: "Negro",
            description: "Unidad nacional con mantenimiento oficial.",
            primary_image: "/media/vehicles/taycan.jpg",
            images: [],
            dynamic_attributes: {},
            status: "published",
            is_favorited: false,
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const { container } = renderWithApp("/vehiculo/porsche-taycan-4s");

    const guideBtn = await screen.findByRole("button", { name: /Guía de revisión/i });
    fireEvent.click(guideBtn);

    expect(
      await screen.findByText(/Vehículo 100 % eléctrico: verificar certificado SoH de batería\./i)
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /¿Dispone de certificado reciente del estado de salud de la batería \(SoH\)\?/i,
      })
    );

    const msgTextarea = screen.getByLabelText(/Mensaje/i) as HTMLTextAreaElement;
    expect(msgTextarea.value).toBe(
      "¿Dispone de certificado reciente del estado de salud de la batería (SoH)?"
    );

    fireEvent.click(screen.getByRole("button", { name: /Resumen para guardar/i }));
    expect(
      await screen.findByText(/RESUMEN CLARO — Porsche Taycan 4S · 74\.900 €/i)
    ).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("ofrece diagnóstico de calidad, simulador de impacto de precio y horquilla orientativa de tasación en Mi cuenta", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.includes("/api/v1/platform-config/public/")) {
        return new Response(JSON.stringify(BASE_PUBLIC_CONFIG), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify(BASE_METADATA), { status: 200 });
      }
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            mfaVerified: false,
            csrfToken: "csrf-seller",
            user: {
              public_id: "usr-seller",
              email: "vendedor@verticemotors.es",
              full_name: "Marta Soler",
              role_slug: "user",
              account_status: "active",
              mfa_enabled: false,
              permissions: [],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/quality-score/")) {
        return new Response(
          JSON.stringify({
            listing_public_id: "lst-1",
            listing_title: "Porsche 911 Carrera",
            score_pct: 85,
            grade_label_es: "Presentación sobresaliente",
            completed_strengths_es: ["Fotografía principal nítida"],
            next_improvements_es: ["Añadir detalle de última revisión oficial"],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/price-impact/") && method === "POST") {
        return new Response(
          JSON.stringify({
            listing_public_id: "lst-1",
            current_price_eur: 92000,
            simulated_price_eur: 88500,
            buyer_monthly_from_eur: 947,
            plain_explanation_es: "Con 88.500 € el anuncio pasa a Buen precio y destaca por rebaja.",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/catalog/valuation-estimate/") && method === "POST") {
        return new Response(
          JSON.stringify({
            min_recommended_eur: 86000,
            ideal_recommended_eur: 89900,
            max_recommended_eur: 94000,
            suggested_title: "Porsche 911 Carrera Automático 2023",
            explanation_es: "Rango orientativo calculado por nuestro servidor según unidades comparables.",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/seller/listings/")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                public_id: "lst-1",
                slug: "porsche-911-carrera",
                title: "Porsche 911 Carrera",
                category_slug: "coches",
                category_name: "Coches",
                brand_slug: "porsche",
                brand_name: "Porsche",
                model_name: "911 Carrera",
                year: 2023,
                mileage_km: 18000,
                fuel_type: "gasolina",
                transmission: "automatico",
                power_cv: 385,
                price_eur: 92000,
                province: "Madrid",
                city: "Madrid",
                description: "Estado impecable.",
                status: "published",
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    renderWithApp("/mi-cuenta");

    const qualityBtn = await screen.findByRole("button", { name: /Analizar calidad/i });
    fireEvent.click(qualityBtn);
    expect(await screen.findByText(/85\/100 · Presentación sobresaliente/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Editar$/i }));
    const priceInput = screen.getByLabelText(/Precio \(€\)/i);
    fireEvent.change(priceInput, { target: { value: "88500" } });
    fireEvent.click(screen.getByRole("button", { name: /Simular impacto del precio/i }));
    expect(
      await screen.findByText(/Con 88\.500 € el anuncio pasa a Buen precio/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Solicitar publicación/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Calcular horquilla orientativa/i }));
    expect(
      await screen.findByText(/Rango orientativo calculado por nuestro servidor/i)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Aplicar precio recomendado/i }));
    expect((screen.getByLabelText(/^Precio \(€\)$/i) as HTMLInputElement).value).toBe("89900");
  });

  it("permite al administrador verificar la integridad criptográfica SHA-256 de auditoría desde Resumen comercial", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/api/v1/platform-config/public/")) {
        return new Response(JSON.stringify(BASE_PUBLIC_CONFIG), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify(BASE_METADATA), { status: 200 });
      }
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            mfaVerified: true,
            csrfToken: "csrf-adm-audit",
            user: {
              public_id: "usr-adm",
              email: "admin@verticemotors.es",
              full_name: "Carlos Mendoza",
              role_slug: "admin",
              account_status: "active",
              mfa_enabled: true,
              permissions: ["config.view_admin", "security.manage_critical"],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/admin/analytics/overview/")) {
        return new Response(
          JSON.stringify({
            inventory: {
              total: 10,
              published: 8,
              pendingModeration: 1,
              sold: 1,
              avgPublishedPriceEur: 45000,
              publishedPortfolioValueEur: 360000,
              byCategory: [{ name: "Coches", published_count: 6, share_pct: 75, bar_width_pct: 75 }],
            },
            inquiries: {
              total: 5,
              new: 1,
              answered: 4,
              responseRatePct: 80,
              activeSavedSearchAlerts: 2,
            },
            appointments: { total: 3, pending: 1, confirmed: 2 },
            community: {
              activeBuyers: 4,
              activeSellers: 2,
              openAbuseReports: 0,
              resolvedAbuseReports: 1,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/admin/audit-logs/verify-integrity/")) {
        return new Response(
          JSON.stringify({
            valid: true,
            checked_count: 42,
            head_hash: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    renderWithApp("/panel-admin?tab=analytics");

    const verifyBtn = await screen.findByRole("button", {
      name: /Comprobar integridad de auditoría/i,
    });
    fireEvent.click(verifyBtn);

    expect(
      await screen.findByText(/Cadena íntegra verificada \(42 registros comprobados\)/i)
    ).toBeInTheDocument();
  });
});
