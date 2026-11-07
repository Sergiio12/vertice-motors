import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AdminStatusRibbon } from "../components/AdminStatusRibbon";
import { Header } from "../components/Header";
import { HomePage } from "../pages/HomePage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const BASE_CONFIG = {
  version: 1,
  isPreview: false,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_monogram: "VM",
      brand_tagline: "",
      logo_primary_url: "",
      logo_alt_url: "",
      favicon_url: "/favicon.svg",
      theme_mode: "dark",
      allow_user_theme_toggle: true,
      bg_primary: "#050706",
      bg_surface: "#090D0A",
      bg_elevated: "#111915",
      brand_forest: "#103D2B",
      brand_accent: "#35C879",
      text_on_accent: "#050706",
      text_primary: "#EDF3EF",
      text_secondary: "#A3ADA6",
      border_subtle: "#19231D",
      status_success: "#35C879",
      status_warning: "#E5B24A",
      status_danger: "#E86A6A",
      font_display: "Sora",
      font_body: "Manrope",
      font_mono: "IBM Plex Mono",
      radius_profile: "pill",
      button_style: "pill",
      shadow_style: "soft",
      container_width: "wide",
      card_density: "balanced",
      ui_labels: { cta_explore: "Explorar catálogo", cta_compare: "Comparador" },
    },
    homepage: {
      hero_title: "Vehículos seleccionados",
      hero_subtitle: "Compra y venta transparente.",
      hero_image_url: "",
      hero_primary_cta_label: "Explorar catálogo",
      hero_primary_cta_href: "/catalogo",
      hero_secondary_cta_label: "Solicitar publicación",
      hero_secondary_cta_href: "/mi-cuenta?tab=publish",
      show_quick_search: true,
      featured_section_title: "Unidades destacadas",
      featured_section_subtitle: "",
      promo_banner_enabled: false,
      promo_banner_title: "",
      promo_banner_body: "",
      promo_banner_cta_label: "",
      promo_banner_cta_href: "/catalogo",
      sections_order: ["hero", "featured_vehicles"],
      sections_visibility: { hero: true, featured_vehicles: true, promo_banner: false },
    },
    content_pages: {
      announcement_enabled: false,
      announcement_text: "",
      header_links: [
        { label: "Catálogo", href: "/catalogo" },
        { label: "Coches", href: "/catalogo?category=coches" },
        { label: "Motos", href: "/catalogo?category=motos" },
      ],
      footer_links: [],
      corporate_info: {
        legal_entity_placeholder: "VÉRTICE Motors S.L.",
        contact_email: "contacto@verticemotors.es",
        contact_phone: "+34 910 000 000",
        headquarters_address: "Madrid",
        business_hours: "L-V 09:00-20:00",
      },
    },
    catalog_schema: {
      allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
      allowed_transmissions: [{ value: "automatico", label: "Automático" }],
      commercial_tags: [],
      sort_options: [{ value: "-published_at", label: "Más recientes" }],
      default_sort: "-published_at",
      default_page_size: 12,
      show_sold_in_catalog: false,
    },
    forms_workflows: {
      registration_require_phone: false,
      allow_seller_self_registration: true,
      listing_min_description_chars: 40,
      listing_max_images: 12,
      require_moderation_for_new_listings: true,
      enable_inquiry_form: true,
      enable_favorites: true,
      enable_vehicle_comparator: true,
      enable_appointments: true,
      enable_financing_simulator: true,
      enable_abuse_reports: true,
      financing_default_tin_pct: 5.9,
      financing_default_opening_fee_pct: 1.5,
      financing_min_down_payment_pct: 10,
      financing_allowed_Zero: false,
      financing_allowed_months: [36, 48, 60, 72, 84],
      financing_legal_disclaimer: "Orientativo.",
      auto_quarantine_reports_threshold: 3,
      contact_topics: ["Estado"],
    },
    operational_rules: {
      read_only_mode: false,
      maintenance_banner_enabled: false,
      maintenance_message: "",
      max_compare_items: 3,
      rate_limit_login_per_min: 10,
      rate_limit_inquiry_per_hour: 20,
    },
  },
};

