import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";

function renderRoute(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <Routes>
              <Route path="/catalogo" element={<CatalogPage />} />
              <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
            </Routes>
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

describe("VÉRTICE Motors — Tier 6: Presupuesto Mensual Inverso, Filtro DGT, Coste Anual TCO y Entrega de Vehículo", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("permite filtrar por etiqueta DGT en servidor y calcular qué precio máximo puede permitirse el comprador sin matemáticas en frontend", async () => {
    const requestedUrls: string[] = [];
    let affordabilityPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null, csrfToken: "csrf-t6" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches", singular_name: "Coche" }],
              brands: [{ slug: "porsche", name: "Porsche", categories: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/affordability/") && init?.method === "POST") {
          affordabilityPayload = JSON.parse(String(init.body || "{}")) as Record<string, unknown>;
          return new Response(
            JSON.stringify({
              max_monthly_eur: 420,
              down_payment_eur: 5000,
              months: 60,
              region: "Extremadura",
              sale_mode: "private",
              max_financed_principal_eur: 21495,
              max_total_budget_eur: 26495,
              max_vehicle_price_eur: 25229,
              estimated_transfer_eur: 1266,
              reference_tin_pct: 6.45,
              effective_tae_pct: 7.28,
              matching_vehicles_count: 4,
              recommended_listings: [],
              summary_es:
                "Con hasta 420 €/mes durante 60 meses y 5.000 € de entrada en Extremadura, puedes adquirir un vehículo de hasta 25.229 € (dejando ya cubiertos 1.266 € de cambio de nombre e impuestos).",
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({
              count: 1,
              page: 1,
              page_size: 12,
              total_pages: 1,
              facets: { by_category: { coches: 1 } },
              results: [
                {
                  public_id: "77777777-7777-7777-7777-777777777777",
                  slug: "porsche-cayenne-hybrid-2023",
                  title: "Porsche Cayenne E-Hybrid Selección",
                  status: "published",
                  is_featured: true,
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_slug: "porsche",
                  brand_name: "Porsche",
                  model_name: "Cayenne",
                  year: 2023,
                  price_eur: 24900,
                  monthly_from_eur: 299,
                  mileage_km: 34000,
                  power_cv: 340,
                  fuel_type: "hibrido",
                  transmission: "automatico",
                  province: "Cáceres",
                  city: "Cáceres",
                  commercial_tags: ["Nacional"],
                  dynamic_attributes: {},
                  environmental_badge: {
                    code: "ECO",
                    label: "Etiqueta ECO",
                    zbe_summary: "Acceso permitido a Zonas de Bajas Emisiones.",
                  },
                  primary_image: "",
                  is_favorited: false,
                  seller: {
                    seller_type: "dealer",
                    display_name: "VÉRTICE Cáceres",
                    dealer_slug: "vertice-caceres",
                    dealer_verified: true,
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = renderRoute("/catalogo");

    await waitFor(() => {
      expect(screen.getByText(/Porsche Cayenne E-Hybrid Selección/i)).toBeInTheDocument();
    });

    // 1. Píldoras directas de etiqueta ambiental DGT
    const ecoPill = screen.getByRole("button", { name: /DGT ECO/i });
    fireEvent.click(ecoPill);
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("environmental_badge=ECO"))).toBe(true);
    });

    // 2. Asistente de presupuesto mensual inverso (100 % Backend)
    fireEvent.click(screen.getByRole("button", { name: /Calcular mi presupuesto mensual/i }));
    const monthlyInput = await screen.findByLabelText(/Cuota mensual cómoda/i);
    fireEvent.change(monthlyInput, { target: { value: "420" } });
    fireEvent.click(screen.getByRole("button", { name: /Calcular qué precio me puedo permitir/i }));

    await waitFor(() => {
      expect(screen.getByText(/puedes adquirir un vehículo de hasta 25\.229 €/i)).toBeInTheDocument();
    });
    expect(affordabilityPayload).toMatchObject({ max_monthly_eur: 420 });

    fireEvent.click(screen.getByRole("button", { name: /Filtrar catálogo hasta este presupuesto/i }));
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("max_price=25229"))).toBe(true);
    });

    await expectZeroAxeViolations(container);
  });

  it("calcula en servidor el Coste Anual de Mantenimiento (TCO) y la Entrega de Vehículo Actual como Parte de Pago en la ficha", async () => {
    let tcoCalled = false;
    let tradeInCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null, csrfToken: "csrf-t6" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches", singular_name: "Coche" }],
              brands: [{ slug: "porsche", name: "Porsche", categories: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/ownership-cost/") && init?.method === "POST") {
          tcoCalled = true;
          return new Response(
            JSON.stringify({
              annual_km: 15000,
              environmental_badge: {
                code: "0",
                label: "Etiqueta CERO Emisiones",
                zbe_summary: "Acceso libre ZBE.",
              },
              energy_annual_eur: 694,
              municipal_tax_ivtm_eur: 56,
              maintenance_and_tires_eur: 462,
              itv_annual_eur: 0,
              itv_schedule_es: "Exento de ITV hasta cumplir 4 años (2029).",
              total_annual_eur: 1212,
              total_monthly_eur: 101,
              breakdown: [
                { concept: "Recarga eléctrica estimada", annual_eur: 694, detail: "Calculado para 15.000 km al año." },
                { concept: "Impuesto municipal (IVTM)", annual_eur: 56, detail: "Bonificación 75 % Etiqueta CERO." },
                { concept: "Mantenimiento y neumáticos", annual_eur: 462, detail: "Revisión periódica." },
                { concept: "Inspección técnica (ITV)", annual_eur: 0, detail: "Exento primeros 4 años." },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/trade-in-quote/") && init?.method === "POST") {
          tradeInCalled = true;
          return new Response(
            JSON.stringify({
              target_vehicle_title: "Porsche Taycan 4S Performance",
              target_total_acquisition_eur: 82055,
              trade_in: {
                suggested_description: "Porsche Macan 265 CV Automático (2020)",
                environmental_badge: { code: "C", label: "Etiqueta C (Verde)", zbe_summary: "Permitido en ZBE." },
                min_allowance_eur: 29800,
                recommended_allowance_eur: 32400,
                max_allowance_eur: 35000,
              },
              net_difference_eur: 49655,
              financing_on_balance: {
                months: 60,
                monthly_installment_eur: 970,
                opening_fee_eur: 745,
                tin_pct: 6.45,
                tae_pct: 7.28,
              },
              summary_es:
                "Entregando tu Porsche Macan 265 CV Automático (2020) (valorado en 32.400 €), el importe pendiente llave en mano se reduce a 49.655 € (970 €/mes en 60 cuotas).",
            }),
            { status: 200 }
          );
        }
        if (url.includes("/quote/") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              regions_available: ["Madrid"],
              terms_available_months: [36, 48, 60, 72],
              transfer: {
                price_eur: 82000,
                region: "Madrid",
                sale_mode: "dealer",
                itp_rate_pct: 0,
                estimated_tax_base_eur: 65600,
                itp_tax_eur: 0,
                dgt_fee_eur: 55,
                total_acquisition_eur: 82055,
              },
              financing: {
                down_payment_pct: 20,
                down_payment_eur: 16400,
                principal_eur: 65600,
                months: 60,
                tin_pct: 6.45,
                tae_pct: 7.28,
                opening_fee_pct: 1.5,
                opening_fee_eur: 984,
                monthly_installment_eur: 1282,
                total_interest_eur: 11320,
                total_owed_eur: 77904,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s-2025/")) {
          return new Response(
            JSON.stringify({
              public_id: "88888888-8888-8888-8888-888888888888",
              slug: "porsche-taycan-4s-2025",
              title: "Porsche Taycan 4S Performance",
              status: "published",
              is_featured: true,
              category_slug: "coches",
              category_name: "Coches",
              brand_slug: "porsche",
              brand_name: "Porsche",
              model_name: "Taycan 4S",
              year: 2025,
              price_eur: 82000,
              monthly_from_eur: 984,
              mileage_km: 6000,
              power_cv: 544,
              fuel_type: "electrico",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "Unidad impecable.",
              commercial_tags: ["Garantía oficial"],
              dynamic_attributes: {},
              environmental_badge: {
                code: "0",
                label: "Etiqueta CERO Emisiones",
                zbe_summary: "Acceso y estacionamiento libre sin restricciones en Zonas de Bajas Emisiones (ZBE).",
              },
              primary_image: "",
              images: [],
              price_history: [],
              is_favorited: false,
              seller: {
                seller_type: "dealer",
                display_name: "VÉRTICE Madrid",
                dealer_slug: "vertice-madrid",
                dealer_verified: true,
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = renderRoute("/vehiculo/porsche-taycan-4s-2025");

    await waitFor(() => {
      expect(screen.getByText(/Porsche Taycan 4S Performance/i)).toBeInTheDocument();
    });

    // 1. Calcular gasto anual de mantenimiento y uso (TCO 100 % Backend)
    fireEvent.click(screen.getByRole("button", { name: /Calcular gasto anual de mantenimiento/i }));
    await waitFor(() => {
      expect(screen.getByText(/Recarga eléctrica estimada/i)).toBeInTheDocument();
      expect(screen.getByText(/Exento de ITV hasta cumplir 4 años/i)).toBeInTheDocument();
    });
    expect(tcoCalled).toBe(true);

    // 2. Entregar vehículo actual como parte de pago (100 % Backend)
    fireEvent.click(screen.getByRole("button", { name: /Entregar mi vehículo actual como parte de pago/i }));
    const modelInput = await screen.findByLabelText(/Modelo de tu vehículo actual/i);
    fireEvent.change(modelInput, { target: { value: "Macan" } });
    fireEvent.click(screen.getByRole("button", { name: /Calcular descuento entregando mi vehículo/i }));

    await waitFor(() => {
      expect(screen.getByText(/el importe pendiente llave en mano se reduce a 49\.655 €/i)).toBeInTheDocument();
    });
    expect(tradeInCalled).toBe(true);

    await expectZeroAxeViolations(container);
  });
});
