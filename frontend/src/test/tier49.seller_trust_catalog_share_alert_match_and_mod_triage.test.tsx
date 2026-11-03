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
import { CatalogPage } from "../pages/CatalogPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import type { VehicleListing } from "../types/domain";

const ALL_ADMIN_PERMS = [
  "moderation.review_listings",
  "config.view_admin",
  "catalog.manage_schema",
  "cms.manage_content",
  "users.view_directory",
  "users.manage_accounts",
  "users.manage_roles",
  "legal_internal.view_developer_liability_notice",
];

const BASE_VEHICLE: VehicleListing = {
  public_id: "veh-t49-01",
  slug: "porsche-macan-ev-t49",
  title: "Porsche Macan 4 Electric T49",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "Macan EV",
  year: 2025,
  price_eur: 88900,
  monthly_from_eur: 1120,
  mileage_km: 4000,
  power_cv: 408,
  fuel_type: "electrico",
  transmission: "automatico",
  province: "Madrid",
  city: "Madrid",
  color: "Verde",
  description: "SUV eléctrico impecable con libro oficial completo.",
  commercial_tags: [],
  dynamic_attributes: { carroceria: "SUV" },
  environmental_badge: {
    code: "0",
    label: "DGT 0 Emisiones",
    zbe_summary: "Acceso libre a ZBE.",
  },
  price_indicator: {
    tier: "good_price",
    label: "Buen precio",
    reference_eur: 93000,
    deviation_pct: -4.4,
    explanation_es: "Importe competitivo frente al segmento.",
  },
  primary_image: "/media/vehicles/porsche-macan.jpg",
  images: [
    {
      id: 1,
      image_url: "/media/vehicles/porsche-macan.jpg",
      alt_text: "Exterior",
      display_order: 0,
      width: 1200,
      height: 800,
    },
  ],
  seller: {
    display_name: "Carlos M.",
    seller_type: "private",
    city: "Madrid",
    member_since_year: 2024,
    published_listings_count: 2,
    sold_listings_count: 1,
    response_rate_pct: 100,
    response_badge_es: "Respuesta ágil verificada",
  } as VehicleListing["seller"],
  is_featured: true,
  status: "published",
  status_label: "Publicado",
  allowed_actions: [],
  is_favorited: true,
  published_at: "2026-11-01T10:00:00Z",
};

const ANOMALY_LISTING = {
  ...BASE_VEHICLE,
  public_id: "veh-t49-anom",
  slug: "porsche-911-anomalia-t49",
  title: "Porsche 911 Anomalía Precio T49",
  price_eur: 9500,
  status: "pending_moderation" as const,
  status_label: "Pendiente de moderación",
  moderation_readiness_es: "Revisar fotografías o detalles antes de aprobar",
  photo_count: 0,
  price_triage: {
    tier: "great_deal",
    label_es: "Gran oportunidad",
    reference_eur: 165000,
    deviation_pct: -94.2,
    is_anomalous: true,
    anomaly_warning_es: "Atención: importe muy inferior a la referencia.",
  },
};

const PUBLIC_CFG = {
  version: 1,
  isPreview: false,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_monogram: "VM",
      brand_tagline: "Compraventa transparente",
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
      hero_secondary_cta_label: "Ayuda",
      hero_secondary_cta_href: "/ayuda",
      sections_order: ["featured_vehicles"],
      value_pillars: [],
    },
    navigation_footer: {
      header_links: [{ label: "Catálogo", href: "/catalogo" }],
      footer_columns: [],
      contact_phone: "+34 900 123 456",
      contact_email: "contacto@verticemotors.es",
      address_line: "Madrid",
      opening_hours: "L-V 09:30-20:00",
      copyright_notice: "© 2026 VÉRTICE Motors",
      social_links: [],
    },
    modules_features: {
      financing_simulator: true,
      transfer_cost_calculator: true,
      vehicle_comparison: true,
      favorites: true,
      saved_search_alerts: true,
      appointment_booking: true,
      seller_portal: true,
      abuse_reporting: true,
      notifications_center: true,
    },
    catalog_rules: {
      default_page_size: 12,
      default_sort: "-published_at",
      max_images_per_listing: 10,
      financing_tin_pct: 6.9,
      financing_opening_fee_pct: 1.5,
      dgt_transfer_fee_eur: 55.7,
    },
    regional: {
      country_code: "ES",
      currency_code: "EUR",
      distance_unit: "km",
      transfer_tax_rates_by_region: { Madrid: 4.0, Extremadura: 8.0 },
    },
    users_permissions: {
      allow_public_registration: true,
      require_email_verification_to_publish: false,
      require_admin_moderation_before_publish: true,
      auto_quarantine_reports_threshold: 3,
    },
    legal_privacy: {
      operator_legal_name: "VÉRTICE Motors S.L.",
      operator_tax_id: "B00000000",
      privacy_contact_email: "privacidad@verticemotors.es",
      cookie_banner_enabled: false,
      cookie_banner_text: "",
    },
  },
};

