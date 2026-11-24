import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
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

const FLAGSHIP_CAR: VehicleListing = {
  public_id: "11111111-2222-3333-4444-555555555555",
  slug: "porsche-911-carrera-gts-2024",
  title: "Porsche 911 Carrera GTS Coupé",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911 Carrera GTS",
  category_slug: "coches",
  category_name: "Coches",
  year: 2024,
  mileage_km: 8500,
  power_cv: 480,
  fuel_type: "hibrido",
  transmission: "automatico",
  price_eur: 162000,
  monthly_from_eur: 2150,
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  status: "published",
  is_featured: true,
  is_favorited: false,
  primary_image: "https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=900",
  commercial_tags: ["Único propietario"],
  dynamic_attributes: { carroceria: "Coupé", etiqueta_dgt: "ECO" },
  environmental_badge: { code: "ECO", label: "DGT ECO", zbe_summary: "Acceso ZBE permitido" },
  published_at: "2026-10-20T10:00:00Z",
};

const OPPORTUNITY_EV: VehicleListing = {
  ...FLAGSHIP_CAR,
  public_id: "66666666-7777-8888-9999-000000000000",
  slug: "porsche-taycan-4s-oportunidad",
  title: "Porsche Taycan 4S Performance Plus",
  model_name: "Taycan 4S",
  fuel_type: "electrico",
  price_eur: 89500,
  monthly_from_eur: 1180,
  environmental_badge: { code: "0", label: "DGT 0 Emisiones", zbe_summary: "Libre acceso ZBE" },
};

