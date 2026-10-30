import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";

function renderApp(initialRoute = "/") {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <AppShell />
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

const SAMPLE_LUXURY_CAR = {
  public_id: "11111111-1111-1111-1111-111111111111",
  slug: "porsche-911-carrera-gts-2024",
  title: "Porsche 911 Carrera GTS Coupé PDK",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "911 Carrera GTS",
  version_label: "3.0 Biturbo PDK Sport Chrono",
  condition_label: "Reestreno",
  year: 2024,
  price_eur: 168900,
  monthly_from_eur: 1805,
  mileage_km: 9400,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  commercial_tags: ["Único propietario"],
  equipment_preview: ["Frenos carbocerámicos", "Escape deportivo activo"],
  dynamic_attributes: { carroceria: "Coupé", consumo_wltp: "10,4 l/100 km" },
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg", "/media/vehicles/taycan-performance.jpg"],
  image_count: 2,
  is_featured: true,
  status: "published",
  is_favorited: false,
  published_at: "2026-10-30T08:00:00Z",
};

describe("Tier 21 — Transformación Ultra-Premium Black Emerald Luxury (TDD + WCAG)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("presenta cabecera de lujo (Vehículos, Comprar, Vender, Favoritos, Comparador, Publicar vehículo) y las 12 secciones de portada sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-lux" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/home-curated/")) {
          return new Response(
            JSON.stringify({
              summary: {
                published_total: 10,
                dgt_eco_zero_count: 4,
                min_monthly_from_eur: 245,
                brands_active_count: 6,
              },
              featured_vehicles: [SAMPLE_LUXURY_CAR],
              latest_arrivals: [SAMPLE_LUXURY_CAR],
              exclusive_opportunities: [SAMPLE_LUXURY_CAR],
              most_searched_brands: [
                { slug: "porsche", name: "Porsche", country_origin: "Alemania", published_count: 3, min_price_eur: 109500 },
                { slug: "mercedes-benz", name: "Mercedes-Benz", country_origin: "Alemania", published_count: 2, min_price_eur: 89000 },
              ],
              sports_vehicles: [SAMPLE_LUXURY_CAR],
              premium_suvs: [SAMPLE_LUXURY_CAR],
              executive_sedans: [SAMPLE_LUXURY_CAR],
              hybrid_electric_vehicles: [SAMPLE_LUXURY_CAR],
              editorial_selection: {
                vehicle: SAMPLE_LUXURY_CAR,
                curatorial_headline_es: "Ingeniería pura de seis cilindros bóxer con trazabilidad íntegra",
                curatorial_note_es: "Configuración biturbo con eje trasero direccional y frenos carbocerámicos.",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(JSON.stringify({ count: 1, results: [SAMPLE_LUXURY_CAR] }), { status: 200 });
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
        });
      })
    );

    const { container } = renderApp("/");

    // Cabecera de lujo con elementos exigidos
    const nav = await screen.findByRole("navigation", { name: /Navegación principal/i });
    expect(nav.textContent).toMatch(/Vehículos/i);
    expect(nav.textContent).toMatch(/Comprar/i);
    expect(nav.textContent).toMatch(/Vender/i);
    expect(screen.getAllByText(/Publicar vehículo/i).length).toBeGreaterThanOrEqual(1);

    // Las 12 secciones de portada post-hero presentes
    expect((await screen.findAllByText(/3\.0 Biturbo PDK Sport Chrono/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: /Vehículos destacados/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Últimas incorporaciones/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Oportunidades exclusivas/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Marcas más buscadas/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Vehículos deportivos/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /SUV premium/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Berlinas/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Vehículos híbridos y eléctricos/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Selección editorial/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Ventajas de nuestra plataforma/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Confianza y seguridad/i })).toBeInTheDocument();

    // Cero menciones a Concesionarios o Certificaciones
    expect(screen.queryAllByText(/Concesionarios/i)).toHaveLength(0);
    expect(screen.queryAllByText(/Certificado VÉRTICE/i)).toHaveLength(0);

    await expectZeroAxeViolations(container);
  });

  it("transforma el panel privado en centro de control lateral y ofrece asistente de venta en 8 pasos con previsualización", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-sel",
              user: {
                public_id: "sel-lux-1",
                email: "vendedor.demo@verticemotors.local",
                full_name: "Javier Ortega",
                role_slug: "seller",
                role_name: "Vendedor",
                seller_type: "professional",
                company_name: "Atelier Motor Madrid",
                city: "Madrid",
                phone: "+34 600 123 456",
                mfa_enabled: false,
                requires_mfa: false,
                permissions: ["marketplace.create_listings"],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/seller/dashboard-summary/")) {
          return new Response(
            JSON.stringify({
              published_count: 3,
              pending_moderation_count: 1,
              draft_count: 0,
              sold_count: 1,
              total_portfolio_eur: 412000,
              favorites_received_count: 9,
              unanswered_inquiries_count: 1,
              pending_appointments_count: 2,
              action_tips_es: ["Tu cartera activa acumula 9 guardados en favoritos."],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/auth/sessions/")) {
          return new Response(JSON.stringify({ sessions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderApp("/mi-cuenta");

    // Centro de control lateral con las secciones exigidas
    const sideNav = await screen.findByRole("navigation", { name: /Navegación del centro de control/i });
    expect(sideNav.textContent).toMatch(/Resumen de actividad/i);
    expect(sideNav.textContent).toMatch(/Mis vehículos publicados/i);
    expect(sideNav.textContent).toMatch(/Mis favoritos/i);
    expect(sideNav.textContent).toMatch(/Mis búsquedas/i);
    expect(sideNav.textContent).toMatch(/Comparador/i);
    expect(sideNav.textContent).toMatch(/Mensajes/i);
    expect(sideNav.textContent).toMatch(/Notificaciones/i);
    expect(sideNav.textContent).toMatch(/Datos personales/i);

    // Abrir asistente de publicación en 8 pasos
    fireEvent.click(screen.getByRole("button", { name: /Nuevo anuncio/i }));
    expect((await screen.findAllByText(/Identificación del vehículo/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Previsualización del anuncio/i).length).toBeGreaterThanOrEqual(1);

    await expectZeroAxeViolations(container);
  });

  it("expone filtros avanzados reales en catálogo (carrocería, estado, distancia, equipamiento) y comparador con consumo WLTP y equipamiento diferencial", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-cat" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches", singular_name: "Coche", is_active: true }],
              brands: [{ slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true }],
              models: [{ id: 1, slug: "911-carrera-gts", name: "911 Carrera GTS", brand_slug: "porsche", category_slug: "coches", default_body_style: "Coupé" }],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/compare/")) {
          return new Response(
            JSON.stringify({
              vehicles: [{ ...SAMPLE_LUXURY_CAR, consumption_label_es: "10,4 l/100 km", equipment_list: ["Frenos carbocerámicos"] }],
              remaining_slots: 2,
              profile: { region: "Madrid", annual_km: 15000, horizon_years: 5 },
              highlights: {
                best_price_public_id: null,
                lowest_mileage_public_id: null,
                highest_power_public_id: null,
                newest_year_public_id: null,
                price_per_cv_eur: { [SAMPLE_LUXURY_CAR.public_id]: 352 },
                differential_equipment: { [SAMPLE_LUXURY_CAR.public_id]: ["Frenos carbocerámicos"] },
                verdict_es: "Comparativa técnica verificada en servidor.",
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ count: 1, total_pages: 1, current_page: 1, page_size: 12, next: null, previous: null, results: [SAMPLE_LUXURY_CAR] }), {
          status: 200,
        });
      })
    );

    const { container } = renderApp("/catalogo");

    expect(await screen.findByLabelText(/Carrocería/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Estado del vehículo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Desde ciudad/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Distancia/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Equipamiento destacado/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Carrocería/i), { target: { value: "Coupé" } });
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("body_style=Coup"))).toBe(true);
    });

    // Añadir al comparador y verificar fila WLTP + Equipamiento diferencial
    fireEvent.click(screen.getByRole("button", { name: /Añadir Porsche 911 Carrera GTS Coupé PDK al comparador/i }));
    fireEvent.click(screen.getAllByRole("link", { name: /Comparador/i })[0]);

    expect(await screen.findByText(/Consumo homologado \(WLTP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/10,4 l\/100 km/i)).toBeInTheDocument();
    expect(screen.getByText(/Equipamiento diferencial/i)).toBeInTheDocument();
    expect(screen.getByText(/Frenos carbocerámicos/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
