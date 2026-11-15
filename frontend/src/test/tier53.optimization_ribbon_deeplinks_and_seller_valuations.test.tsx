import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AdminStatusRibbon } from "../components/AdminStatusRibbon";
import { AdminAnalyticsTab } from "../pages/admin/AdminAnalyticsTab";
import { AccountPortalPage } from "../pages/AccountPortalPage";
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

const LocationProbe = () => {
  const loc = useLocation();
  return <div data-testid="loc-probe">{`${loc.pathname}${loc.search}`}</div>;
};

describe("Tier 53 — Full-Stack Optimization: Interactive Ribbon Deep-Links, Auto-Open Inbox, Seller Valuations & '/' Shortcut", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("turns AdminStatusRibbon queues into 1-click deep-links and auto-opens communications inbox on ?inbox=inquiries", async () => {
    const user = userEvent.setup();
    let commFetched = false;

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_CONFIG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-t53",
          user: {
            public_id: "adm-t53",
            email: "admin@verticemotors.es",
            full_name: "Elena Administradora",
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
      if (path === "/api/v1/admin/status-ribbon/") {
        return {
          functional: {
            platform_mode: "Operativa",
            read_only: false,
            maintenance_active: false,
            published_listings: 6,
            draft_listings: 0,
            pending_requests: 2,
            pending_valuations: 1,
            active_users: 4,
            sanctioned_users: 0,
            open_reports: 0,
            unread_inquiries: 3,
            pending_appointments: 1,
          },
        };
      }
      if (path.startsWith("/api/v1/admin/analytics/overview/")) {
        // Tier 64: el enlace directo pide la bandeja embebida en el propio resumen (1 sola petición).
        const bundledInbox = path.includes("include_communications=1");
        if (bundledInbox) commFetched = true;
        return {
          inventory: { total: 6, published: 6, pendingModeration: 2, sold: 0, avgPublishedPriceEur: 68000, publishedPortfolioValueEur: 408000, byCategory: [] },
          inquiries: { total: 5, new: 3, answered: 2, responseRatePct: 40, activeSavedSearchAlerts: 1 },
          appointments: { total: 2, pending: 1, confirmed: 1 },
          community: { activeBuyers: 4, activeSellers: 2, openAbuseReports: 0, resolvedAbuseReports: 0 },
          ...(bundledInbox
            ? {
                communications: {
                  inquiries: [
                    {
                      id: 101,
                      listing_title: "Porsche 911 GTS",
                      listing_slug: "porsche-911-gts",
                      sender_name: "Marcos",
                      topic: "Estado",
                      status: "new",
                      status_label: "Nueva",
                      created_at: "2026-11-03T10:00:00Z",
                    },
                  ],
                  appointments: [],
                },
              }
            : {}),
        };
      }
      if (path === "/api/v1/admin/operations/communications/") {
        commFetched = true;
        return {
          inquiries: [
            {
              id: 101,
              listing_title: "Porsche 911 GTS",
              listing_slug: "porsche-911-gts",
              sender_name: "Marcos",
              topic: "Estado",
              status: "new",
              status_label: "Nueva",
              created_at: "2026-11-03T10:00:00Z",
            },
          ],
          appointments: [],
        };
      }
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=analytics&inbox=inquiries"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AdminStatusRibbon />
              <AdminAnalyticsTab />
              <LocationProbe />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    // La bandeja comercial se abre automáticamente con ?inbox=inquiries
    await waitFor(() => {
      expect(commFetched).toBe(true);
    });
    expect(await screen.findByText("Marcos")).toBeInTheDocument();

    // Al pulsar "Tasaciones por revisar" en el ribbon salta en 1 clic a ?tab=valuations&status=pending
    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon");
    const valLink = within(ribbon).getByRole("link", { name: /Tasaciones por revisar/i });
    await user.click(valLink);
    expect(screen.getByTestId("loc-probe")).toHaveTextContent(
      "/panel-admin?tab=valuations&status=pending"
    );

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("displays 'Mis tasaciones solicitadas' in AccountPortalPage with 1-tap prefill into Publish tab and supports '/' shortcut on CatalogPage", async () => {
    const user = userEvent.setup();

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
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
          csrfToken: "csrf-u53",
          user: {
            public_id: "usr-53",
            email: "carlos@ejemplo.es",
            full_name: "Carlos Propietario",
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
      if (path === "/api/v1/valuations/mine/") {
        return {
          results: [
            {
              public_id: "val-mine-1",
              reference_code: "VM-TAS-778899",
              category_slug: "coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Macan GTS",
              year: 2023,
              mileage_km: 19500,
              power_cv: 440,
              fuel_type: "gasolina",
              transmission: "automatico",
              estimated_min_eur: 79000,
              estimated_ideal_eur: 84000,
              estimated_max_eur: 88000,
              status: "reviewed",
              status_label_es: "Revisada",
              admin_appraised_eur: 85500,
              admin_notes: "Estado impecable y libro sellado.",
              created_at: "2026-11-03T10:00:00Z",
              reviewed_at: "2026-11-03T11:00:00Z",
            },
          ],
        };
      }
      if (path === "/api/v1/seller/dashboard-summary/") {
        return { published_count: 0, pending_count: 0, favorites_total: 0, new_inquiries_count: 0 };
      }
      if (path.startsWith("/api/v1/catalog/listings/")) {
        return { count: 0, total_pages: 1, current_page: 1, page_size: 12, next: null, previous: null, results: [] };
      }
      return { results: [] };
    });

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

    expect(await screen.findByText(/VM-TAS-778899/i)).toBeInTheDocument();
    const publishFromValBtn = await screen.findByRole("button", {
      name: /Publicar con esta tasación/i,
    });
    await user.click(publishFromValBtn);

    // Pasa automáticamente al formulario de publicación con el precio aprobado (85500) precargado
    const priceInput = (await screen.findByLabelText(/Precio \(€\)/i)) as HTMLInputElement;
    expect(priceInput.value).toBe("85500");
    portalRender.unmount();

    // Atajo '/' en CatalogPage enfoca al instante el buscador libre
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

    const searchInput = await screen.findByPlaceholderText(/Marca, modelo, ciudad/i);
    expect(document.activeElement).not.toBe(searchInput);
    await user.keyboard("/");
    expect(document.activeElement).toBe(searchInput);
    expect((await axe.run(catRender.container)).violations).toHaveLength(0);
    catRender.unmount();
  });
});