const ADMIN_ME = {
  authenticated: true,
  mfaSatisfied: true,
  sudoActive: true,
  sudoRemainingSeconds: 600,
  csrfToken: "csrf-t52",
  user: {
    public_id: "adm-t52",
    email: "admin@verticemotors.es",
    full_name: "Elena Administradora",
    phone: "",
    city: "Madrid",
    seller_type: "professional",
    company_name: "VÉRTICE Motors",
    role_slug: "admin",
    role_name: "Administrador",
    account_status: "active",
    email_verified: true,
    mfa_enabled: true,
    requires_mfa: true,
    marketing_opt_in: false,
    permissions: [
      "config.view_admin",
      "moderation.review_listings",
      "users.manage_accounts",
      "catalog.manage_schema",
      "cms.manage_pages",
    ],
    created_at: "2026-01-01T00:00:00Z",
  },
};

describe("Tier 52 — Actionable-only AdminStatusRibbon + Real Valuation Review Workflow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("displays ONLY actionable review/unread counters with red/grey square badges and omits static vanity stats", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_CONFIG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") return ADMIN_ME;
      if (path === "/api/v1/admin/status-ribbon/") {
        return {
          functional: {
            platform_mode: "Operativa",
            read_only: false,
            maintenance_active: false,
            published_listings: 10,
            draft_listings: 0,
            pending_requests: 1,
            pending_valuations: 2,
            active_users: 7,
            sanctioned_users: 0,
            open_reports: 0,
            unread_inquiries: 3,
            pending_appointments: 0,
            unread_notifications: 0,
            unread_total: 3,
          },
        };
      }
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div className="vm-sticky-chrome">
                <AdminStatusRibbon />
                <Header />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon");
    const pendAds = await within(ribbon).findByTestId("admin-sq-pending-requests");
    await waitFor(() => expect(pendAds).toHaveTextContent("1"));
    expect(pendAds).toHaveAttribute("data-unread", "true");

    const pendVal = within(ribbon).getByTestId("admin-sq-pending-valuations");
    expect(pendVal).toHaveTextContent("2");
    expect(pendVal).toHaveAttribute("data-unread", "true");

    const openRep = within(ribbon).getByTestId("admin-sq-open-reports");
    expect(openRep).toHaveTextContent("0");
    expect(openRep).toHaveAttribute("data-unread", "false");

    const unreadInq = within(ribbon).getByTestId("admin-sq-unread-items");
    expect(unreadInq).toHaveTextContent("3");
    expect(unreadInq).toHaveAttribute("data-unread", "true");

    const pendApp = within(ribbon).getByTestId("admin-sq-pending-appointments");
    expect(pendApp).toHaveTextContent("0");
    expect(pendApp).toHaveAttribute("data-unread", "false");

    expect(ribbon.textContent).toContain("Anuncios por revisar");
    expect(ribbon.textContent).toContain("Tasaciones por revisar");
    expect(ribbon.textContent).not.toContain("10 publicados");
    expect(ribbon.textContent).not.toContain("7 activos");
    expect(ribbon.textContent).not.toContain("Estado: Operativa");

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("allows submitting a valuation review request from HomePage and reviewing it in /panel-admin?tab=valuations", async () => {
    const user = userEvent.setup();
    let submittedPayload: Record<string, unknown> | null = null;
    let reviewedPayload: Record<string, unknown> | null = null;

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (path === "/api/v1/config/public/") return BASE_CONFIG;
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ slug: "coches", name: "Coches" }],
          brands: [{ slug: "porsche", name: "Porsche", country_origin: "Alemania", categories: ["coches"] }],
          models: [],
          dynamicAttributes: [],
        };
      }
      if (path === "/api/v1/auth/me/") return ADMIN_ME;
      if (path === "/api/v1/catalog/home-curated/") {
        return { featured: [], recent_arrivals: [], price_drop_highlights: [], collections: [], brand_atelier: [] };
      }
      if (path === "/api/v1/catalog/pulse/") {
        return { total_published: 4, cars_published: 4, motorcycles_published: 0, eco_or_zero_pct: 50, min_price_eur: 35000 };
      }
      if (path.startsWith("/api/v1/catalog/listings/")) {
        return { count: 0, results: [] };
      }
      if (path === "/api/v1/catalog/valuation-estimate/") {
        return {
          min_recommended_eur: 142000,
          ideal_recommended_eur: 151000,
          max_recommended_eur: 159000,
          suggested_title: "Porsche 911 Carrera GTS (2024)",
          explanation_es: "Estimación calculada sobre unidades similares.",
        };
      }
      if (path === "/api/v1/catalog/valuation-requests/" && opts?.method === "POST") {
        submittedPayload = opts.body as Record<string, unknown>;
        return {
          public_id: "val-uuid-1",
          reference_code: "VM-TAS-A1B2C3",
          status: "pending",
          estimated_ideal_eur: 151000,
        };
      }
      if (path.startsWith("/api/v1/admin/valuations") && (!opts?.method || opts.method === "GET")) {
        return {
          summary: { pending_count: 1, reviewed_count: 0, total_count: 1 },
          results: [
            {
              public_id: "val-uuid-1",
              reference_code: "VM-TAS-A1B2C3",
              category_slug: "coches",
              brand_name: "Porsche",
              model_name: "911 GTS",
              year: 2024,
              mileage_km: 12000,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              estimated_min_eur: 142000,
              estimated_ideal_eur: 151000,
              estimated_max_eur: 159000,
              requester_name: "Alejandro Propietario",
              requester_email: "alejandro@ejemplo.es",
              requester_phone: "+34 622 333 444",
              notes: "Unidad nacional con Sport Chrono.",
              status: "pending",
              status_label_es: "Pendiente de revisión",
              admin_appraised_eur: null,
              admin_notes: "",
              created_at: "2026-11-03T10:00:00Z",
              reviewed_at: null,
            },
          ],
        };
      }
      if (path === "/api/v1/admin/valuations/val-uuid-1/review/" && opts?.method === "POST") {
        reviewedPayload = opts.body as Record<string, unknown>;
        return {
          public_id: "val-uuid-1",
          status: "reviewed",
          admin_appraised_eur: 153000,
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return { results: [], triage_summary: { total_in_view: 0, ready_to_approve: 0, missing_photos_or_text: 0, price_anomalies: 0 } };
      }
      if (path.startsWith("/api/v1/admin/reports/")) {
        return { results: [], summary: { open_total: 0, high_severity_open: 0, quarantined_listings: 0, auto_quarantine_threshold: 3 } };
      }
      return { results: [] };
    });

    // Parte A: envío desde el tasador de portada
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

    const calcBtn = await screen.findByRole("button", { name: /Calcular tasación orientativa/i });
    await user.click(calcBtn);

    const openReqBtn = await screen.findByRole("button", { name: /Solicitar revisión de tasación/i });
    await user.click(openReqBtn);

    await user.type(screen.getByLabelText(/Tu nombre/i), "Alejandro Propietario");
    await user.type(screen.getByLabelText(/Correo de contacto/i), "alejandro@ejemplo.es");
    await user.click(screen.getByRole("button", { name: /Enviar tasación a revisión/i }));

    await waitFor(() => {
      expect(submittedPayload).not.toBeNull();
    });
    expect(await screen.findByText(/VM-TAS-A1B2C3/i)).toBeInTheDocument();
    homeRender.unmount();

    // Parte B: revisión por el administrador en /panel-admin?tab=valuations
    const adminRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=valuations"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AdminWorkspacePage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText("Alejandro Propietario")).toBeInTheDocument();
    const confirmValBtn = await screen.findByRole("button", { name: /Confirmar tasación/i });
    await user.click(confirmValBtn);

    await waitFor(() => {
      expect(reviewedPayload).not.toBeNull();
    });
    expect((await axe.run(adminRender.container)).violations).toHaveLength(0);
    adminRender.unmount();
  });
});
