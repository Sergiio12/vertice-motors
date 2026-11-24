import { Suspense, lazy } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const CompareModal = lazy(() =>
  import("../components/CompareModal").then((m) => ({ default: m.CompareModal }))
);

function CompareModalMount() {
  const { isModalOpen } = useCompare();
  if (!isModalOpen) return null;
  return (
    <Suspense fallback={null}>
      <CompareModal />
    </Suspense>
  );
}

const BASE_PUBLIC_CONFIG = {
  version: 1,
  sections: {
    branding_identity: { brand_name: "VÉRTICE Motors" },
    visual_theme: {},
    layout_navigation: { navbar_links: [], footer_links: [] },
    home_landing: {
      show_featured_vehicles: true,
      show_faq: true,
      hero_slides: [],
    },
    catalog_schema: { show_sold_in_catalog: true, default_sort: "featured" },
    modules_features: {
      catalog_public: true,
      favorites: true,
      saved_search_alerts: true,
      notifications_center: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      appointment_booking: true,
      vehicle_comparison: true,
      user_listing_publication: true,
    },
    forms_workflows: {
      contact_topics: ["Disponibilidad y visita"],
    },
    users_permissions: { auto_quarantine_reports_threshold: 3 },
    operational: { read_only_marketplace: false },
    ui_labels: {},
  },
};

const BASE_METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [{ id: 1, slug: "porsche", name: "Porsche", categories: ["coches"] }],
  models: [],
  dynamicAttributes: [],
};