describe("Tier 49 — Seller Trust Profile, Catalog Fleet Telemetry & Share, Saved Alert Best Match & Admin Moderation Triage", () => {
  let savedAlertPostBodies: Array<Record<string, unknown>> = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    savedAlertPostBodies = [];
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("renders verified seller seniority, published count and response rate strip on VehicleDetailPage with 0 axe violations", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamic_attributes: [], spanish_provinces: ["Madrid"] };
      }
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null };
      if (path.startsWith("/api/v1/catalog/listings/porsche-macan-ev-t49/similar/")) return { results: [] };
      if (path === "/api/v1/catalog/listings/porsche-macan-ev-t49/") return BASE_VEHICLE;
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-macan-ev-t49"]}>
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

    const trustStrip = await screen.findByTestId("vm-seller-trust-strip");
    expect(trustStrip).toHaveTextContent(/Carlos M\./i);
    expect(trustStrip).toHaveTextContent(/2024/);
    expect(trustStrip).toHaveTextContent(/Respuesta ágil verificada/i);
    expect(trustStrip).toHaveTextContent(/100\s*%/);

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders fleet ECO/0 & avg mileage telemetry, 1-tap Share Search and sends province in Saved Search Alert on CatalogPage with 0 axe violations", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ id: 1, slug: "coches", name: "Coches" }],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
          dynamic_attributes: [],
          spanish_provinces: ["Madrid", "Cáceres"],
        };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          user: {
            public_id: "usr-t49-buyer",
            email: "elena@verticemotors.es",
            full_name: "Elena Compradora",
            phone: "",
            city: "Madrid",
            seller_type: "private",
            company_name: "",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            marketing_opt_in: false,
            permissions: [],
            created_at: "2026-10-01T10:00:00Z",
          },
        };
      }
      if (path === "/api/v1/alerts/saved-searches/" && opts?.method === "POST") {
        savedAlertPostBodies.push((opts.body ?? {}) as Record<string, unknown>);
        return { public_id: "al-t49-1", name: "Porsche Madrid" };
      }
      if (path.startsWith("/api/v1/catalog/listings/")) {
        return {
          count: 2,
          results: [BASE_VEHICLE],
          facets: {
            by_category: { coches: 2 },
            by_fuel_type: { electrico: 1, gasolina: 1 },
            by_transmission: { automatico: 2 },
            by_province: { Madrid: 2 },
            avg_mileage_km: 8000,
            eco_zero_count: 1,
            eco_zero_pct: 50,
            price_range: { min_eur: 88900, avg_eur: 123900, max_eur: 158900 },
          },
        };
      }
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/catalogo?province=Madrid"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/catalogo" element={<CatalogPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const rangeBadge = await screen.findByTestId("vm-catalog-market-range");
    expect(rangeBadge).toHaveTextContent(/ECO\/0\s*50\s*%/i);
    expect(rangeBadge).toHaveTextContent(/8\.000\s*km/i);

    const shareBtn = screen.getByTestId("vm-catalog-share-search-btn");
    await user.click(shareBtn);
    expect(await screen.findByText(/Enlace copiado/i)).toBeInTheDocument();

    // Open and save search alert -> verify province='Madrid' is transmitted!
    const openAlertBtn = screen.getByRole("button", { name: /Guardar alerta de búsqueda/i });
    await user.click(openAlertBtn);
    const alertInput = await screen.findByLabelText(/Nombre de la alerta/i);
    await user.clear(alertInput);
    await user.type(alertInput, "Porsche Madrid");
    await user.click(screen.getByRole("button", { name: /Confirmar alerta/i }));

    await waitFor(() => {
      expect(savedAlertPostBodies.length).toBe(1);
      expect(savedAlertPostBodies[0].province).toBe("Madrid");
    });

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders best matching published vehicle inside Saved Search Alerts on /mi-cuenta?tab=favorites with 0 axe violations", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamic_attributes: [], spanish_provinces: ["Madrid"] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          user: {
            public_id: "usr-t49-buyer",
            email: "elena@verticemotors.es",
            full_name: "Elena Compradora",
            phone: "",
            city: "Madrid",
            seller_type: "private",
            company_name: "",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            marketing_opt_in: false,
            permissions: [],
            created_at: "2026-10-01T10:00:00Z",
          },
        };
      }
      if (path === "/api/v1/favorites/") {
        return { results: [BASE_VEHICLE], portfolio_summary: { saved_count: 1, total_value_eur: 88900, avg_price_eur: 88900, min_monthly_eur: 1120, eco_zero_count: 1, price_drops_count: 0 } };
      }
      if (path === "/api/v1/alerts/saved-searches/") {
        return {
          results: [
            {
              public_id: "al-t49-01",
              name: "Porsche en Madrid",
              is_active: true,
              live_matches_count: 2,
              criteria_summary_es: "Coches · Porsche · Madrid",
              catalog_url: "/catalogo?category=coches&brand=porsche&province=Madrid",
              best_match: {
                title: "Porsche Macan 4 Electric T49",
                slug: "porsche-macan-ev-t49",
                price_eur: 88900,
                year: 2025,
              },
            },
          ],
        };
      }
      return { results: [], unread_count: 0 };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=favorites"]}>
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

    const bestMatchEl = await screen.findByTestId("vm-saved-alert-best-match");
    expect(bestMatchEl).toHaveTextContent(/Porsche Macan 4 Electric T49/i);
    expect(bestMatchEl).toHaveTextContent(/88\.900/);

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders server-computed moderation triage strip and 1-tap anomaly filter in /panel-admin?tab=moderation with 0 axe violations", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamic_attributes: [], spanish_provinces: ["Madrid"] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          reauthenticated_recently: true,
          reauth_remaining_seconds: 580,
          user: {
            public_id: "adm-t49",
            email: "admin@verticemotors.es",
            full_name: "Admin T49",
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
            permissions: ALL_ADMIN_PERMS,
            created_at: "2026-01-01T00:00:00Z",
          },
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          counts: { pending_moderation: 1, published: 1, draft: 0, paused: 0, sold: 0, rejected: 0 },
          triage_summary: {
            visible_count: 2,
            ready_to_publish_count: 1,
            needs_attention_count: 1,
            price_anomaly_count: 1,
            featured_count: 1,
          },
          results: [
            {
              ...BASE_VEHICLE,
              moderation_readiness_es: "Listo para publicar",
              photo_count: 3,
              price_triage: { tier: "good_price", label_es: "Buen precio", reference_eur: 93000, deviation_pct: -4.4, is_anomalous: false, anomaly_warning_es: "" },
            },
            ANOMALY_LISTING,
          ],
        };
      }
      return { results: [], counts: {} };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=moderation"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/panel-admin" element={<AdminWorkspacePage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const triageStrip = await screen.findByTestId("vm-admin-moderation-triage-strip");
    expect(triageStrip).toHaveTextContent(/Listos para aprobar/i);
    expect(triageStrip).toHaveTextContent(/Anomalías de precio/i);

    const readinessSelect = screen.getByLabelText("Filtrar por preparación del anuncio");
    await user.selectOptions(readinessSelect, "anomaly");

    await waitFor(() => {
      expect(screen.getByText(/Porsche 911 Anomalía Precio T49/i)).toBeInTheDocument();
      expect(screen.queryByText(/Porsche Macan 4 Electric T49/i)).not.toBeInTheDocument();
    });

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });
});
