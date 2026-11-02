import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { CatalogPage } from "../pages/CatalogPage";
import { CompareComparisonSurface } from "../components/CompareModal";
import React, { useEffect } from "react";

const SAMPLE_CAR_A = {
  public_id: "pub-car-a-t39",
  slug: "bmw-m340i-touring-2023",
  title: "BMW M340i xDrive Touring",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "bmw",
  brand_name: "BMW",
  model_name: "M340i",
  year: 2023,
  mileage_km: 19500,
  power_cv: 374,
  fuel_type: "hibrido" as const,
  transmission: "automatico" as const,
  price_eur: 50000,
  monthly_from_eur: 534,
  province: "Madrid",
  city: "Madrid",
  status: "published" as const,
  published_at: "2026-10-15T10:00:00Z",
  is_featured: true,
  is_favorited: false,
  environmental_badge: {
    code: "ECO",
    label: "Etiqueta ECO",
    zbe_summary: "Acceso autorizado a ZBE con bonificación municipal.",
  },
  price_indicator: {
    tier: "good_price",
    label: "Buen precio",
    reference_eur: 52900,
    deviation_pct: -5.5,
    explanation_es: "Por debajo de la media de berlinas familiares equivalentes.",
  },
  primary_image: "/media/vehicles/taycan-performance.jpg",
  images: [
    {
      id: 1,
      image_url: "/media/vehicles/taycan-performance.jpg",
      alt_text: "BMW M340i",
      width: 1200,
      height: 800,
      display_order: 0,
    },
  ],
  fuel_type_label: "Híbrido",
  transmission_label: "Automático",
  color: "Negro Metalizado",
  seller_name: "Carlos V.",
  dynamic_attributes: {},
  commercial_tags: ["Libro mantenimiento oficial"],
  description: "Unidad nacional impecable con revisiones oficiales.",
};

const SAMPLE_CAR_B = {
  ...SAMPLE_CAR_A,
  public_id: "pub-car-b-t39",
  slug: "porsche-taycan-4s-2024",
  title: "Porsche Taycan 4S Performance",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "Taycan 4S",
  year: 2023, // Mismo año para verificar filtro "Solo diferencias"
  mileage_km: 11200,
  power_cv: 571,
  price_eur: 92000,
  monthly_from_eur: 982,
};