describe("Tier 59 — Debounced Catalog Inputs, 1-Click Multi-Unit Similar Compare, 1-Click Optimal Valuation Approval & Lazy Sub-Consoles", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("loads current vehicle + all server-curated similar vehicles into CompareModal in 1 click on VehicleDetailPage", async () => {
    const user = userEvent.setup();
    const mainVehicle = {
      public_id: "veh-main-59",
      slug: "porsche-taycan-gts-59",
      title: "Porsche Taycan GTS",
      category_slug: "coches",
      category_name: "Coches",
      brand_slug: "porsche",
      brand_name: "Porsche",
      model_name: "Taycan GTS",
      year: 2024,
      price_eur: 112000,
      mileage_km: 8400,
      power_cv: 598,
      fuel_type: "electrico",
      transmission: "automatico",
      province: "Madrid",
      city: "Madrid",
      description: "Unidad nacional en perfecto estado.",
      status: "published",
      images: [],
      price_history: [],
      seller: {
        display_name: "Carlos V.",
        seller_type: "private",
        city: "Madrid",
        member_since_year: 2024,
        published_listings_count: 1,
        sold_listings_count: 0,
        response_rate_pct: 95,
        response_badge_es: "Respuesta ágil verificada",
      },
    };
    const similarList = [
      {
        ...mainVehicle,
        public_id: "veh-sim-1",
        slug: "audi-etron-gt-59",
        title: "Audi RS e-tron GT",
        brand_name: "Audi",
        model_name: "RS e-tron GT",
        price_eur: 108500,
      },
      {
        ...mainVehicle,
        public_id: "veh-sim-2",
        slug: "bmw-i4-m50-59",
        title: "BMW i4 M50 Gran Coupé",
        brand_name: "BMW",
        model_name: "i4 M50",
        price_eur: 74900,
      },
    ];

    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/listings/porsche-taycan-gts-59/") return mainVehicle as never;
      if (path === "/api/v1/catalog/listings/porsche-taycan-gts-59/similar/") {
        return { results: similarList } as never;
      }
      if (path === "/api/v1/catalog/listings/porsche-taycan-gts-59/available-slots/") {
        return { slots: [] } as never;
      }
      if (path === "/api/v1/catalog/compare/") {
        return {
          vehicles: [mainVehicle, ...similarList],
          highlights: {
            lowest_price_public_id: "veh-sim-2",
            lowest_mileage_public_id: "veh-main-59",
            highest_power_public_id: "veh-main-59",
          },
          tco_comparison: [],
        } as never;
      }
      return {} as never;
    });

    const vdp = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-taycan-gts-59"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
              </Routes>
              <CompareModalMount />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const compareAllBtn = await screen.findByTestId("btn-compare-all-similar");
    expect(compareAllBtn).toHaveTextContent(/3/);
    await user.click(compareAllBtn);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/Porsche Taycan GTS/i);
    expect(dialog).toHaveTextContent(/Audi RS e-tron GT/i);
    expect(dialog).toHaveTextContent(/BMW i4 M50/i);

    expect((await axe.run(vdp.container)).violations).toHaveLength(0);
    vdp.unmount();
    apiSpy.mockRestore();
  });

  it("debounces multi-character typing on CatalogPage numeric filters into a single listings request", async () => {
    const user = userEvent.setup();
    const maxPriceQueries: string[] = [];

    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/pulse/") return { price_drop_highlights: [] } as never;
      if (path.startsWith("/api/v1/catalog/listings/?")) {
        if (path.includes("max_price=")) {
          maxPriceQueries.push(path);
        }
        return { count: 0, total_pages: 1, page: 1, page_size: 12, results: [] } as never;
      }
      return {} as never;
    });

    const cat = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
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

    const maxPriceInput = await screen.findByLabelText(/Precio máx\./i);
    await user.type(maxPriceInput, "35000");

    await waitFor(() => {
      expect(maxPriceQueries.some((u) => u.includes("max_price=35000"))).toBe(true);
    });
    expect(maxPriceQueries).toHaveLength(1);

    cat.unmount();
    apiSpy.mockRestore();
  });

  it("approves pending valuations at optimal market point in 1 click and lazy-renders Admin CMS & Account Profile tabs with 0 axe violations", async () => {
    const user = userEvent.setup();
    let reviewBody = null as Record<string, unknown> | null;

    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: Parameters<typeof apiClient.apiRequest>[1]) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-t59",
          sudoUntilTs: Math.floor(Date.now() / 1000) + 600,
          user: {
            public_id: "usr-adm-59",
            email: "admin@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["moderation.review_listings", "cms.manage_content", "config.view_admin"],
          },
        } as never;
      }
      if (path.startsWith("/api/v1/admin/valuations/") && path.endsWith("/review/") && opts?.method === "POST") {
        reviewBody = opts.body as Record<string, unknown>;
        return { status: "reviewed" } as never;
      }
      if (path.startsWith("/api/v1/admin/valuations/")) {
        return {
          summary: { pending_count: reviewBody ? 0 : 1, reviewed_count: reviewBody ? 1 : 0, total_count: 1 },
          results: [
            {
              public_id: "val-59-1",
              reference_code: "VM-TAS-59001",
              brand_name: "Porsche",
              model_name: "Macan S",
              year: 2023,
              mileage_km: 19000,
              power_cv: 380,
              fuel_type: "gasolina",
              requester_name: "Raúl Propietario",
              requester_email: "raul@cliente.es",
              estimated_min_eur: 69000,
              estimated_ideal_eur: 74500,
              estimated_max_eur: 79000,
              status: reviewBody ? "reviewed" : "pending",
              status_label_es: reviewBody ? "Revisada" : "Pendiente",
            },
          ],
        } as never;
      }
      if (path === "/api/v1/admin/cms/pages/") {
        return {
          summary: {
            total_pages: 1,
            published_pages_count: 1,
            hidden_pages_count: 0,
            protected_legal_count: 1,
            visible_faqs_count: 1,
          },
          results: [
            {
              slug: "sobre-nosotros",
              title: "Sobre VÉRTICE Motors",
              summary: "Información corporativa",
              body_markdown: "# VÉRTICE",
              is_published: true,
              is_indexable: true,
            },
          ],
        } as never;
      }
      if (path === "/api/v1/admin/cms/faqs/") {
        return { results: [{ id: 1, question: "¿Cómo reservo visita?", answer: "Desde la ficha.", category: "general", display_order: 1, is_visible: true }] } as never;
      }
      if (path === "/api/v1/auth/sessions/") return { sessions: [] } as never;
      if (path === "/api/v1/auth/mfa/backup-codes/") return { remaining_count: 8 } as never;
      if (path === "/api/v1/notifications/") return { unread_count: 0, results: [] } as never;
      return {} as never;
    });

    const adm = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=valuations"]}>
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

    const quickOptimalBtn = await screen.findByTestId("btn-quick-confirm-optimal-valuation");
    await user.click(quickOptimalBtn);

    await waitFor(() => {
      expect(reviewBody).not.toBeNull();
    });
    expect(reviewBody).toMatchObject({
      decision: "review",
      admin_appraised_eur: 74500,
    });
    expect(String(reviewBody?.admin_notes ?? "")).toMatch(/mercado/i);
    expect((await axe.run(adm.container)).violations).toHaveLength(0);
    adm.unmount();

    // Verify lazy-split Admin CMS tab & Account Profile tab mount cleanly with 0 axe violations
    const cmsRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=cms"]}>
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
    expect(await screen.findByText(/Sobre VÉRTICE Motors/i)).toBeInTheDocument();
    expect((await axe.run(cmsRender.container)).violations).toHaveLength(0);
    cmsRender.unmount();

    const profRender = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=profile"]}>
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
    expect(await screen.findByText(/Cambiar contraseña/i)).toBeInTheDocument();
    expect((await axe.run(profRender.container)).violations).toHaveLength(0);
    profRender.unmount();
    apiSpy.mockRestore();
  });
});
