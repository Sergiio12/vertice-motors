import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AuthPage } from "../pages/AuthPage";

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

const SAMPLE_LISTING = {
  public_id: "pub-911-gts-t38",
  slug: "porsche-911-carrera-gts-t38",
  title: "Porsche 911 Carrera GTS Coupé",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911 Carrera GTS",
  year: 2024,
  price_eur: 164900,
  previous_price_eur: 169900,
  mileage_km: 6800,
  fuel_type: "gasolina",
  transmission: "automatico",
  power_cv: 480,
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  is_featured: true,
  status: "published" as const,
  published_at: "2026-10-28T10:00:00Z",
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  image_count: 6,
  monthly_from_eur: 1890,
  environmental_badge: {
    code: "C",
    label: "Distintivo ambiental C",
    zbe_summary: "Acceso general permitido en ZBE",
  },
  price_indicator: {
    tier: "good_price" as const,
    label: "Buen precio",
    delta_pct: -3.2,
    reference_eur: 170300,
    explanation_es: "Situado un 3,2 % por debajo de la media del segmento deportivo.",
  },
  description: "Unidad nacional con historial oficial completo y configuración deportiva.",
  dynamic_attributes: { traccion: "Trasera", plazas: 4 },
  commercial_tags: ["Historial verificado", "Entrega inmediata"],
  images: [
    {
      id: 1,
      image_url: "/media/vehicles/porsche-911-gt.jpg",
      alt_text: "Porsche 911 Carrera GTS frontal",
      is_primary: true,
      sort_order: 0,
    },
    {
      id: 2,
      image_url: "/media/vehicles/porsche-911-rear.jpg",
      alt_text: "Porsche 911 Carrera GTS trasera",
      is_primary: false,
      sort_order: 1,
    },
  ],
  price_history: [],
  seller: {
    display_name: "Especialista Madrid Norte",
    seller_type: "professional",
  },
};

describe("Tier 38 — Complete UI Facelift, Architectural Elegance & Choreographed Motion", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders the choreographed HomePage hero stage, live telemetry strip, sculpted segment portals & animated valuation gauge with 0 axe violations", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({ version: 1, isPreview: false, sections: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(
          JSON.stringify({
            categories: [
              { slug: "coches", name: "Coches" },
              { slug: "motos", name: "Motos" },
            ],
            brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
            dynamic_attributes: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/home-curated/")) {
        return new Response(
          JSON.stringify({
            summary: {
              published_total: 18,
              dgt_eco_zero_count: 11,
              min_monthly_from_eur: 245,
              brands_active_count: 7,
            },
            featured_vehicles: [SAMPLE_LISTING],
            latest_arrivals: [SAMPLE_LISTING],
            exclusive_opportunities: [],
            sports_vehicles: [SAMPLE_LISTING],
            hybrid_electric_vehicles: [],
            most_searched_brands: [
              {
                slug: "porsche",
                name: "Porsche",
                published_count: 4,
                min_price_eur: 89500,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(
          JSON.stringify({ count: 18, next: null, previous: null, results: [SAMPLE_LISTING] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/valuation-estimate/") && method === "POST") {
        return new Response(
          JSON.stringify({
            min_recommended_eur: 84000,
            ideal_recommended_eur: 91500,
            max_recommended_eur: 97000,
            suggested_title: "Porsche Macan S 2023",
            explanation_es: "Horquilla calculada en servidor según depreciación y kilometraje.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = render(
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

    // Hero stage with choreographed entrance & live telemetry strip
    const heroStage = await screen.findByTestId("vm-hero-stage");
    expect(heroStage).toBeInTheDocument();
    expect(await within(heroStage).findByText(/18 unidades verificadas/i)).toBeInTheDocument();

    // Sculpted segment portals
    const segmentPortals = container.querySelectorAll(".vm-segment-portal");
    expect(segmentPortals.length).toBeGreaterThanOrEqual(2);

    // Valuation studio renders visual range gauge upon calculation
    await user.click(screen.getByRole("button", { name: /Calcular tasación orientativa/i }));
    expect(await screen.findByTestId("vm-valuation-range-gauge")).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("renders intuitive quick-glance spec strip on VehicleDetailPage and quick mode tabs on AuthPage with 0 axe violations", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({ version: 1, isPreview: false, sections: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(
          JSON.stringify({ categories: [], brands: [], dynamic_attributes: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-t38/similar/")) {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-t38/")) {
        return new Response(JSON.stringify(SAMPLE_LISTING), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const detailRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-carrera-gts-t38"]}>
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

    const specStrip = await screen.findByTestId("vm-detail-quick-specs");
    expect(within(specStrip).getByText("2024")).toBeInTheDocument();
    expect(within(specStrip).getByText(/480 CV/i)).toBeInTheDocument();
    await expectZeroAxeViolations(detailRender.container);
    detailRender.unmount();

    const authRender = render(
      <MemoryRouter initialEntries={["/acceso"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AuthPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const modeSwitch = await screen.findByTestId("vm-auth-mode-tabs");
    await user.click(within(modeSwitch).getByRole("button", { name: /Crear cuenta/i }));
    expect(await screen.findByRole("button", { name: /Completar registro/i })).toBeInTheDocument();
    await expectZeroAxeViolations(authRender.container);
  });
});
