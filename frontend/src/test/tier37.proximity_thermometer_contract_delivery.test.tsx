import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import type { VehicleListing } from "../types/domain";

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

const PORSCHE_GT_UNIT: VehicleListing = {
  public_id: "77777777-2222-3333-4444-555555555555",
  slug: "porsche-911-carrera-s-pdk",
  title: "Porsche 911 Carrera S PDK",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911 Carrera S",
  category_slug: "coches",
  category_name: "Coches",
  condition_label: "Seminuevo",
  year: 2023,
  mileage_km: 14200,
  power_cv: 450,
  fuel_type: "gasolina",
  transmission: "automatico",
  consumption_label_es: "10,2 l/100 km",
  price_eur: 139500,
  monthly_from_eur: 1850,
  price_indicator: {
    tier: "good_price",
    label: "Buen precio",
    reference_eur: 146800,
    deviation_pct: -5.0,
    explanation_es: "Importe competitivo (un 5,0 % inferior a la media estimada de su segmento).",
  },
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  distance_km_from_origin: 255,
  status: "published",
  is_featured: true,
  is_favorited: false,
  primary_image: "https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=900",
  image_count: 4,
  commercial_tags: ["Libro oficial"],
  dynamic_attributes: { carroceria: "Coupé" },
  environmental_badge: { code: "C", label: "DGT C", zbe_summary: "Acceso ZBE permitido" },
  published_at: "2026-10-25T10:00:00Z",
};

