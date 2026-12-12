import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { App } from "../App";

const BASE_PUBLIC_CONFIG = {
  version: 7,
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
        Andalucía: 4,
      },
    },
    operational_public: {
      max_vehicle_comparison: 3,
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

describe("Tier 26 — Galería de fotos en edición, Resumen de anunciante, Provincia/Cuota + Asistente en Catálogo, Coste anual + ZBE y Parte de pago", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("filtra por Provincia y Cuota máx. (€/mes) y ofrece el Asistente de recomendación 100 % Backend en Catálogo", async () => {
    const catalogUrls: string[] = [];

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
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/advisor/") && method === "POST") {
        return new Response(
          JSON.stringify({
            advisor_summary_es: "Hemos seleccionado 1 unidad ajustada a tu presupuesto y acceso ZBE.",
            results: [
              {
                public_id: "veh-adv-1",
                slug: "porsche-taycan-advisor",
                title: "Porsche Taycan 4S",
                category_slug: "coches",
                category_name: "Coches",
                brand_slug: "porsche",
                brand_name: "Porsche",
                model_name: "Taycan 4S",
                year: 2024,
                price_eur: 68900,
                monthly_from_eur: 738,
                mileage_km: 9500,
                power_cv: 544,
                fuel_type: "electrico",
                transmission: "automatico",
                province: "Madrid",
                city: "Madrid",
                primary_image: "/media/vehicles/taycan.jpg",
                commercial_tags: [],
                dynamic_attributes: {},
                status: "published",
                match_score_pct: 96,
                match_reasons_es: ["Etiqueta CERO con acceso libre ZBE"],
              },
            ],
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

    const provInput = await screen.findByLabelText(/Provincia/i);
    fireEvent.change(provInput, { target: { value: "Madrid" } });

    const monthlyInput = screen.getByLabelText(/Cuota máx\. \(€\/mes\)/i);
    fireEvent.change(monthlyInput, { target: { value: "650" } });

    await waitFor(
      () => {
        expect(
          catalogUrls.some((u) => u.includes("province=Madrid") && u.includes("max_monthly_eur=650"))
        ).toBe(true);
      },
      { timeout: 3000 }
    );
    expect(screen.getByRole("button", { name: /Quitar filtro Provincia: Madrid/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Asistente de recomendación/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Ver recomendaciones/i }));

    expect(
      await screen.findByText(/Hemos seleccionado 1 unidad ajustada a tu presupuesto y acceso ZBE\./i)
    ).toBeInTheDocument();
    expect(screen.getByText(/96 % de encaje/i)).toBeInTheDocument();

    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("despliega Coste anual de uso, Movilidad ZBE y Parte de pago (trade-in) dentro de las calculadoras existentes de la ficha", async () => {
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
        return new Response(JSON.stringify({ authenticated: false, user: null }), { status: 200 });
      }
      if (url.includes("/ownership-cost/") && method === "POST") {
        return new Response(
          JSON.stringify({
            annual_km: 15000,
            total_annual_eur: 1480,
            total_monthly_eur: 123,
            breakdown: [
              { concept: "Recarga eléctrica", annual_eur: 620, detail: "Calculado para 15.000 km al año." },
              { concept: "Impuesto municipal (IVTM)", annual_eur: 45, detail: "Bonificado etiqueta CERO." },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/zbe-mobility-check/") && method === "POST") {
        return new Response(
          JSON.stringify({
            city: "Madrid",
            badge_code: "CERO",
            badge_label_es: "0 Emisiones",
            access_status: "unlimited",
            verdict_title_es: "Acceso y estacionamiento libres en toda la ZBE de Madrid",
            explanation_es: "Circulación sin restricciones y 100 % de descuento en zona SER.",
            ser_parking_discount_pct: 100,
            ivtm_tax_discount_pct: 75,
            estimated_annual_urban_saving_eur: 651,
          }),
          { status: 200 }
        );
      }
      if (url.includes("/trade-in-quote/") && method === "POST") {
        return new Response(
          JSON.stringify({
            target_vehicle_title: "Porsche Taycan 4S",
            target_total_acquisition_eur: 75000,
            trade_in: {
              suggested_description: "Golf 2020",
              min_allowance_eur: 16500,
              recommended_allowance_eur: 18000,
              max_allowance_eur: 19200,
            },
            net_difference_eur: 57000,
            financing_on_balance: {
              months: 60,
              monthly_installment_eur: 610,
              opening_fee_eur: 570,
              tin_pct: 5.95,
              tae_pct: 6.45,
            },
            summary_es:
              "Entregando tu Golf 2020 (valorado en 18.000 €), el importe pendiente llave en mano se reduce a 57.000 € (610 €/mes en 60 cuotas).",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/quote/") && method === "POST") {
        return new Response(
          JSON.stringify({
            transfer: {
              price_eur: 74900,
              itp_rate_pct: 0,
              itp_tax_eur: 0,
              dgt_fee_eur: 55.7,
              total_acquisition_eur: 74955.7,
            },
            financing: {
              down_payment_pct: 20,
              down_payment_eur: 14980,
              principal_eur: 59920,
              months: 60,
              tin_pct: 5.95,
              tae_pct: 6.45,
              opening_fee_pct: 1,
              opening_fee_eur: 599,
              total_interest_eur: 9520,
              total_owed_eur: 69440,
              monthly_installment_eur: 801,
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
            seller_type: "professional",
            description: "Unidad nacional.",
            primary_image: "/media/vehicles/taycan.jpg",
            images: [],
            dynamic_attributes: {},
            status: "published",
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    const { container } = renderWithApp("/vehiculo/porsche-taycan-4s");

    // 1. Calculadora de transferencia -> Coste anual + ZBE
    fireEvent.click(await screen.findByRole("button", { name: /Calcular gastos de transferencia/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Ver coste anual de mantenimiento y uso/i }));
    expect(await screen.findByText(/Recarga eléctrica/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Comprobar acceso ZBE y aparcamiento urbano/i }));
    expect(
      await screen.findByText(/Acceso y estacionamiento libres en toda la ZBE de Madrid/i)
    ).toBeInTheDocument();

    // 2. Simulador de financiación -> Entregar vehículo actual como parte de pago
    fireEvent.click(screen.getByRole("button", { name: /Calcular cuota orientativa/i }));
    fireEvent.click(
      await screen.findByRole("button", { name: /Entregar mi vehículo actual como parte de pago/i })
    );
    fireEvent.click(await screen.findByRole("button", { name: /Calcular descuento por entrega/i }));
    expect(
      await screen.findByText(/Entregando tu Golf 2020 \(valorado en 18\.000 €\)/i)
    ).toBeInTheDocument();

    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("muestra el resumen comercial del anunciante y permite gestionar y eliminar fotografías del anuncio en Mi cuenta", async () => {
    let deletedImageCalled = false;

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
            csrfToken: "csrf-t26",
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
      if (url.includes("/api/v1/seller/dashboard-summary/")) {
        return new Response(
          JSON.stringify({
            published_count: 1,
            pending_moderation_count: 0,
            draft_count: 2,
            sold_count: 1,
            total_portfolio_eur: 92000,
            favorites_received_count: 7,
            unanswered_inquiries_count: 1,
            pending_appointments_count: 0,
            action_tips_es: ["Tienes 1 consulta de interesados sin responder."],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/seller/listings/lst-1/images/101/") && method === "DELETE") {
        deletedImageCalled = true;
        return new Response(null, { status: 204 });
      }
      if (url.includes("/api/v1/seller/listings/lst-1/") && method === "GET") {
        return new Response(
          JSON.stringify({
            public_id: "lst-1",
            slug: "porsche-911-carrera",
            title: "Porsche 911 Carrera",
            price_eur: 92000,
            mileage_km: 18000,
            description: "Estado impecable.",
            status: "published",
            images: [
              { id: 101, image_url: "/media/vehicles/p1.jpg", alt_text: "Frontal Porsche" },
              { id: 102, image_url: "/media/vehicles/p2.jpg", alt_text: "Interior Porsche" },
            ],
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

    const { container } = renderWithApp("/mi-cuenta");

    expect(
      await screen.findByText(/Tienes 1 consulta de interesados sin responder\./i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/borrador/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Editar$/i }));
    const deletePhotoBtn = await screen.findByRole("button", {
      name: /Eliminar fotografía Frontal Porsche/i,
    });
    fireEvent.click(deletePhotoBtn);

    await waitFor(() => {
      expect(deletedImageCalled).toBe(true);
    });

    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });
});
