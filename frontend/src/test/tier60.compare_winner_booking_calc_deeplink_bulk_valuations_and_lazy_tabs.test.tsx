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
  brands: [
    { id: 1, slug: "porsche", name: "Porsche", categories: ["coches"] },
    { id: 2, slug: "audi", name: "Audi", categories: ["coches"] },
  ],
  models: [],
  dynamicAttributes: [],
};

describe("Tier 60 — Compare Winner 1-Click Appointment Deep-Link, Batch Optimal Valuations & Lazy Sub-Consoles", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("jumps in 1 click from CompareModal recommended winner directly into VehicleDetailPage ?calc=appointment with open booking tool", async () => {
    const user = userEvent.setup();
    const v1 = {
      public_id: "veh-60-1",
      slug: "porsche-911-60",
      title: "Porsche 911 Carrera",
      category_slug: "coches",
      category_name: "Coches",
      brand_slug: "porsche",
      brand_name: "Porsche",
      model_name: "911 Carrera",
      year: 2024,
      price_eur: 129000,
      mileage_km: 9500,
      power_cv: 385,
      fuel_type: "gasolina",
      transmission: "automatico",
      province: "Madrid",
      city: "Madrid",
      description: "Unidad nacional con libro oficial al día.",
      status: "published",
      images: [],
      price_history: [],
      seller: {
        display_name: "Carlos Vendedor",
        seller_type: "private",
        member_since_year: 2023,
        published_listings_count: 2,
      },
    };
    const v2 = {
      ...v1,
      public_id: "veh-60-2",
      slug: "audi-rs6-60",
      title: "Audi RS6 Avant Performance",
      brand_slug: "audi",
      brand_name: "Audi",
      model_name: "RS6 Avant",
      price_eur: 118500,
      power_cv: 630,
    };
    const v3 = {
      ...v1,
      public_id: "veh-60-3",
      slug: "porsche-panamera-60",
      title: "Porsche Panamera GTS",
      model_name: "Panamera GTS",
      price_eur: 121000,
      power_cv: 480,
    };

    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/listings/porsche-911-60/") return v1 as never;
      if (path === "/api/v1/catalog/listings/audi-rs6-60/") return v2 as never;
      if (path.endsWith("/similar/")) return { results: [v2, v3] } as never;
      if (path.endsWith("/available-slots/")) {
        return {
          slots: [{ datetime_local: "2026-11-02T10:30", label_es: "Lun 2 nov · 10:30" }],
        } as never;
      }
      if (path === "/api/v1/catalog/compare/") {
        return {
          vehicles: [v1, v2],
          remaining_slots: 1,
          share_relative_url: "/comparar?slugs=porsche-911-60,audi-rs6-60",
          profile: { region: "Madrid", annual_km: 15000, horizon_years: 5 },
          highlights: {
            lowest_price_public_id: "veh-60-2",
            lowest_mileage_public_id: "veh-60-1",
            highest_power_public_id: "veh-60-2",
            recommended_winner_public_id: "veh-60-2",
            recommended_winner_title: "Audi RS6 Avant Performance",
            recommended_reason_es: "Mejor equilibrio entre coste total llave en mano y potencia.",
            plain_text_comparison_es: "Comparativa VÉRTICE Motors",
            comparison_filename: "comparativa.txt",
            verdict_summary_es: ["Audi RS6 Avant ofrece menor desembolso llave en mano."],
            per_vehicle_costs: {},
          },
        } as never;
      }
      return {} as never;
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-60"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CompareModalMount />
              <Routes>
                <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const compareAllBtn = await screen.findByTestId("btn-compare-all-similar");
    await user.click(compareAllBtn);

    const bookWinnerBtn = await screen.findByTestId("btn-book-compare-winner");
    expect(bookWinnerBtn).toHaveAttribute("href", "/vehiculo/audi-rs6-60?calc=appointment");

    await user.click(bookWinnerBtn);

    // CompareModal closes and VDP opens Audi RS6 with the appointment booking form already expanded
    expect(await screen.findByRole("heading", { name: /Audi RS6 Avant Performance/i })).toBeInTheDocument();
    expect(await screen.findByText(/Lun 2 nov · 10:30/i)).toBeInTheDocument();
    expect((await axe.run(container)).violations).toHaveLength(0);
    apiSpy.mockRestore();
  });

  it("executes 1-click batch optimal valuation approval and renders lazy-split Admin Reports, Users & Account Inquiries tabs cleanly", async () => {
    const user = userEvent.setup();
    let bulkBody: Record<string, unknown> | null = null;
    let ribbonRefreshCount = 0;
    const onRibbonRefresh = () => {
      ribbonRefreshCount += 1;
    };
    window.addEventListener("vm:admin-ribbon-refresh", onRibbonRefresh);

    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          user: {
            public_id: "adm-60",
            email: "admin60@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: [
              "moderation.review_listings",
              "moderation.manage_reports",
              "users.view_directory",
              "users.manage_accounts",
              "config.view_admin",
            ],
          },
        } as never;
      }
      if (path === "/api/v1/admin/valuations/bulk-review/" && opts?.method === "POST") {
        bulkBody = opts.body as Record<string, unknown>;
        return { processed_count: 2, decision: "review", results: [] } as never;
      }
      if (path.startsWith("/api/v1/admin/valuations/")) {
        return {
          summary: { pending_count: bulkBody ? 0 : 2, reviewed_count: bulkBody ? 2 : 0, total_count: 2 },
          results: bulkBody
            ? []
            : [
                {
                  public_id: "val-60-1",
                  reference_code: "VM-TAS-60001",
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
                  status: "pending",
                  status_label_es: "Pendiente",
                },
                {
                  public_id: "val-60-2",
                  reference_code: "VM-TAS-60002",
                  brand_name: "Audi",
                  model_name: "SQ8",
                  year: 2024,
                  mileage_km: 12000,
                  power_cv: 507,
                  fuel_type: "gasolina",
                  requester_name: "Lucía Propietaria",
                  requester_email: "lucia@cliente.es",
                  estimated_min_eur: 88000,
                  estimated_ideal_eur: 93000,
                  estimated_max_eur: 98000,
                  status: "pending",
                  status_label_es: "Pendiente",
                },
              ],
        } as never;
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return {
          summary: { open_count: 1, quarantined_count: 0, total_count: 1 },
          results: [
            {
              public_id: "rep-60-1",
              listing_title: "Porsche 911 Carrera",
              listing_slug: "porsche-911-60",
              listing_status: "published",
              listing_open_reports_count: 1,
              reason: "inaccurate_data",
              reason_label_es: "Datos imprecisos",
              details: "El kilometraje indicado parece no coincidir con la última ITV.",
              reporter_email: "comprador@cliente.es",
              status: "open",
              created_at: "2026-10-29T09:00:00Z",
            },
          ],
        } as never;
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return {
          summary: {
            total_accounts: 2,
            admin_count: 1,
            user_count: 1,
            suspended_count: 0,
            mfa_enabled_count: 1,
            mfa_adoption_pct: 50,
            active_sessions_count: 1,
          },
          results: [
            {
              public_id: "usr-60-1",
              email: "carlos@cliente.es",
              full_name: "Carlos Cliente",
              role_slug: "user",
              role_name: "Usuario",
              account_status: "active",
              email_verified: true,
              mfa_enabled: false,
              active_sessions_count: 0,
              published_listings_count: 1,
              custom_permissions: [],
            },
          ],
          availablePermissions: [],
        } as never;
      }
      if (path === "/api/v1/seller/inquiries/") return { results: [] } as never;
      if (path === "/api/v1/seller/appointments/") return { results: [] } as never;
      if (path === "/api/v1/inquiries/mine/") return { results: [] } as never;
      if (path === "/api/v1/appointments/mine/") return { results: [] } as never;
      if (path === "/api/v1/seller/listings/") return { results: [] } as never;
      if (path === "/api/v1/seller/dashboard-summary/") {
        return {
          total_listings: 0,
          published_count: 0,
          pending_count: 0,
          unread_inquiries_count: 0,
          pending_appointments_count: 0,
        } as never;
      }
      if (path === "/api/v1/notifications/") return { unread_count: 0, results: [] } as never;
      return {} as never;
    });

    const valRender = render(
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

    const bulkBtn = await screen.findByTestId("btn-bulk-confirm-optimal-valuations");
    await user.click(bulkBtn);

    await waitFor(() => {
      expect(bulkBody).not.toBeNull();
    });
    expect(bulkBody).toEqual({
      public_ids: ["val-60-1", "val-60-2"],
      decision: "review",
    });
    expect(ribbonRefreshCount).toBeGreaterThanOrEqual(1);
    expect((await axe.run(valRender.container)).violations).toHaveLength(0);
    valRender.unmount();

    const repRender = render(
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
    expect(await screen.findByText(/El kilometraje indicado parece no coincidir/i)).toBeInTheDocument();
    expect((await axe.run(repRender.container)).violations).toHaveLength(0);
    repRender.unmount();

    const usrRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=users"]}>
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
    expect(await screen.findByText(/carlos@cliente\.es/i)).toBeInTheDocument();
    expect((await axe.run(usrRender.container)).violations).toHaveLength(0);
    usrRender.unmount();

    const inqRender = render(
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
    expect(await screen.findByRole("heading", { name: /Mis citas programadas/i })).toBeInTheDocument();
    expect((await axe.run(inqRender.container)).violations).toHaveLength(0);
    inqRender.unmount();

    window.removeEventListener("vm:admin-ribbon-refresh", onRibbonRefresh);
    apiSpy.mockRestore();
  });
});
