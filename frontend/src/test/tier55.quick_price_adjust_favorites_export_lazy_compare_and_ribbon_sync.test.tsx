import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const apiMock = vi.fn();

vi.mock("../api/client", () => ({
  apiRequest: (...args: unknown[]) => apiMock(...args),
  clearApiMemoryCache: vi.fn(),
  setCsrfToken: vi.fn(),
  revokeActiveCryptoChannel: vi.fn(),
  ApiRequestError: class ApiRequestError extends Error {
    status: number;
    code: string;
    details: Record<string, unknown>;
    constructor(status: number, code: string, message: string, details = {}) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

const BASE_PUBLIC_CONFIG = {
  version: 1,
  published_at: "2026-11-09T10:00:00Z",
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_tagline: "Compra y venta de automóviles y motocicletas",
      default_theme: "dark",
      allow_user_theme_toggle: true,
      accent_color: "#2EE59D",
      bg_primary: "#090B0E",
      bg_surface: "#11151B",
      text_primary: "#F4F6F8",
      text_secondary: "#A4AEBA",
      border_radius_preset: "md",
      button_style_preset: "solid",
      font_heading: "Outfit",
      font_body: "Manrope",
      font_mono: "IBM Plex Mono",
    },
    modules_features: {
      catalog_public: true,
      favorites: true,
      vehicle_comparison: true,
      saved_search_alerts: true,
      notifications_center: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      viewing_appointments: true,
      seller_contact: true,
      abuse_reporting: true,
      user_listing_publication: true,
      prior_moderation: true,
      advanced_search: true,
    },
    catalog_schema: {
      default_page_size: 12,
      default_sort: "-published_at",
      show_sold_in_catalog: true,
      max_photos_per_listing: 12,
      allowed_fuels: [
        { value: "gasolina", label: "Gasolina" },
        { value: "electrico", label: "Eléctrico" },
      ],
      allowed_transmissions: [
        { value: "automatico", label: "Automático" },
        { value: "manual", label: "Manual" },
      ],
    },
    commercial_rules: {
      default_interest_tin_pct: 5.9,
      default_opening_fee_pct: 1.5,
      default_term_months: 60,
      dgt_transfer_fee_eur: 55.7,
      gestoria_fee_eur: 150,
      iva_general_pct: 21,
      itp_rates_by_region: { Madrid: 4 },
    },
    content_pages: {
      header_links: [{ label: "Catálogo", href: "/catalogo" }],
      footer_legal_links: [{ label: "Privacidad", href: "/p/privacidad" }],
      contact_email: "contacto@verticemotors.es",
      contact_phone: "+34 910 000 000",
      contact_address: "Madrid",
      business_hours: "L-V 09:00-20:00",
      copyright_notice: "© 2026 VÉRTICE Motors",
      ui_labels: {},
    },
    users_permissions: {},
    operational_public: {
      read_only_marketplace: false,
      maintenance_banner_active: false,
      maintenance_banner_text: "",
    },
  },
};

const BASE_METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches", is_active: true }],
  brands: [
    {
      id: 1,
      slug: "porsche",
      name: "Porsche",
      country_origin: "Alemania",
      category_slugs: ["coches"],
      is_active: true,
      published_listings_count: 2,
    },
  ],
  models: [],
  dynamicAttributes: [],
};

describe("Tier 55 — 1-Tap Seller Quick Price Adjustment, Saved Garage .txt Dossier & Live Admin Ribbon Sync", () => {
  beforeEach(() => {
    apiMock.mockReset();
  });

  it("supports 1-tap precision price adjustment (-3 %, -5 %, -1.000 €) with instant server impact simulation in AccountPortalPage", async () => {
    const user = userEvent.setup();
    let simulatedPriceCalled: number | null = null;

    apiMock.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-t55",
          user: {
            public_id: "usr-55",
            email: "vendedor@ejemplo.es",
            full_name: "Carlos Vendedor",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            permissions: ["marketplace.create_listings"],
          },
        };
      }
      if (path === "/api/v1/seller/listings/") {
        return {
          results: [
            {
              public_id: "own-55",
              slug: "porsche-911-own-55",
              title: "Porsche 911 Carrera S",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 Carrera S",
              year: 2024,
              price_eur: 100000,
              mileage_km: 9500,
              power_cv: 450,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "Unidad impecable con libro sellado.",
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [],
              status: "published",
              allowed_actions: ["pause", "mark_sold", "withdraw"],
            },
          ],
        };
      }
      if (path === "/api/v1/seller/listings/own-55/price-impact/" && opts?.method === "POST") {
        simulatedPriceCalled = (opts.body as { simulated_price_eur: number }).simulated_price_eur;
        return {
          simulated_price_eur: simulatedPriceCalled,
          newly_notified_watchers_count: 2,
          plain_explanation_es:
            "Con una rebaja de 3.000 € (-3,0 %), notificará automáticamente a 2 compradores con seguimiento activo.",
        };
      }
      return { results: [] };
    });

    const portalRender = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=requests"]}>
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

    const editBtn = await screen.findByRole("button", { name: /^Editar$/i });
    await user.click(editBtn);

    const minus3Btn = await screen.findByTestId("btn-own-price-minus-3pct");
    await user.click(minus3Btn);

    const priceInput = (await screen.findByLabelText(/Precio \(€\)/i)) as HTMLInputElement;
    expect(priceInput.value).toBe("97000");

    await waitFor(() => {
      expect(simulatedPriceCalled).toBe(97000);
    });
    expect(
      await screen.findByText(/2 compradores con seguimiento activo/i)
    ).toBeInTheDocument();
    expect((await axe.run(portalRender.container)).violations).toHaveLength(0);
    portalRender.unmount();
  });

  it("exports saved shortlist dossier (.txt) in Guardados and dispatches vm:admin-ribbon-refresh on moderation & report actions", async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.fn(() => "blob:t55-favorites");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(window.URL, "createObjectURL", {
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(window.URL, "revokeObjectURL", {
      writable: true,
      value: revokeObjectUrlSpy,
    });

    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-admin-55",
          sudoUntilTs: Math.floor(Date.now() / 1000) + 600,
          user: {
            public_id: "adm-55",
            email: "admin@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["moderation.review_listings", "config.view_admin"],
          },
        };
      }
      if (path.startsWith("/api/v1/favorites/")) {
        return {
          portfolio_summary: {
            saved_count: 1,
            min_price_eur: 118900,
            max_price_eur: 118900,
            min_monthly_from_eur: 1350,
            eco_zero_count: 1,
            price_drops_count: 0,
            max_price_drop_eur: 0,
            headline_es: "1 unidad guardada lista para comparar o consultar.",
          },
          results: [
            {
              public_id: "fav-55",
              slug: "porsche-taycan-fav-55",
              title: "Porsche Taycan 4S",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Taycan 4S",
              year: 2024,
              price_eur: 118900,
              monthly_from_eur: 1350,
              mileage_km: 6200,
              power_cv: 571,
              fuel_type: "electrico",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              environmental_badge: { code: "0", label: "0 Emisiones" },
              status: "published",
              is_favorited: true,
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          counts: { pending_moderation: 1, published: 2, draft: 0, sold: 0, rejected: 0 },
          triage_summary: {
            visible_count: 1,
            ready_to_publish_count: 1,
            needs_attention_count: 0,
            price_anomaly_count: 0,
            featured_count: 0,
          },
          results: [
            {
              public_id: "mod-55",
              slug: "porsche-macan-mod-55",
              title: "Porsche Macan GTS",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Macan GTS",
              year: 2024,
              price_eur: 89500,
              mileage_km: 7400,
              power_cv: 440,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              status: "pending_moderation",
              moderation_readiness_es: "Listo para publicar",
              price_triage: { is_anomalous: false, label_es: "Precio en mercado" },
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return {
          summary: {
            total_count: 1,
            open_count: 1,
            high_priority_open_count: 0,
            resolved_count: 0,
            quarantined_listings_count: 0,
            auto_quarantine_threshold: 3,
          },
          results: [
            {
              public_id: "rep-55",
              listing_public_id: "fav-55",
              listing_title: "Porsche Taycan 4S",
              listing_slug: "porsche-taycan-fav-55",
              listing_status: "published",
              reason: "datos_incorrectos",
              reason_label: "Datos incorrectos",
              details: "Revisar kilometraje.",
              status: "open",
              reporter_identifier: "visitante",
              created_at: "2026-11-09T10:00:00Z",
            },
          ],
        };
      }
      return { results: [], processed_count: 1 };
    });

    const favRender = render(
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

    const exportBtn = await screen.findByTestId("btn-export-favorites-txt");
    await user.click(exportBtn);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect((await axe.run(favRender.container)).violations).toHaveLength(0);
    favRender.unmount();

    let ribbonRefreshEvents = 0;
    const onRibbonRefresh = () => {
      ribbonRefreshEvents += 1;
    };
    window.addEventListener("vm:admin-ribbon-refresh", onRibbonRefresh);

    const adminModRender = render(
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

    const approveBtn = await screen.findByRole("button", { name: /Aprobar y publicar/i });
    await user.click(approveBtn);
    await waitFor(() => {
      expect(ribbonRefreshEvents).toBeGreaterThanOrEqual(1);
    });
    adminModRender.unmount();

    const adminRepRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=reports"]}>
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

    const dismissBtn = await screen.findByRole("button", { name: /^Desestimar$/i });
    const prevCount = ribbonRefreshEvents;
    await user.click(dismissBtn);
    await waitFor(() => {
      expect(ribbonRefreshEvents).toBeGreaterThan(prevCount);
    });
    expect((await axe.run(adminRepRender.container)).violations).toHaveLength(0);
    window.removeEventListener("vm:admin-ribbon-refresh", onRibbonRefresh);
    adminRepRender.unmount();
  });
});
