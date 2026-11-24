import { Suspense, lazy } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";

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

const PUBLIC_CONFIG = {
  version: 1,
  sections: {
    visual_identity: { brand_name: "VÉRTICE Motors", brand_tagline: "Alta gama verificada" },
    // El bloque de preguntas frecuentes se declara visible a propósito: la prueba
    // verifica que sus datos viajan dentro del payload curado de la portada.
    homepage: { sections_visibility: { hero: true, faq_section: true } },
  },
};

const METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [
    { id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] },
    { id: 2, slug: "bmw", name: "BMW", category_slugs: ["coches"] },
  ],
  models: [],
  dynamicAttributes: [],
};

const VEHICLE = {
  public_id: "11111111-1111-4111-8111-111111111111",
  slug: "porsche-taycan-gts-t62",
  title: "Porsche Taycan GTS",
  category_slug: "coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Taycan GTS",
  year: 2024,
  mileage_km: 9200,
  power_cv: 598,
  fuel_type: "electrico",
  transmission: "automatico",
  city: "Madrid",
  province: "Madrid",
  price_eur: 139500,
  status: "published",
  description: "Unidad nacional con historial verificado.",
  primary_image: "/media/vehicles/taycan.jpg",
  is_favorited: false,
};

const SIMILAR_VEHICLE = {
  ...VEHICLE,
  public_id: "22222222-2222-4222-8222-222222222222",
  slug: "bmw-i5-m60-t62",
  title: "BMW i5 M60 xDrive",
  brand_slug: "bmw",
  brand_name: "BMW",
  model_name: "i5 M60",
  price_eur: 114900,
};

const CURATED = {
  faqs: [
    {
      id: 1,
      question: "¿Cómo se verifica el historial del vehículo?",
      answer: "Contrastamos ITV, librillo de mantenimiento y titularidad antes de publicar.",
      category: "compras",
      display_order: 1,
      is_visible: true,
    },
  ],
  summary: {
    published_total: 12,
    dgt_eco_zero_count: 4,
    min_monthly_from_eur: 420,
    brands_active_count: 3,
  },
  featured_vehicles: [VEHICLE],
  latest_arrivals: [VEHICLE],
  exclusive_opportunities: [VEHICLE],
  most_searched_brands: [
    { slug: "porsche", name: "Porsche", country_origin: "Alemania", published_count: 4, min_price_eur: 89000 },
  ],
  sports_vehicles: [VEHICLE],
  premium_suvs: [VEHICLE],
  executive_sedans: [VEHICLE],
  hybrid_electric_vehicles: [VEHICLE],
  editorial_selection: null,
  price_drop_highlights: [],
};

