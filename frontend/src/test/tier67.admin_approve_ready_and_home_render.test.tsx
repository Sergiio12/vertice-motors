import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import { HomePage } from "../pages/HomePage";

const ADMIN_USER = {
  public_id: "adm-t67",
  email: "admin67@verticemotors.es",
  full_name: "Ana Administradora",
  role_slug: "admin",
  role_name: "Administrador",
  account_status: "active",
  email_verified: true,
  mfa_enabled: true,
  requires_mfa: true,
  permissions: ["moderation.review_listings", "config.view_admin", "security.manage_sessions"],
};

const READY_LISTING = {
  public_id: "lst-ready-67",
  slug: "porsche-macan-gts-t67",
  title: "Porsche Macan GTS",
  brand_name: "Porsche",
  model_name: "Macan GTS",
  status: "pending_moderation",
  status_label: "En revisión",
  category_name: "Coches",
  city: "Madrid",
  province: "Madrid",
  price_eur: 92000,
  year: 2023,
  mileage_km: 18400,
  power_cv: 440,
  fuel_type: "gasolina",
  transmission: "automatico",
  is_featured: false,
  description: "Unidad nacional con libro de mantenimiento sellado y garantía de fábrica restante.",
  cover_image_url: "",
  photo_count: 3,
  seller_badge_es: "Vendedor particular",
  moderation_readiness_es: "Listo para publicar",
  moderation_hints_es: ["3 fotografías verificadas", "Descripción comercial completa"],
  price_triage: { is_anomalous: false, label_es: "Precio en mercado", deviation_pct: 2.1 },
  quick_review_templates_es: ["Ficha revisada."],
};

const BLOCKED_LISTING = {
  ...READY_LISTING,
  public_id: "lst-blocked-67",
  slug: "bmw-m3-t67",
  title: "BMW M3 Competition",
  photo_count: 0,
  moderation_readiness_es: "Revisar fotografías o detalles antes de aprobar",
  price_triage: { is_anomalous: false, label_es: "Precio en mercado", deviation_pct: -4.0 },
};

function mockAdminApi(state: { mutations: Array<{ path: string; body?: unknown }>; published: number }) {
  vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: unknown) => {
    const options = opts as { method?: string; body?: unknown } | undefined;
    if (options?.method && options.method !== "GET") {
      state.mutations.push({ path, body: options.body });
    }
    if (path.startsWith("/api/v1/config/public/")) {
      return {
        version: 1,
        isPreview: false,
        sections: {
          visual_identity: { brand_name: "VÉRTICE Motors", brand_monogram: "VM", theme_mode: "dark" },
        },
      } as never;
    }
    if (path.startsWith("/api/v1/catalog/metadata/")) {
      return { categories: [], brands: [], models: [], dynamicAttributes: [] } as never;
    }
    if (path.startsWith("/api/v1/auth/me/")) {
      return {
        authenticated: true,
        mfaSatisfied: true,
        reauthenticatedRecently: true,
        reauthRemainingSeconds: 420,
        user: ADMIN_USER,
      } as never;
    }
    if (path === "/api/v1/admin/moderation/listings/approve-ready/") {
      state.published = 1;
      return { processed_count: 1, skipped_count: 1, processed_ids: ["lst-ready-67"], pending_remaining: 1 } as never;
    }
    if (path.startsWith("/api/v1/admin/moderation/listings/")) {
      const results = state.published > 0 ? [BLOCKED_LISTING] : [READY_LISTING, BLOCKED_LISTING];
      return {
        counts: { pending_moderation: state.published > 0 ? 1 : 2, published: state.published, draft: 0, sold: 0, rejected: 0 },
        results,
        triage_summary: {
          visible_count: results.length,
          ready_to_publish_count: state.published > 0 ? 0 : 1,
          needs_attention_count: 1,
          price_anomaly_count: 0,
          featured_count: 0,
        },
      } as never;
    }
    if (path.startsWith("/api/v1/admin/status-ribbon/")) return { functional: {} } as never;
    return { results: [], roles: [] } as never;
  });
}

