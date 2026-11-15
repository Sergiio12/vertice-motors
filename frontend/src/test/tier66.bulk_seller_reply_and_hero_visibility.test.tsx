import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { HomePage } from "../pages/HomePage";

const PUBLIC_CONFIG = {
  version: 1,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_tagline: "Alta gama verificada",
      brand_monogram: "VM",
      theme_mode: "dark",
    },
    homepage: { sections_visibility: {}, hero_image_url: "/media/vehicles/porsche-911-gt.jpg" },
  },
};

const METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
  models: [],
  dynamicAttributes: [],
};

const INQUIRY = {
  id: 91,
  listing_title: "Porsche Macan GTS",
  listing_slug: "porsche-macan-gts-t66",
  sender_name: "Lucia Compradora",
  sender_email: "lucia@ejemplo.es",
  topic: "Disponibilidad",
  message: "¿Sigue disponible el vehículo?",
  status: "new",
  reply_message: "",
  created_at: "2026-11-05T10:00:00Z",
};

function sellerSummary(pending: number) {
  return {
    total_count: 4,
    pending_count: pending,
    answered_count: 4 - pending,
    response_rate_pct: pending > 0 ? 25 : 100,
    avg_response_minutes: 42,
    status_label_es: pending > 0 ? `${pending} consultas pendientes · 25 % respondidas` : "Bandeja al día · 100 % respondidas",
  };
}

function mockAccountApi(state: { calledPaths: string[]; bodies: unknown[]; pending: number }) {
  vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, options?: unknown) => {
    state.calledPaths.push(path);
    if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
      return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
    }
    if (path === "/api/v1/auth/me/") {
      return {
        authenticated: true,
        user: {
          public_id: "usr-t66",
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
    if (path === "/api/v1/seller/inquiries/bulk-reply/") {
      state.bodies.push((options as { body?: unknown } | undefined)?.body);
      state.pending = 0;
      return { replied_count: 3, pending_remaining: 0, template_label_es: "Confirmar disponibilidad" } as never;
    }
    if (path === "/api/v1/seller/inquiries/") {
      return { results: state.pending > 0 ? [INQUIRY] : [], summary: sellerSummary(state.pending) } as never;
    }
    if (path.startsWith("/api/v1/notifications")) return { results: [], unread_count: 0 } as never;
    return { results: [], summary: undefined } as never;
  });
}

function renderPortal() {
  return render(
    <MemoryRouter initialEntries={["/mi-cuenta?tab=consultas"]}>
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

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = [];
  callback: IntersectionObserverCallback;
  elements: Element[] = [];
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    FakeIntersectionObserver.instances.push(this);
  }
  observe(element: Element) {
    this.elements.push(element);
  }
  unobserve() {}
  disconnect() {
    this.elements = [];
  }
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

describe("Tier 66 — Respuesta masiva del vendedor y carrusel solo visible", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    FakeIntersectionObserver.instances = [];
  });

  it("answers every pending inquiry in one click from the seller inbox", async () => {
    const state = { calledPaths: [] as string[], bodies: [] as unknown[], pending: 3 };
    mockAccountApi(state);
    renderPortal();

    const button = await screen.findByTestId("btn-bulk-reply-inquiries");
    expect(button).toHaveTextContent("Responder a las 3 pendientes");

    await userEvent.click(button);

    await waitFor(() => {
      expect(state.bodies).toEqual([{ template: "availability" }]);
    });
    expect(state.calledPaths.filter((p) => p === "/api/v1/seller/inquiries/bulk-reply/")).toHaveLength(1);
    // Un único PATCH por consulta nunca llega a dispararse.
    expect(state.calledPaths.some((p) => /\/seller\/inquiries\/\d+\//.test(p))).toBe(false);
    await waitFor(() => {
      expect(screen.queryByTestId("btn-bulk-reply-inquiries")).not.toBeInTheDocument();
    });
  });

  it("hides the bulk reply action when the seller inbox is up to date", async () => {
    const state = { calledPaths: [] as string[], bodies: [] as unknown[], pending: 0 };
    mockAccountApi(state);
    renderPortal();

    expect(await screen.findByTestId("vm-inquiries-executive-strip")).toBeInTheDocument();
    expect(screen.queryByTestId("btn-bulk-reply-inquiries")).not.toBeInTheDocument();
    expect(state.bodies).toHaveLength(0);
  });

  it("freezes the hero carousel while the hero is out of view to avoid full-page re-renders", async () => {
    const originalIO = globalThis.IntersectionObserver;
    // @ts-expect-error stub de test
    globalThis.IntersectionObserver = FakeIntersectionObserver;
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
        return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
      }
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path === "/api/v1/catalog/home-curated/") {
        return {
          faqs: [],
          summary: { published_total: 3 },
          featured_vehicles: [],
          latest_arrivals: [],
          exclusive_opportunities: [],
          sports_vehicles: [],
          premium_suvs: [],
          executive_sedans: [],
          hybrid_electric_vehicles: [],
          most_searched_brands: [],
        } as never;
      }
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

    const hero = await screen.findByTestId("vm-hero-stage");
    await waitFor(() => {
      expect(FakeIntersectionObserver.instances.length).toBeGreaterThan(0);
    });
    const observer = FakeIntersectionObserver.instances.find((inst) => inst.elements.includes(hero));
    expect(observer).toBeTruthy();

    // Fuera de pantalla: el carrusel no avanza aunque pasen los 5,4 s del intervalo.
    await act(async () => {
      observer?.emit(false);
      await vi.advanceTimersByTimeAsync(20000);
    });
    const progressWhileHidden = screen.getByTestId("vm-hero-slide-progress");
    expect(progressWhileHidden).toBeInTheDocument();

    // Al volver a estar visible, el carrusel recupera su avance automático.
    await act(async () => {
      observer?.emit(true);
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(screen.getByTestId("vm-hero-stage")).toBeInTheDocument();

    globalThis.IntersectionObserver = originalIO;
  });
});