describe("Tier 62 — Bootstrap de página en una sola petición y acciones masivas del vendedor", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("hydrates the home page with a single curated request carrying the FAQs", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/") return PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/home-curated/") return CURATED as never;
      if (path === "/api/v1/catalog/pulse/") return { price_drop_highlights: [] } as never;
      return {} as never;
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/" element={<HomePage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/¿Cómo se verifica el historial del vehículo\?/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Contrastamos ITV, librillo de mantenimiento y titularidad antes de publicar\./i)
    ).toBeInTheDocument();

    expect(calledPaths).toContain("/api/v1/catalog/home-curated/");
    expect(calledPaths.filter((p) => p === "/api/v1/catalog/home-curated/")).toHaveLength(1);
    expect(calledPaths.some((p) => p.startsWith("/api/v1/cms/faqs/"))).toBe(false);
  });

  it("requests the catalog with include_pulse=1 and renders recent drops without a second round trip", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/") return PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path.startsWith("/api/v1/catalog/listings/?")) {
        return {
          count: 1,
          current_page: 1,
          total_pages: 1,
          page_size: 12,
          next: null,
          previous: null,
          results: [VEHICLE],
          facets: {},
          pulse: {
            published_total: 12,
            dgt_eco_zero_count: 4,
            min_monthly_from_eur: 420,
            recent_price_drops_count: 1,
            price_drop_highlights: [
              {
                slug: VEHICLE.slug,
                title: VEHICLE.title,
                brand_name: VEHICLE.brand_name,
                previous_price_eur: 145000,
                new_price_eur: 139500,
                drop_eur: 5500,
              },
            ],
            categories_summary: [],
          },
        } as never;
      }
      return {} as never;
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/catalogo" element={<CatalogPage />} />
              </Routes>
              <CompareModalMount />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Rebajas recientes verificadas:/i)).toBeInTheDocument();
    const listingsCall = calledPaths.find((p) => p.startsWith("/api/v1/catalog/listings/?"));
    expect(listingsCall).toBeTruthy();
    expect(listingsCall).toContain("include_pulse=1");
    expect(calledPaths.some((p) => p === "/api/v1/catalog/pulse/")).toBe(false);
    expect(container.querySelectorAll(".vm-catalog-grid, [data-testid='vm-catalog-grid']").length).toBeGreaterThan(0);
  });

  it("renders bundled similar vehicles from the vehicle detail payload without calling /similar/", async () => {
    const calledPaths: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      calledPaths.push(path);
      if (path === "/api/v1/config/public/") return PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === `/api/v1/catalog/listings/${VEHICLE.slug}/`) {
        return {
          ...VEHICLE,
          images: [{ id: 1, image_url: "/media/vehicles/taycan.jpg", is_primary: true }],
          price_history: [],
          similar: {
            results: [
              {
                ...SIMILAR_VEHICLE,
                affinity_reason_es: "Misma carrocería y rango de precio",
                comparison_delta: {
                  price_diff_eur: -24600,
                  monthly_diff_eur: -180,
                  delta_badge_es: "24.600 € menos que esta unidad",
                },
              },
            ],
          },
        } as never;
      }
      return {} as never;
    });

    render(
      <MemoryRouter initialEntries={[`/vehiculo/${VEHICLE.slug}`]}>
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

    expect(await screen.findByText("BMW i5 M60 xDrive")).toBeInTheDocument();
    expect(calledPaths).toContain(`/api/v1/catalog/listings/${VEHICLE.slug}/`);
    expect(calledPaths.some((p) => p.endsWith("/similar/"))).toBe(false);
  });

  it("pauses several own listings in a single request from the bulk action bar", async () => {
    const user = userEvent.setup();
    const bulkRequests: { path: string; body: unknown }[] = [];
    const listings = [
      { ...VEHICLE, public_id: "aaaaaaaa-1111-4111-8111-111111111111", title: "Porsche Taycan GTS", status: "published" },
      {
        ...VEHICLE,
        public_id: "bbbbbbbb-2222-4222-8222-222222222222",
        slug: "bmw-x5-t62",
        title: "BMW X5 xDrive40d",
        status: "published",
      },
    ];

    vi.spyOn(apiClient, "apiRequest").mockImplementation(
      async (path: string, opts?: { method?: string; body?: unknown }) => {
        if (path === "/api/v1/config/public/") return PUBLIC_CONFIG as never;
        if (path === "/api/v1/catalog/metadata/") return METADATA as never;
        if (path === "/api/v1/auth/me/") {
          return {
            authenticated: true,
            user: {
              public_id: "usr-t62",
              email: "vendedora@verticemotors.es",
              full_name: "Marta Vendedora",
              role: "user",
              permissions: [],
              mfa_enabled: false,
              seller_type: "private",
              phone: "+34600555666",
            },
          } as never;
        }
        if (path === "/api/v1/seller/listings/" && (!opts?.method || opts.method === "GET")) {
          return { results: listings } as never;
        }
        if (path === "/api/v1/seller/listings/bulk-transition/" && opts?.method === "POST") {
          bulkRequests.push({ path, body: opts.body });
          return { action: "pause", processed_count: 2, skipped_count: 0, statuses: {} } as never;
        }
        if (path.startsWith("/api/v1/seller/dashboard-summary/")) {
          return {
            published_count: 2,
            pending_moderation_count: 0,
            draft_count: 0,
            sold_count: 0,
            favorites_received_count: 0,
            unanswered_inquiries_count: 0,
            action_tips_es: [],
          } as never;
        }
        if (path.startsWith("/api/v1/valuations/mine/")) return { results: [] } as never;
        if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
        return {} as never;
      }
    );

    render(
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

    const selectBtn = await screen.findByTestId("btn-select-pausable-listings");
    expect(selectBtn).toHaveTextContent(/Seleccionar publicados \(2\)/i);

    await user.click(selectBtn);
    await waitFor(() => {
      expect(screen.getByTestId("btn-bulk-pause-listings")).toHaveTextContent(/Pausar seleccionados \(2\)/i);
    });

    await user.click(screen.getByTestId("btn-bulk-pause-listings"));

    await waitFor(() => {
      expect(bulkRequests).toHaveLength(1);
    });
    const payload = bulkRequests[0].body as { public_ids: string[]; action: string };
    expect(payload.action).toBe("pause");
    expect(payload.public_ids).toHaveLength(2);
    expect(await screen.findByText(/2 anuncio\(s\) pausados en una sola operación/i)).toBeInTheDocument();
  });
});
