import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminAnalyticsTab } from "../pages/admin/AdminAnalyticsTab";

const PUBLIC_CONFIG = {
  version: 1,
  sections: {
    visual_identity: { brand_name: "VÉRTICE Motors", brand_tagline: "Alta gama verificada" },
  },
};

const METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
  models: [],
  dynamicAttributes: [],
};

const LISTING = {
  public_id: "aaaaaaaa-2222-4222-8222-222222222222",
  slug: "porsche-macan-gts-t64",
  title: "Porsche Macan GTS",
  category_slug: "coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Macan GTS",
  year: 2023,
  mileage_km: 18400,
  power_cv: 440,
  fuel_type: "gasolina",
  transmission: "automatico",
  city: "Madrid",
  province: "Madrid",
  price_eur: 89900,
  status: "published",
  description: "Unidad con mantenimiento oficial al día.",
};

const ALERTS = [
  {
    public_id: "al000000-0000-4000-8000-000000000001",
    name: "Macan GTS hasta 90.000 €",
    is_active: true,
    criteria_summary_es: "Porsche · Macan · hasta 90.000 €",
    live_matches_count: 4,
    best_match: null,
  },
  {
    public_id: "al000000-0000-4000-8000-000000000002",
    name: "Eléctricos hasta 60.000 €",
    is_active: false,
    criteria_summary_es: "Eléctricos · hasta 60.000 €",
    live_matches_count: 2,
    best_match: null,
  },
];

const PORTFOLIO = {
  saved_count: 1,
  min_price_eur: 89900,
  max_price_eur: 89900,
  min_monthly_from_eur: 990,
  eco_zero_count: 0,
  price_drops_count: 0,
  max_price_drop_eur: 0,
  headline_es: "1 vehículo guardado desde 89.900 €.",
};

function renderPortal() {
  return render(
    <MemoryRouter initialEntries={["/mi-cuenta?tab=guardados"]}>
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
}

describe("Tier 64 — Guardados en 1 petición, alertas en 1 clic y bandeja embebida", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("loads favorites, portfolio summary and saved alerts in a single request", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          user: {
            public_id: "usr-t64",
            email: "compradora@verticemotors.es",
            full_name: "Lucia Compradora",
            role: "user",
            permissions: [],
            mfa_enabled: false,
            seller_type: "private",
            phone: "+34600333444",
          },
        } as never;
      }
      if (path === "/api/v1/favorites/?include_alerts=1") {
        return { results: [LISTING], portfolio_summary: PORTFOLIO, saved_alerts: ALERTS } as never;
      }
      if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
      return {} as never;
    });

    renderPortal();

    expect((await screen.findAllByText("Porsche Macan GTS")).length).toBeGreaterThan(0);
    expect(await screen.findByText("Macan GTS hasta 90.000 €")).toBeInTheDocument();
    expect(screen.getByText("Eléctricos hasta 60.000 €")).toBeInTheDocument();
    expect(screen.getByTestId("vm-favorites-portfolio-summary")).toBeInTheDocument();

    expect(calledPaths.filter((p) => p === "/api/v1/favorites/?include_alerts=1")).toHaveLength(1);
    expect(calledPaths.some((p) => p === "/api/v1/alerts/saved-searches/")).toBe(false);
  });

  it("falls back to the split requests when the favorites payload lacks saved alerts", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          user: {
            public_id: "usr-t64b",
            email: "compradora@verticemotors.es",
            full_name: "Lucia Compradora",
            role: "user",
            permissions: [],
            mfa_enabled: false,
            seller_type: "private",
            phone: "+34600333444",
          },
        } as never;
      }
      if (path === "/api/v1/favorites/?include_alerts=1") {
        return { results: [LISTING], portfolio_summary: PORTFOLIO } as never;
      }
      if (path === "/api/v1/alerts/saved-searches/") return { results: ALERTS } as never;
      if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
      return {} as never;
    });

    renderPortal();

    expect(await screen.findByText("Macan GTS hasta 90.000 €")).toBeInTheDocument();
    expect(calledPaths).toContain("/api/v1/alerts/saved-searches/");
  });

  it("pauses every saved alert in one click with a single bulk request", async () => {
    const calledPaths: string[] = [];
    const bulkBodies: unknown[] = [];
    let allPaused = false;

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, options?: unknown) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          user: {
            public_id: "usr-t64c",
            email: "compradora@verticemotors.es",
            full_name: "Lucia Compradora",
            role: "user",
            permissions: [],
            mfa_enabled: false,
            seller_type: "private",
            phone: "+34600333444",
          },
        } as never;
      }
      if (path === "/api/v1/favorites/?include_alerts=1") {
        return {
          results: [LISTING],
          portfolio_summary: PORTFOLIO,
          saved_alerts: ALERTS.map((alert) => ({ ...alert, is_active: allPaused ? false : alert.is_active })),
        } as never;
      }
      if (path === "/api/v1/alerts/saved-searches/bulk-toggle/") {
        bulkBodies.push((options as { body?: unknown } | undefined)?.body);
        allPaused = true;
        return { is_active: false, updated_count: 2 } as never;
      }
      if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
      return {} as never;
    });

    renderPortal();

    const pauseButton = await screen.findByTestId("btn-pause-all-alerts");
    await userEvent.click(pauseButton);

    await waitFor(() => {
      expect(bulkBodies).toEqual([{ is_active: false }]);
    });
    expect(calledPaths.filter((p) => p === "/api/v1/alerts/saved-searches/bulk-toggle/")).toHaveLength(1);
    expect(
      calledPaths.some((p) => /^\/api\/v1\/alerts\/saved-searches\/(?!bulk-toggle)/.test(p))
    ).toBe(false);
  });
});

