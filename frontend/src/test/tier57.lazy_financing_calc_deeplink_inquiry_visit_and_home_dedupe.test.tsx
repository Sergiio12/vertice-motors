import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const apiMock = vi.fn();

vi.mock("../api/client", () => ({
  apiRequest: (...args: unknown[]) => apiMock(...args),
  setCsrfToken: vi.fn(),
  clearApiMemoryCache: vi.fn(),
  revokeActiveCryptoChannel: vi.fn(async () => undefined),
  ApiRequestError: class ApiRequestError extends Error {
    code: string;
    status: number;
    constructor(message: string, code = "error", status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
}));

const BASE_PUBLIC_CONFIG = {
  version: 57,
  isPreview: false,
  sections: {
    branding: { brand_name: "VÉRTICE Motors", brand_tagline: "Automoción seleccionada" },
    theme_palette: {},
    typography: {},
    layout_shapes: {},
    navigation: { header_links: [], footer_columns: [] },
    home_landing: {
      hero_headline: "Vehículos seleccionados",
      hero_subheadline: "Coches y motocicletas con trazabilidad clara.",
      show_featured_section: true,
      show_faq_preview: false,
    },
    catalog_schema: { default_sort: "-published_at", default_page_size: 12, show_sold_in_catalog: true },
    modules_features: {
      catalog_public: true,
      vehicle_comparison: true,
      favorites: true,
      saved_search_alerts: true,
      contact_inquiries: true,
      appointment_booking: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      seller_self_publish: true,
      notifications_center: true,
    },
    forms_workflows: {
      contact_topics: ["Información general", "Disponibilidad y visita"],
      contact_max_message_chars: 1200,
    },
    ui_labels: {},
    regional: {
      currency_symbol: "€",
      transfer_tax_rates_by_region: { Madrid: 4.0 },
      dgt_transfer_fee_eur: 55.7,
    },
    operational: { read_only_marketplace: false },
  },
};

const BASE_METADATA = {
  categories: [{ slug: "coches", name: "Coches" }],
  brands: [{ slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"] }],
  dynamicAttributes: [],
};

describe("Tier 57 — HomePage Curated Dedupe, Lazy FinancingSimulator + ?calc= Deep-Link, Buyer Visit Shortcut & Admin Urgent Reports Triage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    window.sessionStorage.clear();
  });

  it("avoids redundant /catalog/listings/?page_size=6 call on HomePage when home-curated succeeds", async () => {
    const calledPaths: string[] = [];
    apiMock.mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") return { authenticated: false };
      if (path === "/api/v1/catalog/home-curated/") {
        return {
          summary: { published_total: 4, cars_count: 3, motorcycles_count: 1, eco_zero_count: 2 },
          featured_vehicles: [
            {
              public_id: "cur-57-1",
              slug: "porsche-911-curated-57",
              title: "Porsche 911 GTS Curado",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 GTS",
              year: 2024,
              price_eur: 149000,
              monthly_from_eur: 1720,
              mileage_km: 4800,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: [],
              dynamic_attributes: {},
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              status: "published",
            },
          ],
          latest_arrivals: [],
          exclusive_opportunities: [],
          sports_vehicles: [],
          premium_suvs: [],
          executive_sedans: [],
          hybrid_electric_vehicles: [],
          verified_price_drops: [],
          active_brands: [],
        };
      }
      return { results: [] };
    });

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

    const matches = await screen.findAllByText(/Porsche 911 GTS Curado/i);
    expect(matches.length).toBeGreaterThan(0);
    expect(calledPaths.some((p) => p.startsWith("/api/v1/catalog/listings/"))).toBe(false);
    homeRender.unmount();
  });

  it("auto-expands appointment booking on /vehiculo/:slug?calc=appointment and lazy-loads FinancingSimulator on ?calc=financing", async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") return { authenticated: false };
      if (path === "/api/v1/catalog/listings/porsche-911-t57/") {
        return {
          public_id: "veh-57-1",
          slug: "porsche-911-t57",
          title: "Porsche 911 Carrera T",
          category_slug: "coches",
          category_name: "Coches",
          brand_name: "Porsche",
          brand_slug: "porsche",
          model_name: "911 Carrera T",
          year: 2024,
          price_eur: 138000,
          monthly_from_eur: 1590,
          mileage_km: 5100,
          power_cv: 385,
          fuel_type: "gasolina",
          transmission: "manual",
          province: "Madrid",
          city: "Madrid",
          description: "Unidad nacional manual en estado impecable.",
          commercial_tags: [],
          dynamic_attributes: {},
          primary_image: "/media/vehicles/porsche-911-gt.jpg",
          images: [],
          price_history: [],
          status: "published",
          seller: {
            display_name: "Carlos V.",
            seller_type: "private",
            city: "Madrid",
            member_since_year: 2024,
            published_listings_count: 1,
            sold_listings_count: 0,
            response_rate_pct: 100,
            response_badge_es: "Respuesta ágil verificada",
          },
        };
      }
      if (path.includes("/available-slots/")) {
        return {
          slots: [
            {
              datetime_local: "2026-11-12T10:30",
              label_es: "Jueves 12 nov · 10:30",
            },
          ],
        };
      }
      if (path.includes("/quote/")) {
        return {
          financing: {
            monthly_installment_eur: 1590,
            down_payment_eur: 27600,
            financed_principal_eur: 110400,
            opening_fee_eur: 1656,
            total_interest_eur: 13500,
            total_cost_eur: 153156,
            tae_approx_pct: 6.45,
          },
        };
      }
      return { results: [] };
    });

    const apptRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-t57?calc=appointment"]}>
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

    expect(await screen.findByText(/Jueves 12 nov · 10:30/i)).toBeInTheDocument();
    expect((await axe.run(apptRender.container)).violations).toHaveLength(0);
    apptRender.unmount();

    const finRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-t57?calc=financing"]}>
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

    expect(await screen.findByRole("heading", { name: /Simulador orientativo de financiación/i })).toBeInTheDocument();
    expect((await axe.run(finRender.container)).violations).toHaveLength(0);
    finRender.unmount();
  });

  it("links buyer sent inquiries to ?calc=appointment in 1 click and filters urgent high-priority reports from triage strip", async () => {
    const user = userEvent.setup();
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-57",
          sudoUntilTs: Math.floor(Date.now() / 1000) + 600,
          user: {
            public_id: "usr-57",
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
      if (path === "/api/v1/inquiries/mine/") {
        return {
          summary: { total_count: 1, answered_count: 1, awaiting_reply_count: 0 },
          results: [
            {
              id: 571,
              listing_title: "Porsche 911 Carrera T",
              listing_slug: "porsche-911-t57",
              sender_name: "Elena",
              sender_email: "admin@verticemotors.es",
              topic: "Disponibilidad y visita",
              message: "¿Podemos verlo este viernes?",
              reply_message: "Sí, el viernes por la mañana está libre.",
              status: "answered",
              status_label: "Respondida",
              created_at: "2026-11-09T09:00:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return {
          summary: {
            total_count: 2,
            open_count: 2,
            high_priority_open_count: 1,
            resolved_count: 0,
            quarantined_listings_count: 0,
            auto_quarantine_threshold: 3,
          },
          results: [
            {
              public_id: "rep-high-57",
              listing_title: "Unidad Sospechosa Alta",
              listing_slug: "unidad-alta",
              listing_status: "published",
              reporter_identifier: "u1@ejemplo.es",
              reason: "suplantacion",
              reason_label: "Suplantación o fotografías ajenas",
              severity_tier: "high",
              severity_label_es: "Prioridad alta",
              open_reports_on_listing: 1,
              details: "Fotos tomadas de otro portal.",
              status: "open",
              created_at: "2026-11-09T09:00:00Z",
            },
            {
              public_id: "rep-std-57",
              listing_title: "Unidad Estándar Menor",
              listing_slug: "unidad-estandar",
              listing_status: "published",
              reporter_identifier: "u2@ejemplo.es",
              reason: "datos_incorrectos",
              reason_label: "Ficha técnica incorrecta",
              severity_tier: "standard",
              severity_label_es: "Estándar",
              open_reports_on_listing: 1,
              details: "Potencia ligeramente distinta.",
              status: "open",
              created_at: "2026-11-09T09:05:00Z",
            },
          ],
        };
      }
      return { results: [] };
    });

    const portalRender = render(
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

    const bookVisitLink = await screen.findByTestId("btn-book-from-inquiry");
    expect(bookVisitLink.getAttribute("href")).toBe("/vehiculo/porsche-911-t57?calc=appointment");
    expect((await axe.run(portalRender.container)).violations).toHaveLength(0);
    portalRender.unmount();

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

    const urgentBtn = await screen.findByTestId("btn-filter-high-priority-reports");
    expect(screen.getByText(/Unidad Estándar Menor/i)).toBeInTheDocument();
    await user.click(urgentBtn);
    await waitFor(() => {
      expect(screen.queryByText(/Unidad Estándar Menor/i)).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Unidad Sospechosa Alta/i)).toBeInTheDocument();
    expect((await axe.run(adminRepRender.container)).violations).toHaveLength(0);
    adminRepRender.unmount();
  });
});