function renderAdmin() {
  return render(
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
}

// --- Instrumentación del re-render de tarjetas en la portada ---
const vehicleCardRenders = vi.hoisted(() => ({ count: 0 }));

// El componente real está envuelto en React.memo: el mock replica esa memoización para
// comprobar que sus props (vehículo y manejador) conservan la identidad entre renders.
vi.mock("../components/VehicleCard", async () => {
  const React = await import("react");
  const MemoCard = React.memo((props: { vehicle: { title: string } }) => {
    vehicleCardRenders.count += 1;
    return <article data-testid="vehicle-card-mock">{props.vehicle.title}</article>;
  });
  return { VehicleCard: MemoCard };
});

const CURATED = {
  faqs: [],
  summary: { published_total: 4, dgt_eco_zero_count: 1, min_monthly_from_eur: 990 },
  featured_vehicles: [
    { public_id: "v1", slug: "a", title: "Porsche Macan GTS", year: 2023, price_eur: 89900, status: "published" },
    { public_id: "v2", slug: "b", title: "BMW X5 xDrive40d", year: 2023, price_eur: 74900, status: "published" },
  ],
  latest_arrivals: [],
  exclusive_opportunities: [],
  sports_vehicles: [],
  premium_suvs: [],
  executive_sedans: [],
  hybrid_electric_vehicles: [],
  most_searched_brands: [],
};

class FlipIntersectionObserver {
  static instances: FlipIntersectionObserver[] = [];
  callback: IntersectionObserverCallback;
  elements: Element[] = [];
  constructor(cb: IntersectionObserverCallback) {
    this.callback = cb;
    FlipIntersectionObserver.instances.push(this);
  }
  observe(el: Element) {
    this.elements.push(el);
  }
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  emit(isIntersecting: boolean) {
    this.callback(
      this.elements.map(
        (target) => ({ target, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 }) as IntersectionObserverEntry
      ),
      this as unknown as IntersectionObserver
    );
  }
}

describe("Tier 67 — Publicación en 1 clic de fichas completas y tarjetas sin re-render", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
    vehicleCardRenders.count = 0;
    FlipIntersectionObserver.instances = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("publishes every complete listing with one admin click and refreshes the triage", async () => {
    const state = { mutations: [] as Array<{ path: string; body?: unknown }>, published: 0 };
    mockAdminApi(state);
    renderAdmin();

    const button = await screen.findByTestId("btn-approve-all-ready");
    expect(button).toHaveTextContent("Aprobar listos (1)");

    fireEvent.click(button);

    await waitFor(() => {
      expect(
        state.mutations.some((m) => m.path === "/api/v1/admin/moderation/listings/approve-ready/")
      ).toBe(true);
    });
    // Un único envío en lote: nunca un PATCH por anuncio.
    expect(
      state.mutations.filter((m) => m.path.includes("/approve-ready/"))
    ).toHaveLength(1);
    expect(
      state.mutations.some((m) => /\/admin\/moderation\/listings\/[0-9a-f-]{8,}\/decision\//.test(m.path))
    ).toBe(false);
    expect(await screen.findByText(/1 anuncio\(s\) completos publicados en 1 clic/i)).toBeInTheDocument();
    // Tras refrescar, ya no queda nada listo: el botón desaparece de la banda de triaje.
    await waitFor(() => {
      expect(screen.queryByTestId("btn-approve-all-ready")).not.toBeInTheDocument();
    });
  });

  it("does not re-render memoized vehicle cards when the hero carousel advances", async () => {
    const originalIO = globalThis.IntersectionObserver;
    // @ts-expect-error stub de test
    globalThis.IntersectionObserver = FlipIntersectionObserver;
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/config/public/")) {
        return {
          version: 1,
          isPreview: false,
          sections: {
            visual_identity: {
              brand_name: "VÉRTICE Motors",
              brand_tagline: "Alta gama verificada",
              brand_monogram: "VM",
              theme_mode: "dark",
            },
            modules_features: { financing_simulator: true, featured_vehicles: true, seller_contact: true },
          },
        } as never;
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] } as never;
      }
      if (path.startsWith("/api/v1/auth/me/")) return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/home-curated/") return CURATED as never;
      return { results: [] } as never;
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

    await waitFor(() => {
      expect(screen.getAllByTestId("vehicle-card-mock").length).toBeGreaterThan(0);
    });
    const rendersAfterMount = vehicleCardRenders.count;
    expect(rendersAfterMount).toBeGreaterThan(0);

    const hero = screen.getByTestId("vm-hero-stage");
    const observer = FlipIntersectionObserver.instances.find((inst) => inst.elements.includes(hero));
    expect(observer).toBeTruthy();

    // El carrusel avanza (portada visible) ⇒ la página se re-renderiza, pero las tarjetas memoizadas no.
    await act(async () => {
      observer?.emit(true);
      await vi.advanceTimersByTimeAsync(6000);
    });
    await waitFor(() => {
      expect(vehicleCardRenders.count).toBe(rendersAfterMount);
    });

    // Escribir en el buscador rápido tampoco debe re-renderizar las tarjetas.
    const searchInput = screen.getByLabelText(/Marca, modelo o versión/i);
    await act(async () => {
      fireEvent.change(searchInput, { target: { value: "macan" } });
    });
    await waitFor(() => {
      expect(vehicleCardRenders.count).toBe(rendersAfterMount);
    });

    globalThis.IntersectionObserver = originalIO;
  });
});