function installMockFetch(authenticatedUser = false) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes("/api/v1/security/channel/handshake/")) {
      return new Response(JSON.stringify({ mode: "plaintext_fallback" }), { status: 404 });
    }
    if (url.includes("/api/v1/auth/me/")) {
      if (!authenticatedUser) {
        return new Response(JSON.stringify({ authenticated: false, user: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-t39",
          user: {
            public_id: "usr-t39",
            email: "clara@vertice.es",
            full_name: "Clara Vendedora",
            role: "user",
            role_label: "Usuario",
            permissions: [],
            mfa_enabled: false,
            city: "Madrid",
            phone: "+34 600 111 222",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/v1/config/public/")) {
      return new Response(
        JSON.stringify({
          version: 1,
          sections: {
            modules_features: {
              catalog_public: true,
              favorites: true,
              vehicle_comparison: true,
              financing_simulator: true,
              transfer_cost_calculator: true,
              seller_contact: true,
              appointment_booking: true,
              user_registration: true,
              user_listing_publication: true,
              featured_vehicles: true,
            },
            forms_workflows: {
              contact_topics: ["Información general", "Propuesta económica de compra"],
              listing_min_description_chars: 20,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/v1/catalog/metadata/")) {
      return new Response(
        JSON.stringify({
          categories: [
            { id: 1, slug: "coches", name: "Coches" },
            { id: 2, slug: "motos", name: "Motocicletas" },
          ],
          brands: [
            { id: 1, slug: "bmw", name: "BMW", category_slugs: ["coches", "motos"] },
            { id: 2, slug: "porsche", name: "Porsche", category_slugs: ["coches"] },
          ],
          models: [],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/offer-preview/") && init?.method === "POST") {
      return new Response(
        JSON.stringify({
          listed_price_eur: 50000,
          offered_price_eur: 48000,
          delta_eur: -2000,
          discount_pct: 4.0,
          acceptability_tier: "strong_offer",
          acceptability_label_es: "Propuesta razonable (-4,0 %)",
          explanation_es: "Se sitúa dentro del margen habitual de negociación respetuosa.",
          region: "Madrid",
          transfer_taxes_and_fees_eur: 1976,
          turnkey_total_eur: 49976,
          estimated_monthly_60m_eur: 774,
          suggested_topic_es: "Propuesta económica de compra",
          courteous_message_es:
            "Hola, estoy interesado en el BMW M340i xDrive Touring y me gustaría trasladar una propuesta formal de 48.000 € con pago al contado en un plazo aproximado de 5 días.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/v1/catalog/listings/bmw-m340i-touring-2023/similar/")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/v1/catalog/listings/bmw-m340i-touring-2023/")) {
      return new Response(JSON.stringify(SAMPLE_CAR_A), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/v1/catalog/listings/")) {
      return new Response(
        JSON.stringify({
          count: 2,
          total_pages: 1,
          results: [SAMPLE_CAR_A, SAMPLE_CAR_B],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/v1/catalog/compare/")) {
      return new Response(
        JSON.stringify({
          vehicles: [SAMPLE_CAR_A, SAMPLE_CAR_B],
          highlights: {
            best_price_public_id: SAMPLE_CAR_A.public_id,
            verdict_es: "BMW destaca en coste contenido y Porsche en potencia.",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/api/v1/seller/listings/")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/api/v1/seller/dashboard-summary/")) {
      return new Response(
        JSON.stringify({
          published_count: 0,
          pending_count: 0,
          sold_count: 0,
          total_views: 0,
          inquiries_total: 0,
          appointments_pending: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ results: [] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

describe("Tier 39 — Purchase Offer Studio, Live Seller Card Preview, Catalog View Mode & Compare Diff", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("evaluates a formal purchase offer on the server and fills a courteous proposal into the inquiry form", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/bmw-m340i-touring-2023"]}>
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

    expect(await screen.findByRole("heading", { level: 1, name: /BMW M340i xDrive Touring/i })).toBeInTheDocument();

    const openOfferBtn = screen.getByRole("button", { name: /Preparar propuesta económica/i });
    await user.click(openOfferBtn);

    const amountInput = screen.getByLabelText(/Importe propuesto/i);
    await user.clear(amountInput);
    await user.type(amountInput, "48000");

    await user.click(screen.getByRole("button", { name: /Evaluar propuesta en servidor/i }));

    expect(await screen.findByText(/Propuesta razonable \(-4,0 %\)/i)).toBeInTheDocument();
    expect(screen.getByText(/49\.976/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Rellenar consulta con esta propuesta/i }));

    const msgTextarea = screen.getByLabelText(/Mensaje/i) as HTMLTextAreaElement;
    expect(msgTextarea.value).toContain("48.000 €");

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("renders a live showroom card preview & readiness bar in AccountPortalPage (?tab=publish)", async () => {
    installMockFetch(true);
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=publish"]}>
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

    const previewBox = await screen.findByTestId("vm-publish-live-preview");
    expect(previewBox).toBeInTheDocument();
    expect(screen.getByTestId("vm-publish-readiness-bar")).toBeInTheDocument();

    const modelInput = screen.getByLabelText(/^Modelo$/i);
    await user.clear(modelInput);
    await user.type(modelInput, "M3 Touring Competition");

    expect(within(previewBox).getByText(/M3 Touring Competition/i)).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });

  it("supports compact panoramic view in CatalogPage and 'Solo diferencias' filter in CompareComparisonSurface", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const SeedCompareHelper: React.FC = () => {
      const { toggleCompare, compared } = useCompare();
      useEffect(() => {
        if (compared.length === 0) {
          toggleCompare(SAMPLE_CAR_A);
          toggleCompare(SAMPLE_CAR_B);
        }
      }, [compared.length, toggleCompare]);
      return <CompareComparisonSurface embeddedInPage />;
    };

    const { unmount } = render(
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

    const viewToggle = await screen.findByTestId("vm-catalog-view-toggle");
    const compactBtn = within(viewToggle).getByRole("button", { name: /Vista compacta/i });
    await user.click(compactBtn);
    expect(compactBtn).toHaveAttribute("aria-pressed", "true");
    unmount();

    const { container } = render(
      <MemoryRouter initialEntries={["/comparar"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <SeedCompareHelper />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Porsche Taycan 4S/i)).toBeInTheDocument();
    // Ambos vehículos son del año 2023; al activar "Solo diferencias", la fila "Año" se oculta
    expect(screen.getByText("Año")).toBeInTheDocument();
    const diffBtn = screen.getByRole("button", { name: /Solo diferencias/i });
    await user.click(diffBtn);
    expect(screen.queryByText("Año")).not.toBeInTheDocument();
    expect(screen.getByText("Potencia")).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toHaveLength(0);
  });
});