describe("Tier 36 — Best-in-Class Buy & Sell Automotive Intelligence & Showroom UX", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    document.body.style.overflow = "";
  });

  it("delivers curated editorial collections + 10-second HomePage valuation studio prefilling /mi-cuenta?tab=publish", async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            csrfToken: "csrf-t36",
            user: {
              public_id: "usr-t36",
              email: "propietario@vertice.local",
              full_name: "Elena Propietaria",
              phone: "+34 611 222 333",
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
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(
          JSON.stringify({
            categories: [
              { id: 1, slug: "coches", name: "Coches" },
              { id: 2, slug: "motos", name: "Motos" },
            ],
            brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
            models: [{ id: 1, brand_slug: "porsche", category_slug: "coches", name: "Macan S" }],
            dynamicAttributes: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/home-curated/")) {
        return new Response(
          JSON.stringify({
            summary: { published_total: 12, dgt_eco_zero_count: 8, min_monthly_from_eur: 290, brands_active_count: 4 },
            featured_vehicles: [FLAGSHIP_CAR],
            latest_arrivals: [FLAGSHIP_CAR],
            exclusive_opportunities: [OPPORTUNITY_EV],
            most_searched_brands: [{ slug: "porsche", name: "Porsche", country_origin: "Alemania", published_count: 5, min_price_eur: 68900 }],
            sports_vehicles: [FLAGSHIP_CAR],
            premium_suvs: [],
            executive_sedans: [],
            hybrid_electric_vehicles: [OPPORTUNITY_EV],
            editorial_selection: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(
          JSON.stringify({ count: 2, results: [FLAGSHIP_CAR] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/valuation-estimate/") && method === "POST") {
        return new Response(
          JSON.stringify({
            min_recommended_eur: 58900,
            ideal_recommended_eur: 63400,
            max_recommended_eur: 67200,
            suggested_title: "Porsche Macan S 380 CV Automático",
            explanation_es: "Horquilla calculada en servidor según año, kilometraje y potencia.",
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
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/mi-cuenta" element={<AccountPortalPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    // Switch curated collection tab on HomePage -> sees exclusive opportunity EV
    const oppPill = await screen.findByRole("button", { name: /Oportunidades/i });
    await user.click(oppPill);
    expect(await screen.findByText(/Porsche Taycan 4S Performance Plus/i)).toBeInTheDocument();

    // Run 10-second HomePage Valuation Studio
    const modelInput = screen.getByLabelText(/Modelo a tasar/i);
    await user.clear(modelInput);
    await user.type(modelInput, "Macan S");
    await user.click(screen.getByRole("button", { name: /Calcular tasación orientativa/i }));

    expect((await screen.findAllByText(/63\.400\s*€/i)).length).toBeGreaterThanOrEqual(1);
    await expectZeroAxeViolations(container);

    // One-tap transition into prefilled /mi-cuenta?tab=publish
    await user.click(screen.getByRole("button", { name: /Solicitar publicación con estos datos/i }));
    const pubPriceInput = (await screen.findByLabelText(/^Precio \(€\)/i)) as HTMLInputElement;
    expect(pubPriceInput.value).toBe("63400");
    await expectZeroAxeViolations(container);
  });

  it("provides 1-tap catalog presets and full server decision suite (economy check, residual value & safe purchase dossier) on detail page", async () => {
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
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/economy-check/") && method === "POST") {
        return new Response(
          JSON.stringify({
            tier: "comfortable",
            label_es: "Holgado para tu bolsillo",
            monthly_installment_eur: 1890,
            monthly_running_cost_eur: 290,
            total_monthly_impact_eur: 2180,
            income_effort_pct: 18.2,
            transfer_taxes_eur: 6535,
            recommended_down_payment_eur: 0,
            plain_verdict_es: "Dentro del margen doméstico más holgado y recomendable.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/residual-value/") && method === "POST") {
        return new Response(
          JSON.stringify({
            current_price_eur: 162000,
            horizon_years: 5,
            annual_km: 15000,
            value_1y_eur: 147400,
            value_3y_eur: 127900,
            value_5y_eur: 111800,
            retention_3y_pct: 79.0,
            retention_5y_pct: 69.0,
            monthly_net_depreciation_eur: 837,
            retention_tier: "high",
            retention_tier_label_es: "Alta retención de valor",
            yearly_curve: [
              { year_offset: 1, projected_mileage_km: 23500, estimated_value_eur: 147400, cumulative_depreciation_eur: 14600 },
              { year_offset: 3, projected_mileage_km: 53500, estimated_value_eur: 127900, cumulative_depreciation_eur: 34100 },
              { year_offset: 5, projected_mileage_km: 83500, estimated_value_eur: 111800, cumulative_depreciation_eur: 50200 },
            ],
            plain_summary_es: "Porsche 911 mantiene un 69 % de su valor estimado tras 5 años.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/dossier/") && method === "POST") {
        return new Response(
          JSON.stringify({
            vehicle: FLAGSHIP_CAR,
            environmental_badge: { code: "ECO", label: "DGT ECO" },
            quote: { transfer: { region: "Madrid", total_acquisition_eur: 168535 } },
            buyer_checklist: [
              { step: 1, title: "Solicitar informe oficial de la DGT", detail: "Confirma ausencia de cargas." },
              { step: 2, title: "Comprobar ficha técnica, ITV y libro de mantenimiento", detail: "Verifica km." },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/summary-sheet/")) {
        return new Response(
          JSON.stringify({
            vehicle_title: FLAGSHIP_CAR.title,
            plain_text_es: "Resumen técnico Porsche 911 Carrera GTS.",
            highlights_es: ["480 CV", "Etiqueta ECO"],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/quote/")) {
        return new Response(
          JSON.stringify({
            transfer: {
              price_eur: 162000,
              region: "Madrid",
              sale_mode: "private",
              tax_label: "ITP Madrid (4%)",
              tax_eur: 6480,
              dgt_fee_eur: 55,
              total_transfer_cost_eur: 6535,
              total_acquisition_eur: 168535,
            },
            financing: {
              down_payment_pct: 20,
              down_payment_eur: 32400,
              principal_eur: 129600,
              months: 60,
              tin_pct: 6.45,
              tae_pct: 7.12,
              opening_fee_pct: 1.5,
              opening_fee_eur: 1944,
              monthly_installment_eur: 2534,
              total_interest_eur: 22440,
              total_credit_cost_eur: 24384,
              total_owed_eur: 152040,
              total_paid_eur: 186384,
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
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-2024/")) {
        return new Response(JSON.stringify(FLAGSHIP_CAR), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(
          JSON.stringify({ count: 1, total_pages: 1, current_page: 1, page_size: 12, results: [FLAGSHIP_CAR] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    // 1. Catalog 1-tap smart filter presets
    const catView = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CatalogPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    const autoPreset = await screen.findByRole("button", { name: /Automáticos/i });
    await user.click(autoPreset);
    expect(await screen.findByRole("button", { name: /Quitar filtro Transmisión:/i })).toBeInTheDocument();
    await expectZeroAxeViolations(catView.container);
    catView.unmount();

    // 2. Vehicle detail full server decision suite
    const detView = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-carrera-gts-2024"]}>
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

    expect(await screen.findByRole("heading", { name: /Porsche 911 Carrera GTS Coupé/i })).toBeInTheDocument();

    // Economy check inside FinancingSimulator
    await user.click(screen.getByRole("button", { name: /Calcular cuota orientativa/i }));
    await user.click(await screen.findByRole("button", { name: /Comprobar encaje en mis ingresos/i }));
    await user.click(screen.getByRole("button", { name: /Calcular esfuerzo mensual/i }));
    expect(await screen.findByText(/Holgado para tu bolsillo/i)).toBeInTheDocument();

    // Residual value inside TransferCostCalculator
    await user.click(screen.getByRole("button", { name: /Calcular gastos de transferencia/i }));
    await user.click(await screen.findByRole("button", { name: /Proyección de valor futuro y depreciación/i }));
    expect(await screen.findByText(/Alta retención de valor/i)).toBeInTheDocument();

    // Safe Purchase Dossier inside Resumen para guardar
    await user.click(screen.getByRole("button", { name: /Resumen para guardar/i }));
    await user.click(await screen.findByRole("button", { name: /Ver hoja de compra segura paso a paso/i }));
    expect(await screen.findByText(/Solicitar informe oficial de la DGT/i)).toBeInTheDocument();

    await expectZeroAxeViolations(detView.container);
  });

  it("supports .ics appointment calendar download and batch CSV listing import in AccountPortalPage", async () => {
    const user = userEvent.setup();
    let calendarCalled = false;
    let csvImported = false;

    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vertice-ics");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            csrfToken: "csrf-t36",
            user: {
              public_id: "usr-t36",
              email: "propietario@vertice.local",
              full_name: "Elena Propietaria",
              phone: "+34 611 222 333",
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
      if (url.includes("/calendar-ics/")) {
        calendarCalled = true;
        return new Response(
          JSON.stringify({
            filename: "cita-vertice-porsche-911.ics",
            ics_content: "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/appointments/mine/")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                public_id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
                listing_title: "Porsche 911 Carrera GTS Coupé",
                listing_slug: "porsche-911-carrera-gts-2024",
                appointment_kind: "prueba_dinamica",
                appointment_kind_label: "Prueba dinámica en carretera",
                scheduled_for: "2026-11-10T11:00:00Z",
                requester_name: "Elena Propietaria",
                requester_email: "propietario@vertice.local",
                requester_phone: "+34 611 222 333",
                notes: "",
                seller_response: "Confirmada en exposición.",
                status: "confirmed",
                status_label: "Confirmada",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/seller/listings/import-csv/") && method === "POST") {
        csvImported = true;
        return new Response(
          JSON.stringify({ created_count: 2, errors: [] }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/seller/listings/")) {
        return new Response(JSON.stringify({ results: [FLAGSHIP_CAR] }), {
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
      <MemoryRouter initialEntries={["/mi-cuenta?tab=inquiries"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <AccountPortalPage />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const icsBtn = await screen.findByRole("button", { name: /Añadir al calendario/i });
    await user.click(icsBtn);
    await waitFor(() => {
      expect(calendarCalled).toBe(true);
    });
    await expectZeroAxeViolations(container);

    // Switch to Mis solicitudes -> batch CSV import
    await user.click(screen.getByRole("tab", { name: /Mis solicitudes/i }));
    await user.click(await screen.findByRole("button", { name: /Importar lote CSV/i }));
    const fileInput = screen.getByLabelText(/Archivo CSV de vehículos/i);
    const csvFile = new File(
      ["category_slug,brand_slug,model_name,year,mileage_km,power_cv,price_eur\ncoches,porsche,911,2024,5000,480,155000"],
      "lote.csv",
      { type: "text/csv" }
    );
    await user.upload(fileInput, csvFile);
    await user.click(screen.getByRole("button", { name: /Subir lote CSV/i }));
    await waitFor(() => {
      expect(csvImported).toBe(true);
    });
    expect(await screen.findByText(/2 solicitudes importadas/i)).toBeInTheDocument();
    await expectZeroAxeViolations(container);
  });
});