const OVERVIEW = {
  inventory: { total: 3, published: 3, pendingModeration: 0, sold: 0, avgPublishedPriceEur: 94900, publishedPortfolioValueEur: 284700, byCategory: [] },
  inquiries: { total: 1, new: 1, answered: 0, responseRatePct: 0, activeSavedSearchAlerts: 3 },
  appointments: { total: 1, pending: 1, confirmed: 0 },
  community: { activeBuyers: 1, activeSellers: 1, openAbuseReports: 0, resolvedAbuseReports: 0 },
  recentActivity: [],
};

const INBOX = {
  inquiries: [
    {
      id: 101,
      listing_title: "Porsche Macan GTS",
      listing_slug: "porsche-macan-gts-t64",
      sender_name: "Lucia Compradora",
      topic: "Disponibilidad",
      status: "new",
      status_label: "Pendiente de respuesta",
      created_at: "2026-11-03T10:00:00Z",
    },
  ],
  appointments: [],
};

function InboxDeepLinkProbe() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid="probe-ribbon-inbox"
      onClick={() => navigate("/panel-admin?tab=analytics&inbox=inquiries")}
    >
      Consultas sin leer
    </button>
  );
}

describe("Tier 64 — Enlace directo a la bandeja desde el ribbon sin petición extra", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("opens the commercial inbox with the overview bundle when already inside the panel", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          user: {
            public_id: "adm-t64",
            email: "admin@verticemotors.es",
            full_name: "Ana Administradora",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["config.view_admin", "moderation.review_listings"],
          },
        } as never;
      }
      if (path.startsWith("/api/v1/admin/analytics/overview/")) {
        // El backend real embebe la bandeja cuando se pide con include_communications=1.
        return (path.includes("include_communications=1")
          ? { ...OVERVIEW, communications: INBOX }
          : OVERVIEW) as never;
      }
      if (path === "/api/v1/admin/operations/communications/") return INBOX as never;
      return { results: [] } as never;
    });

    render(
      <MemoryRouter initialEntries={["/panel-admin?tab=analytics"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <InboxDeepLinkProbe />
              <Routes>
                <Route path="/panel-admin" element={<AdminAnalyticsTab />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(calledPaths.some((p) => p.startsWith("/api/v1/admin/analytics/overview/"))).toBe(true);
    });

    await userEvent.click(screen.getByTestId("probe-ribbon-inbox"));

    expect(await screen.findByText("Lucia Compradora")).toBeInTheDocument();
    expect(
      calledPaths.filter((p) => p === "/api/v1/admin/analytics/overview/?include_communications=1")
    ).toHaveLength(1);
    expect(calledPaths.some((p) => p === "/api/v1/admin/operations/communications/")).toBe(false);
  });
});
