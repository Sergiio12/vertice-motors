import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";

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
  public_id: "aaaaaaaa-1111-4111-8111-111111111111",
  slug: "porsche-macan-gts-t63",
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

const SUMMARY = {
  published_count: 1,
  pending_moderation_count: 0,
  draft_count: 0,
  sold_count: 0,
  favorites_received_count: 1,
  unanswered_inquiries_count: 1,
  action_tips_es: ["Tienes 1 consulta de interesados sin responder."],
};

const VALUATION = {
  public_id: "vvvvvvvv-1111-4111-8111-111111111111",
  category_slug: "coches",
  brand_name: "Porsche",
  model_name: "Macan GTS",
  year: 2023,
  mileage_km: 18400,
  status: "pending",
  status_label: "Pendiente de revisión",
  estimated_min_eur: 81000,
  estimated_ideal_eur: 87000,
  estimated_max_eur: 93000,
  admin_appraised_eur: null,
  admin_notes: "",
};

function renderPortal() {
  return render(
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
}

describe("Tier 63 — Arranque unificado, panel del vendedor en 1 petición y rebaja masiva", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("bootstraps platform config together with catalog metadata in a single request", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/home-curated/") {
        return { faqs: [], featured_vehicles: [], summary: { published_total: 0 } } as never;
      }
      return {} as never;
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <div data-testid="probe">ok</div>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(calledPaths).toContain("/api/v1/config/public/?include_catalog_metadata=1");
    });
    await waitFor(() => {
      expect(screen.getByTestId("probe")).toBeInTheDocument();
    });

    expect(calledPaths.some((p) => p === "/api/v1/config/public/")).toBe(false);
    expect(calledPaths.some((p) => p === "/api/v1/catalog/metadata/")).toBe(false);
    expect(document.documentElement.getAttribute("data-theme")).toBeTruthy();
  });

  it("falls back to the split requests when the bootstrap payload lacks catalog metadata", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG } as never;
      }
      if (path === "/api/v1/config/public/") return PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      return {} as never;
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <div data-testid="probe">ok</div>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(calledPaths).toContain("/api/v1/catalog/metadata/");
    });
    expect(calledPaths).toContain("/api/v1/config/public/?include_catalog_metadata=1");
    expect(calledPaths.some((p) => p === "/api/v1/config/public/")).toBe(false);
  });

  it("hydrates «Mis solicitudes» with one bundled request (listings + summary + valuations)", async () => {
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
            public_id: "usr-t63",
            email: "vendedora@verticemotors.es",
            full_name: "Marta Vendedora",
            role: "user",
            permissions: [],
            mfa_enabled: false,
            seller_type: "private",
            phone: "+34600777888",
          },
        } as never;
      }
      if (path === "/api/v1/seller/listings/?include_summary=1") {
        return { results: [LISTING], summary: SUMMARY, valuations: [VALUATION] } as never;
      }
      if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
      return {} as never;
    });

    renderPortal();

    expect(await screen.findByText("Porsche Macan GTS")).toBeInTheDocument();
    expect(await screen.findByText(/Mis tasaciones solicitadas/i)).toBeInTheDocument();
    expect(screen.getByText(/Tienes 1 consulta de interesados sin responder/i)).toBeInTheDocument();

    expect(calledPaths.filter((p) => p === "/api/v1/seller/listings/?include_summary=1")).toHaveLength(1);
    expect(calledPaths.some((p) => p === "/api/v1/seller/dashboard-summary/")).toBe(false);
    expect(calledPaths.some((p) => p.startsWith("/api/v1/valuations/mine/"))).toBe(false);
    expect(calledPaths.filter((p) => p === "/api/v1/seller/listings/")).toHaveLength(0);
  });

  it("applies a 5 % bulk reprice to the selected listings in one request", async () => {
    const user = userEvent.setup();
    const bulkBodies: { action?: string; discount_pct?: number; public_ids?: string[] }[] = [];
    const second = {
      ...LISTING,
      public_id: "bbbbbbbb-2222-4222-8222-222222222222",
      slug: "bmw-x5-t63",
      title: "BMW X5 xDrive40d",
      brand_slug: "bmw",
      brand_name: "BMW",
      price_eur: 74900,
    };

    vi.spyOn(apiClient, "apiRequest").mockImplementation(
      async (path: string, opts?: { method?: string; body?: unknown }) => {
        if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
          return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
        }
        if (path === "/api/v1/auth/me/") {
          return {
            authenticated: true,
            user: {
              public_id: "usr-t63",
              email: "vendedora@verticemotors.es",
              full_name: "Marta Vendedora",
              role: "user",
              permissions: [],
              mfa_enabled: false,
              seller_type: "private",
            },
          } as never;
        }
        if (path === "/api/v1/seller/listings/?include_summary=1") {
          return { results: [LISTING, second], summary: SUMMARY, valuations: [] } as never;
        }
        if (path === "/api/v1/seller/listings/bulk-transition/" && opts?.method === "POST") {
          bulkBodies.push(opts.body as { action?: string; discount_pct?: number; public_ids?: string[] });
          return { action: "reprice", discount_pct: 5, processed_count: 2, skipped_count: 0, repriced: {} } as never;
        }
        if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
        return {} as never;
      }
    );

    renderPortal();

    const selectBtn = await screen.findByTestId("btn-select-pausable-listings");
    await user.click(selectBtn);
    await waitFor(() => {
      expect(screen.getByTestId("btn-bulk-reprice-5")).toHaveTextContent(/Rebajar 5 % \(2\)/i);
    });

    await user.click(screen.getByTestId("btn-bulk-reprice-5"));

    await waitFor(() => {
      expect(bulkBodies).toHaveLength(1);
    });
    expect(bulkBodies[0].action).toBe("reprice");
    expect(bulkBodies[0].discount_pct).toBe(5);
    expect(bulkBodies[0].public_ids).toHaveLength(2);
    expect(
      await screen.findByText(/Rebaja del 5 % aplicada a 2 anuncio\(s\)/i)
    ).toBeInTheDocument();
  });
});
