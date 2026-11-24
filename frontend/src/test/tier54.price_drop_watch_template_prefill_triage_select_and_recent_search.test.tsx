import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import { CatalogPage } from "../pages/CatalogPage";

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
      radius_profile: "soft",
      button_style: "solid",
      shadow_style: "soft",
      container_width: "wide",
      card_density: "balanced",
      ui_labels: { cta_explore: "Explorar catálogo", cta_compare: "Comparador" },
    },
    homepage: {
      hero_title: "Vehículos seleccionados",
      hero_subtitle: "",
      hero_image_url: "",
      hero_primary_cta_label: "Explorar catálogo",
      hero_primary_cta_href: "/catalogo",
      hero_secondary_cta_label: "Solicitar publicación",
      hero_secondary_cta_href: "/mi-cuenta?tab=publish",
      show_quick_search: true,
      featured_section_title: "Destacados",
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
      header_links: [{ label: "Catálogo", href: "/catalogo" }],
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

describe("Tier 54 — 1-Click Price-Drop Watch, Seller Template Reuse, Ready-Only Moderation Selection & Recent Searches", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    apiClient.clearApiMemoryCache();
  });

  it("creates a 1-click price-drop alert on VehicleDetailPage and reuses own listing as template in AccountPortalPage", async () => {
    const user = userEvent.setup();
    let createdAlertPayload: Record<string, unknown> | null = null;

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (path === "/api/v1/config/public/") return BASE_CONFIG;
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ slug: "coches", name: "Coches" }],
          brands: [{ slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"] }],
          models: [],
          dynamicAttributes: [],
        };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-t54",
          user: {
            public_id: "usr-54",
            email: "lucia@ejemplo.es",
            full_name: "Lucía Usuaria",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            permissions: [],
          },
        };
      }
      if (path === "/api/v1/catalog/listings/porsche-911-t54/") {
        return {
          public_id: "veh-54",
          slug: "porsche-911-t54",
          title: "Porsche 911 Carrera 4S",
          category_slug: "coches",
          category_name: "Coches",
          brand_name: "Porsche",
          brand_slug: "porsche",
          model_name: "911 Carrera 4S",
          year: 2024,
          price_eur: 149900,
          monthly_from_eur: 1690,
          mileage_km: 8400,
          power_cv: 450,
          fuel_type: "gasolina",
          transmission: "automatico",
          province: "Madrid",
          city: "Madrid",
          description: "Unidad nacional con historial completo.",
          primary_image: "/media/vehicles/porsche-911-gt.jpg",
          images: [],
          price_history: [],
          commercial_tags: [],
          dynamic_attributes: { carroceria: "Coupé" },
          environmental_badge: { code: "C", label: "Distintivo C" },
          status: "published",
          status_label: "Publicado",
          allowed_actions: [],
          is_favorited: false,
          is_owner: false,
          seller: {
            display_name: "Carlos V.",
            seller_type: "private",
            city: "Madrid",
            member_since_year: 2025,
            published_listings_count: 1,
            sold_listings_count: 0,
            response_rate_pct: 100,
            response_badge_es: "Respuesta ágil verificada",
          },
        };
      }
      if (path === "/api/v1/alerts/saved-searches/" && opts?.method === "POST") {
        createdAlertPayload = opts.body as Record<string, unknown>;
        return { public_id: "al-54", ...(opts.body as object) };
      }
      if (path === "/api/v1/seller/listings/") {
        return {
          results: [
            {
              public_id: "own-54",
              slug: "porsche-cayman-own",
              title: "Porsche 718 Cayman GTS",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "718 Cayman GTS",
              year: 2023,
              price_eur: 91500,
              mileage_km: 14200,
              power_cv: 400,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Valencia",
              city: "Valencia",
              description: "Impecable.",
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [],
              status: "published",
              allowed_actions: ["pause", "mark_sold", "withdraw"],
            },
          ],
        };
      }
      return { results: [] };
    });

    const detailRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-t54"]}>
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

    const watchBtn = await screen.findByTestId("btn-watch-price-drop");
    await user.click(watchBtn);

    await waitFor(() => {
      expect(createdAlertPayload).not.toBeNull();
    });
    const payloadObj = createdAlertPayload as Record<string, unknown> | null;
    expect(payloadObj?.max_price).toBe(149899);
    expect(payloadObj?.brand_slug).toBe("porsche");
    expect(await screen.findByText(/Alerta de bajada activada/i)).toBeInTheDocument();
    expect((await axe.run(detailRender.container)).violations).toHaveLength(0);
    detailRender.unmount();

    // Plantilla en 1 clic desde Mis solicitudes
    const portalRender = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=requests"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AccountPortalPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const tplBtn = await screen.findByRole("button", { name: /Usar como plantilla/i });
    await user.click(tplBtn);

    const priceInput = (await screen.findByLabelText(/Precio \(€\)/i)) as HTMLInputElement;
    expect(priceInput.value).toBe("91500");
    portalRender.unmount();
  });

  it("selects only non-anomalous ready pending listings in AdminWorkspacePage and remembers recent catalog searches", async () => {
    const user = userEvent.setup();

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_CONFIG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-adm-54",
          user: {
            public_id: "adm-54",
            email: "admin@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["config.view_admin", "moderation.review_listings"],
          },
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          counts: { pending_moderation: 2, published: 0 },
          triage_summary: {
            visible_count: 2,
            ready_to_publish_count: 1,
            needs_attention_count: 0,
            price_anomaly_count: 1,
          },
          results: [
            {
              public_id: "clean-ready-1",
              slug: "bmw-m3-clean",
              title: "BMW M3 Competition",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "BMW",
              brand_slug: "bmw",
              model_name: "M3",
              year: 2024,
              price_eur: 98900,
              mileage_km: 6000,
              power_cv: 510,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              status: "pending_moderation",
              moderation_readiness_es: "Listo para publicar",
              price_triage: { tier: "fair_price", label_es: "Precio en mercado", reference_eur: 97000, deviation_pct: 2, is_anomalous: false, anomaly_warning_es: "" },
              allowed_actions: ["approve", "reject"],
            },
            {
              public_id: "anom-pending-2",
              slug: "bmw-m3-anom",
              title: "BMW M3 Sospechoso",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "BMW",
              brand_slug: "bmw",
              model_name: "M3",
              year: 2024,
              price_eur: 19000,
              mileage_km: 6000,
              power_cv: 510,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              status: "pending_moderation",
              moderation_readiness_es: "Listo para publicar",
              price_triage: { tier: "great_deal", label_es: "Anomalía", reference_eur: 97000, deviation_pct: -80, is_anomalous: true, anomaly_warning_es: "Anomalía severa" },
              allowed_actions: ["approve", "reject"],
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/catalog/listings/")) {
        return { count: 0, total_pages: 1, current_page: 1, page_size: 12, next: null, previous: null, results: [] };
      }
      return { results: [] };
    });

    const adminRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=moderation"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AdminWorkspacePage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const selectReadyBtn = await screen.findByRole("button", {
      name: /Seleccionar listos para aprobar/i,
    });
    await user.click(selectReadyBtn);

    // Selecciona exactamente 1 (excluyendo la unidad con anomalía de precio)
    expect(await screen.findByText(/1 anuncio seleccionado/i)).toBeInTheDocument();
    adminRender.unmount();

    // Búsquedas recientes en Catálogo
    window.sessionStorage.setItem("vm_recent_searches", JSON.stringify(["Taycan GTS"]));
    const catRender = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CatalogPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const recentChip = await screen.findByRole("button", { name: /Taycan GTS/i });
    await user.click(recentChip);
    const searchInput = (await screen.findByRole("searchbox", { name: /^Búsqueda$/i })) as HTMLInputElement;
    expect(searchInput.value).toBe("Taycan GTS");
    expect((await axe.run(catRender.container)).violations).toHaveLength(0);
    catRender.unmount();
  });
});