describe("Tier 37 — Proximity Discovery, Market Price Thermometer, Delivery Logistics & Bilateral Contract Studio", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    document.body.style.overflow = "";
  });

  it("surfaces live facet counts, verified price-drop pulse, geodesic proximity filter and card price thermometer + distance in CatalogPage", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(
          JSON.stringify({
            categories: [
              { id: 1, slug: "coches", name: "Coches" },
              { id: 2, slug: "motos", name: "Motos" },
            ],
            brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
            models: [],
            dynamicAttributes: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/pulse/")) {
        return new Response(
          JSON.stringify({
            published_total: 12,
            dgt_eco_zero_count: 7,
            min_monthly_from_eur: 295,
            recent_price_drops_count: 1,
            price_drop_highlights: [
              {
                slug: "porsche-911-carrera-s-pdk",
                title: "Porsche 911 Carrera S PDK",
                brand_name: "Porsche",
                previous_price_eur: 144500,
                new_price_eur: 139500,
                drop_eur: 5000,
              },
            ],
            categories_summary: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(
          JSON.stringify({
            count: 1,
            total_pages: 1,
            current_page: 1,
            page_size: 12,
            results: [PORSCHE_GT_UNIT],
            facets: {
              by_category: { coches: 8, motos: 4 },
              by_fuel_type: { gasolina: 8 },
              by_transmission: { automatico: 10 },
              by_province: { Madrid: 6 },
              price_range: { min_eur: 18900, max_eur: 162000 },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo?origin_city=Cáceres"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CatalogPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    // Live facet count on quick segment pill
    expect(await screen.findByRole("button", { name: /Coches \(8\)/i })).toBeInTheDocument();
    // Recent verified price drop highlight
    expect(await screen.findByText(/Rebajas recientes verificadas/i)).toBeInTheDocument();
    // Card price thermometer & geodesic distance
    expect((await screen.findAllByText(/Buen precio/i)).length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText(/a 255 km/i)).toBeInTheDocument();

    // Verify geodesic proximity controls exist and are accessible
    if (!screen.queryByLabelText(/Tu ciudad \(cercanía\)/i)) {
      await user.click(screen.getByRole("button", { name: /Mostrar filtros/i }));
    }
    expect(screen.getByLabelText(/Tu ciudad \(cercanía\)/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("delivers Market Thermometer, Intercity Delivery Estimator & Bilateral Contract Generator on VehicleDetailPage", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/delivery-estimate/") && method === "POST") {
        return new Response(
          JSON.stringify({
            origin_city: "Madrid",
            destination_city: "Cáceres",
            distance_km: 255,
            is_local: false,
            personal_pickup_eur: 86,
            open_carrier_eur: 295,
            enclosed_carrier_eur: 510,
            estimated_days_min: 2,
            estimated_days_max: 4,
            supported_cities: ["Madrid", "Cáceres", "Barcelona", "Sevilla", "Valencia", "Palma"],
            summary_es: "Distancia geodésica aproximada de 255 km entre Madrid y Cáceres.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/contract-template/") && method === "POST") {
        return new Response(
          JSON.stringify({
            document_kind: "compraventa",
            document_title_es: "Contrato orientativo de compraventa de vehículo usado",
            filename: "contrato-compraventa-porsche-911.txt",
            agreed_price_eur: 139500,
            deposit_eur: 0,
            pending_balance_eur: 139500,
            clauses_count: 7,
            contract_text_es:
              "CONTRATO DE COMPRAVENTA DE VEHÍCULO USADO\nCLÁUSULA CUARTA — Régimen legal aplicable (Código Civil arts. 1484 y ss.) y notificación en DGT.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/summary-sheet/")) {
        return new Response(
          JSON.stringify({
            vehicle_title: PORSCHE_GT_UNIT.title,
            plain_text_summary_es: "Resumen técnico Porsche 911 Carrera S.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/quote/")) {
        return new Response(
          JSON.stringify({
            transfer: {
              price_eur: 139500,
              region: "Madrid",
              sale_mode: "private",
              tax_label: "ITP Madrid (4%)",
              tax_eur: 5580,
              dgt_fee_eur: 55,
              total_transfer_cost_eur: 5635,
              total_acquisition_eur: 145135,
            },
            financing: {
              down_payment_pct: 20,
              down_payment_eur: 27900,
              principal_eur: 111600,
              months: 60,
              tin_pct: 6.45,
              tae_pct: 7.12,
              opening_fee_pct: 1.5,
              opening_fee_eur: 1674,
              monthly_installment_eur: 2182,
              total_interest_eur: 19320,
              total_credit_cost_eur: 20994,
              total_owed_eur: 130920,
              total_paid_eur: 160494,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/similar/")) {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-s-pdk/")) {
        return new Response(JSON.stringify(PORSCHE_GT_UNIT), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-carrera-s-pdk"]}>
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

    expect(await screen.findByRole("heading", { name: /Porsche 911 Carrera S PDK/i })).toBeInTheDocument();
    // Market Price Thermometer visible in Ficha técnica
    expect((await screen.findAllByText(/Buen precio/i)).length).toBeGreaterThanOrEqual(1);

    // Intercity Delivery Estimator inside TransferCostCalculator
    await user.click(screen.getByRole("button", { name: /Calcular gastos de transferencia/i }));
    await user.click(await screen.findByRole("button", { name: /Calcular recogida o envío a mi ciudad/i }));
    expect(await screen.findByText(/Portavehículos abierto/i)).toBeInTheDocument();
    expect(await screen.findByText(/Transporte cubierto/i)).toBeInTheDocument();

    // Bilateral Contract Draft Generator inside Resumen para guardar
    await user.click(screen.getByRole("button", { name: /Resumen para guardar/i }));
    await user.click(await screen.findByRole("button", { name: /Generar borrador de contrato o reserva/i }));
    await user.click(await screen.findByRole("button", { name: /Generar documento orientativo/i }));
    expect(await screen.findByText(/CONTRATO DE COMPRAVENTA DE VEHÍCULO USADO/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("displays seller Market Price Indicator badge on own requests in AccountPortalPage", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            csrfToken: "csrf-t37",
            user: {
              public_id: "usr-t37",
              email: "seller@vertice.local",
              full_name: "Carlos Propietario",
              phone: "+34 611 000 111",
              city: "Madrid",
              role_slug: "user",
              role_name: "Usuario",
              seller_type: "private",
              account_status: "active",
              mfa_enabled: false,
              permissions: ["marketplace.create_listings"],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/seller/listings/")) {
        return new Response(JSON.stringify({ results: [PORSCHE_GT_UNIT] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=requests"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AccountPortalPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Porsche 911 Carrera S PDK/i)).toBeInTheDocument();
    expect((await screen.findAllByText(/Buen precio/i)).length).toBeGreaterThanOrEqual(1);
    await expectZeroAxeViolations(container);
  });
});
