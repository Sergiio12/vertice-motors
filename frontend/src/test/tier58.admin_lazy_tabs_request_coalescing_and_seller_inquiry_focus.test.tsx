import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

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
    catalog_schema: { show_sold_in_catalog: true },
    modules_features: {
      catalog_public: true,
      favorites: true,
      saved_search_alerts: true,
      notifications_center: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      appointment_booking: true,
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

describe("Tier 58 — Concurrent bypassCache Coalescing, Seller Inquiry Vehicle Focus + Copy Link & Admin IAM MFA/Session Filters", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("coalesces concurrent GET requests even with bypassCache: true while fetching fresh after completion", async () => {
    let networkHits = 0;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/security/channel/handshake/")) {
        return new Response("{}", { status: 404 });
      }
      networkHits += 1;
      await new Promise((r) => setTimeout(r, 25));
      return new Response(
        JSON.stringify({ unread_count: networkHits, results: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const [r1, r2, r3] = await Promise.all([
      apiClient.apiRequest<{ unread_count: number }>("/api/v1/notifications/", { bypassCache: true }),
      apiClient.apiRequest<{ unread_count: number }>("/api/v1/notifications/", { bypassCache: true }),
      apiClient.apiRequest<{ unread_count: number }>("/api/v1/notifications/", { bypassCache: true }),
    ]);

    expect(networkHits).toBe(1);
    expect(r1.unread_count).toBe(1);
    expect(r2.unread_count).toBe(1);
    expect(r3.unread_count).toBe(1);

    const r4 = await apiClient.apiRequest<{ unread_count: number }>("/api/v1/notifications/", {
      bypassCache: true,
    });
    expect(networkHits).toBe(2);
    expect(r4.unread_count).toBe(2);
    fetchSpy.mockRestore();
  });

  it("copies seller public link and jumps from unanswered traction badge to vehicle-filtered pending inquiries", async () => {
    const user = userEvent.setup();
    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          csrfToken: "csrf-58",
          user: {
            public_id: "usr-seller-58",
            email: "vendedor@verticemotors.es",
            full_name: "Carlos Vendedor",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            permissions: ["marketplace.create_listings"],
          },
        } as never;
      }
      if (path === "/api/v1/notifications/") return { unread_count: 0, results: [] } as never;
      if (path === "/api/v1/valuations/mine/") return { results: [] } as never;
      if (path === "/api/v1/seller/dashboard-summary/") {
        return {
          published_count: 2,
          pending_moderation_count: 0,
          draft_count: 0,
          sold_count: 0,
          favorites_received_count: 4,
          unanswered_inquiries_count: 1,
          action_tips_es: [],
        } as never;
      }
      if (path === "/api/v1/seller/listings/") {
        return {
          results: [
            {
              public_id: "lst-58-1",
              slug: "porsche-911-gt3-t58",
              title: "Porsche 911 GT3 Touring",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 GT3",
              year: 2024,
              price_eur: 198000,
              mileage_km: 3200,
              power_cv: 510,
              fuel_type: "gasolina",
              transmission: "manual",
              province: "Madrid",
              city: "Madrid",
              status: "published",
              images: [],
              seller_traction: {
                favorites_count: 4,
                inquiries_count: 1,
                unanswered_inquiries_count: 1,
                appointments_count: 0,
                days_on_market: 6,
              },
            },
          ],
        } as never;
      }
      if (path === "/api/v1/inquiries/mine/") return { results: [] } as never;
      if (path === "/api/v1/appointments/mine/") return { results: [] } as never;
      if (path === "/api/v1/seller/appointments/") return { results: [] } as never;
      if (path === "/api/v1/seller/inquiries/") {
        return {
          summary: {
            total_count: 2,
            pending_count: 1,
            answered_count: 1,
            response_rate_pct: 50,
            avg_response_minutes: 15,
            status_label_es: "1 consulta pendiente",
          },
          results: [
            {
              id: 801,
              listing_title: "Porsche 911 GT3 Touring",
              listing_slug: "porsche-911-gt3-t58",
              sender_name: "Lucía",
              sender_email: "lucia@ejemplo.es",
              topic: "Disponibilidad",
              message: "¿Sigue disponible el GT3 Touring?",
              reply_message: "",
              status: "new",
              created_at: "2026-11-09T10:00:00Z",
            },
            {
              id: 802,
              listing_title: "Ducati Panigale V4",
              listing_slug: "ducati-panigale-v4-t58",
              sender_name: "Marcos",
              sender_email: "marcos@ejemplo.es",
              topic: "Disponibilidad",
              message: "Consulta sobre la Ducati",
              reply_message: "",
              status: "new",
              created_at: "2026-11-09T09:00:00Z",
            },
          ],
        } as never;
      }
      return {} as never;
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

    const copyBtn = await screen.findByTestId("btn-copy-seller-listing-link");
    await user.click(copyBtn);
    expect((await screen.findAllByText(/Enlace copiado/i)).length).toBeGreaterThan(0);

    const unansweredBtn = screen.getByRole("button", { name: /1 sin responder/i });
    await user.click(unansweredBtn);

    expect(await screen.findByTestId("seller-inquiry-vehicle-filter-banner")).toBeInTheDocument();
    expect(screen.getByText(/Sigue disponible el GT3 Touring/i)).toBeInTheDocument();
    expect(screen.queryByText(/Consulta sobre la Ducati/i)).not.toBeInTheDocument();

    expect((await axe.run(portalRender.container)).violations).toHaveLength(0);

    await user.click(screen.getByTestId("btn-clear-inquiry-vehicle-filter"));
    await waitFor(() => {
      expect(screen.getByText(/Consulta sobre la Ducati/i)).toBeInTheDocument();
    });

    portalRender.unmount();
    apiSpy.mockRestore();
  });

  it("filters IAM directory by Sin MFA and Con sesión activa in 1 click on AdminWorkspacePage", async () => {
    const user = userEvent.setup();
    const apiSpy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-adm-58",
          sudoUntilTs: Math.floor(Date.now() / 1000) + 600,
          user: {
            public_id: "usr-adm-58",
            email: "admin@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["users.view_directory", "config.view_admin"],
          },
        } as never;
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return {
          summary: {
            total_accounts: 2,
            admin_count: 1,
            suspended_count: 0,
            mfa_enabled_count: 1,
            mfa_adoption_pct: 50,
            active_sessions_count: 2,
          },
          results: [
            {
              public_id: "u-mfa-on",
              email: "elena@verticemotors.es",
              full_name: "Elena Blindada",
              role_slug: "admin",
              role_name: "Administrador",
              account_status: "active",
              email_verified: true,
              mfa_enabled: true,
              requires_mfa: true,
              active_sessions_count: 2,
              published_listings_count: 0,
              permissions: [],
            },
            {
              public_id: "u-mfa-off",
              email: "pablo@ejemplo.es",
              full_name: "Pablo SinMFA",
              role_slug: "user",
              role_name: "Usuario",
              account_status: "active",
              email_verified: true,
              mfa_enabled: false,
              requires_mfa: false,
              active_sessions_count: 0,
              published_listings_count: 1,
              permissions: [],
            },
          ],
        } as never;
      }
      if (path.startsWith("/api/v1/admin/roles/")) {
        return { results: [] } as never;
      }
      return {} as never;
    });

    const adminRender = render(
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

    expect(await screen.findByText(/Elena Blindada/i)).toBeInTheDocument();
    expect(screen.getByText(/Pablo SinMFA/i)).toBeInTheDocument();

    await user.click(screen.getByTestId("btn-users-filter-no-mfa"));
    expect(screen.getByText(/Pablo SinMFA/i)).toBeInTheDocument();
    expect(screen.queryByText(/Elena Blindada/i)).not.toBeInTheDocument();

    await user.click(screen.getByTestId("btn-users-filter-active-sessions"));
    expect(screen.getByText(/Elena Blindada/i)).toBeInTheDocument();
    expect(screen.queryByText(/Pablo SinMFA/i)).not.toBeInTheDocument();

    expect((await axe.run(adminRender.container)).violations).toHaveLength(0);
    adminRender.unmount();
    apiSpy.mockRestore();
  });
});
