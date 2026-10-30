import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { App } from "../App";
import { PlatformProvider } from "../context/PlatformContext";
import { TransferCostCalculator } from "../components/TransferCostCalculator";

const BASE_PUBLIC_CONFIG = {
  version: 5,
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
  dynamicAttributes: [
    {
      id: 101,
      category_slug: "coches",
      category_name: "Coches",
      key: "traccion",
      label: "Tipo de tracción",
      field_type: "select",
      field_type_label: "Lista de opciones",
      unit: "",
      is_required: false,
      is_filterable: true,
      options: ["Trasera", "Total"],
    },
  ],
};

function renderWithApp(initialEntry: string) {
  window.history.pushState({}, "", initialEntry);
  return render(<App />);
}

describe("Tier 24 — Alertas de búsqueda, notificaciones, restablecimiento de contraseña, códigos MFA y gestión de esquema", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("sincroniza sellerType='professional' en TransferCostCalculator y permite guardar una alerta de búsqueda desde Catálogo sin violaciones WCAG", async () => {
    const quoteBodies: Array<Record<string, unknown>> = [];
    const createdAlerts: Array<Record<string, unknown>> = [];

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
        return new Response(
          JSON.stringify({
            authenticated: true,
            mfaVerified: false,
            csrfToken: "csrf-t24",
            user: {
              public_id: "usr-t24",
              email: "cliente@verticemotors.es",
              full_name: "Lucía Romero",
              role_slug: "user",
              account_status: "active",
              mfa_enabled: false,
              permissions: [],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/quote/") && method === "POST") {
        quoteBodies.push(rawBody);
        return new Response(
          JSON.stringify({
            regions_available: ["Madrid", "Extremadura"],
            transfer: {
              price_eur: 42000,
              sale_mode: rawBody.sale_mode ?? "private",
              itp_rate_pct: rawBody.sale_mode === "professional" ? 0 : 4,
              itp_tax_eur: rawBody.sale_mode === "professional" ? 0 : 1680,
              dgt_fee_eur: 55.7,
              total_acquisition_eur: rawBody.sale_mode === "professional" ? 42055.7 : 43735.7,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/alerts/saved-searches/") && method === "POST") {
        createdAlerts.push(rawBody);
        return new Response(
          JSON.stringify({
            public_id: "alrt-1",
            name: rawBody.name,
            criteria_summary_es: "Motos · Hasta 25.000 €",
            live_matches_count: 2,
            catalog_url: "/catalogo?category=motos&max_price=25000",
            is_active: true,
          }),
          { status: 201 }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(JSON.stringify({ count: 1, results: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const calcView = render(
      <MemoryRouter>
        <PlatformProvider>
          <TransferCostCalculator
            slug="porsche-911-carrera"
            priceEur={42000}
            sellerType="professional"
            defaultRegion="Madrid"
          />
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(quoteBodies.length).toBeGreaterThan(0);
      expect(quoteBodies[0]?.sale_mode).toBe("professional");
    });
    calcView.unmount();

    const { container } = renderWithApp("/catalogo?category=motos&max_price=25000");

    const openAlertBtn = await screen.findByRole("button", { name: /Guardar alerta de búsqueda/i });
    fireEvent.click(openAlertBtn);

    const nameInput = await screen.findByLabelText(/Nombre de la alerta/i);
    fireEvent.change(nameInput, { target: { value: "Mis motos hasta 25k" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirmar alerta/i }));

    await waitFor(() => {
      expect(createdAlerts).toHaveLength(1);
      expect(createdAlerts[0]).toMatchObject({
        name: "Mis motos hasta 25k",
        category_slug: "motos",
        max_price: 25000,
      });
    });

    const axeRes = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("gestiona alertas guardadas, notificaciones con contador y códigos MFA de respaldo en Mi cuenta sin violaciones WCAG", async () => {
    let regenerated = false;
    let markedAllRead = false;
    let deletedAlertId = "";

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
            mfaVerified: true,
            csrfToken: "csrf-mfa",
            user: {
              public_id: "usr-mfa",
              email: "admin@verticemotors.es",
              full_name: "Carlos Mendoza",
              role_slug: "admin",
              account_status: "active",
              mfa_enabled: true,
              permissions: ["moderation.review_listings"],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/notifications/read-all/") && method === "POST") {
        markedAllRead = true;
        return new Response(JSON.stringify({ updated: 2 }), { status: 200 });
      }
      if (url.includes("/api/v1/notifications/")) {
        return new Response(
          JSON.stringify({
            unread_count: markedAllRead ? 0 : 2,
            results: [
              {
                public_id: "not-1",
                category: "price_drop",
                title: "Bajada de precio en un vehículo guardado",
                body: "El Porsche 911 Carrera ha reducido su precio en 3.000 €.",
                action_url: "/vehiculo/porsche-911-carrera",
                is_read: markedAllRead,
                created_at: "2026-10-30T09:00:00Z",
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/alerts/saved-searches/alrt-99/") && method === "DELETE") {
        deletedAlertId = "alrt-99";
        return new Response(null, { status: 204 });
      }
      if (url.includes("/api/v1/alerts/saved-searches/")) {
        return new Response(
          JSON.stringify({
            results: deletedAlertId
              ? []
              : [
                  {
                    public_id: "alrt-99",
                    name: "Deportivos gasolina",
                    criteria_summary_es: "Coches · Porsche · Hasta 95.000 €",
                    live_matches_count: 3,
                    catalog_url: "/catalogo?category=coches&brand=porsche",
                    is_active: true,
                  },
                ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/auth/mfa/backup-codes/regenerate/") && method === "POST") {
        regenerated = true;
        return new Response(
          JSON.stringify({
            backup_codes: ["ABCD-1111", "EFGH-2222"],
            remaining_count: 8,
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/auth/mfa/backup-codes/")) {
        return new Response(JSON.stringify({ remaining_count: 5 }), { status: 200 });
      }
      if (url.includes("/api/v1/auth/sessions/")) {
        return new Response(JSON.stringify({ sessions: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const { container } = renderWithApp("/mi-cuenta?tab=favorites");

    expect(await screen.findByText("Deportivos gasolina")).toBeInTheDocument();
    expect(screen.getByText(/Coches · Porsche · Hasta 95\.000 €/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Eliminar alerta Deportivos gasolina/i }));
    await waitFor(() => {
      expect(deletedAlertId).toBe("alrt-99");
    });

    // Consultas y citas muestra contador de avisos y permite marcar todos como leídos
    const inquiriesTab = screen.getByRole("tab", { name: /Consultas y citas/i });
    expect(inquiriesTab.textContent).toMatch(/2/);
    fireEvent.click(inquiriesTab);

    expect(await screen.findByText(/Bajada de precio en un vehículo guardado/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Marcar todos como leídos/i }));
    await waitFor(() => {
      expect(markedAllRead).toBe(true);
    });

    // Perfil y seguridad muestra códigos MFA de respaldo restantes y regenera lote
    fireEvent.click(screen.getByRole("tab", { name: /Perfil y seguridad/i }));
    expect(await screen.findByText(/5 disponibles/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Regenerar códigos de respaldo/i }));
    expect(await screen.findByText("ABCD-1111")).toBeInTheDocument();
    expect(regenerated).toBe(true);

    const axeRes = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("completa restablecimiento de contraseña con ?reset_token= en /acceso y muestra FAQs en vivo del servidor en /ayuda", async () => {
    const resetCalls: Array<Record<string, unknown>> = [];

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
      if (url.includes("/api/v1/auth/password-reset/confirm/") && method === "POST") {
        resetCalls.push(rawBody);
        return new Response(JSON.stringify({ message: "Contraseña actualizada correctamente." }), {
          status: 200,
        });
      }
      if (url.includes("/api/v1/cms/faqs/")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 7,
                question: "¿Cómo funciona la señal de reserva entre particulares?",
                answer: "Se formaliza directamente tras verificar la documentación del vehículo.",
                is_visible: true,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const authView = renderWithApp("/acceso?reset_token=tok-seguro-2026");

    const newPassInput = await screen.findByLabelText(/Nueva contraseña/i);
    fireEvent.change(newPassInput, { target: { value: "NuevaClaveSegura2026!" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar nueva contraseña/i }));

    await waitFor(() => {
      expect(resetCalls).toHaveLength(1);
      expect(resetCalls[0]).toEqual({
        token: "tok-seguro-2026",
        new_password: "NuevaClaveSegura2026!",
      });
    });
    authView.unmount();

    const { container } = renderWithApp("/ayuda");
    expect(
      await screen.findByText("¿Cómo funciona la señal de reserva entre particulares?")
    ).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("permite gestionar y retirar marcas y atributos dinámicos con confirmación en dos pasos en Administración", async () => {
    let deletedAttrId = 0;
    let deletedBrandId = 0;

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
            mfaVerified: true,
            csrfToken: "csrf-admin",
            user: {
              public_id: "usr-admin",
              email: "admin@verticemotors.es",
              full_name: "Carlos Mendoza",
              role_slug: "admin",
              account_status: "active",
              mfa_enabled: true,
              permissions: ["catalog.manage_schema", "moderation.review_listings"],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/admin/catalog/attributes/101/") && method === "DELETE") {
        deletedAttrId = 101;
        return new Response(null, { status: 204 });
      }
      if (url.includes("/api/v1/admin/catalog/brands/20/") && method === "DELETE") {
        deletedBrandId = 20;
        return new Response(null, { status: 204 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    renderWithApp("/panel-admin?tab=schema");

    expect(await screen.findByText("Tipo de tracción")).toBeInTheDocument();
    expect(screen.getByText("Ducati")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Retirar característica Tipo de tracción/i }));
    expect(deletedAttrId).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar retirada de Tipo de tracción/i }));
    await waitFor(() => {
      expect(deletedAttrId).toBe(101);
    });

    fireEvent.click(screen.getByRole("button", { name: /Retirar marca Ducati/i }));
    expect(deletedBrandId).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar retirada de Ducati/i }));
    await waitFor(() => {
      expect(deletedBrandId).toBe(20);
    });
  });
});
