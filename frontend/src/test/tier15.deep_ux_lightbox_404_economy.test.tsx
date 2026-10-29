import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { NotFoundPage } from "../pages/NotFoundPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";

vi.mock("../api/client", () => ({
  apiRequest: vi.fn(async (url: string, init?: { method?: string }) => {
    if (url.includes("/api/v1/config/public/")) {
      return {};
    }
    if (url.includes("/api/v1/catalog/metadata/")) {
      return { categories: [], brands: [], models: [], dynamicAttributes: [] };
    }
    if (url.includes("/api/v1/auth/me/")) {
      return { authenticated: false, user: null };
    }
    if (url.includes("/economy-check/") && init?.method === "POST") {
      return {
        tier: "comfortable",
        label_es: "Holgado para tu bolsillo",
        monthly_installment_eur: 245,
        monthly_running_cost_eur: 118,
        total_monthly_impact_eur: 363,
        income_effort_pct: 12.1,
        transfer_taxes_eur: 980,
        recommended_down_payment_eur: 0,
        plain_verdict_es:
          "Supone unos 363 €/mes sumando cuota y mantenimiento (el 12,1 % de tus ingresos mensuales), una cifra holgada y prudente.",
      };
    }
    if (url.includes("/inspection-guide/")) {
      return {
        powertrain_summary_es: "Motor gasolina revisado.",
        inspection_points: [{ area: "Frenos", what_to_look_for_es: "Discos sin rebaba", why_it_matters_es: "Seguridad" }],
        suggested_questions_es: [
          "¿Podríamos agendar una prueba o revisión previa en taller antes de cerrar la operación?",
        ],
      };
    }
    if (url.includes("/similar/")) {
      return { results: [] };
    }
    if (url.includes("/quote/")) {
      return {
        vehicle_price_eur: 22450,
        tax_type: "ITP",
        tax_rate_pct: 4,
        tax_amount_eur: 898,
        dgt_fee_eur: 55,
        agency_fee_eur: 150,
        total_estimated_cost_eur: 23553,
        financing: {
          down_payment_pct: 20,
          down_payment_eur: 4490,
          financed_principal_eur: 17960,
          months: 60,
          tin_pct: 6.45,
          tae_pct: 7.32,
          opening_fee_eur: 269,
          monthly_installment_eur: 351,
          total_interest_eur: 3100,
          total_repayment_eur: 21060,
        },
      };
    }
    if (url.includes("/api/v1/catalog/listings/bmw-r-1300-gs")) {
      return {
        public_id: "veh-gs-1300",
        slug: "bmw-r-1300-gs",
        title: "BMW R 1300 GS Paquete Dinámico",
        status: "published",
        category_slug: "motos",
        category_name: "Motos",
        brand_slug: "bmw",
        brand_name: "BMW",
        model_name: "R 1300 GS",
        year: 2025,
        price_eur: 22450,
        monthly_from_eur: 240,
        mileage_km: 5800,
        power_cv: 145,
        fuel_type: "Gasolina",
        transmission: "Manual",
        province: "Cáceres",
        city: "Plasencia",
        is_featured: true,
        environmental_badge: { code: "C", label: "Etiqueta C (Verde)", zbe_summary: "Acceso permitido." },
        price_indicator: {
          tier: "good_price",
          label: "Buen precio",
          reference_eur: 24200,
          deviation_pct: -7.2,
          explanation_es: "Situado un 7,2 % por debajo de la media.",
        },
        commercial_tags: ["Certificado VÉRTICE"],
        primary_image: "/media/vehicles/bmw-adventure-moto.jpg",
        images: [
          { id: 1, image_url: "/media/vehicles/bmw-adventure-moto.jpg", alt_text: "Vista lateral BMW", sort_order: 0 },
          { id: 2, image_url: "/media/vehicles/triumph-cafe-racer.jpg", alt_text: "Detalle cuadro BMW", sort_order: 1 },
        ],
        description: "Motocicleta touring en estado impecable con maletas originales.",
        dynamic_attributes: {},
        price_history: [
          { previous_price_eur: 23900, new_price_eur: 22450, created_at: "2026-10-20T10:00:00Z" },
        ],
        seller: {
          display_name: "Vértice Selección Extremadura",
          seller_type: "dealer",
          dealer_slug: "vertice-seleccion-extremadura",
          dealer_verified: true,
          city: "Cáceres",
        },
      };
    }
    return {};
  }),
  ApiRequestError: class ApiRequestError extends Error {},
}));

describe("TDD Tier 15 — Ruta 404 amigable, Lightbox accesible y Comprobador de Economía Mensual (100 % Backend)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("muestra una página 404 clara en español llano con buscador directo y 0 violaciones WCAG", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/ruta-inexistente"]}>
        <PlatformProvider>
          <NotFoundPage />
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /No hemos encontrado esta página/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ver catálogo de vehículos/i })).toBeInTheDocument();

    const results = await axe.run(container);
    expect(results.violations).toHaveLength(0);
  });

  it("permite ampliar fotografías en visor modal accesible y comprobar si el vehículo encaja en los ingresos mensuales (100 % Backend)", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/bmw-r-1300-gs"]}>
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

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: /BMW R 1300 GS/i })).toBeInTheDocument();
    });

    // Verifica que el ahorro en evolución de precio se muestra sin caracteres rotos
    expect(screen.getByText(/Ahorro\s*-/i)).toBeInTheDocument();

    // Abre el visor ampliado de fotografías (Lightbox accesible)
    const zoomBtn = screen.getByRole("button", { name: /Ampliar fotografías/i });
    fireEvent.click(zoomBtn);
    expect(screen.getByRole("dialog", { name: /Galería ampliada/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Galería ampliada/i })).not.toBeInTheDocument();
    });

    // Ejecuta el Comprobador de Economía Mensual Real (100 % Backend)
    const checkBtn = screen.getByRole("button", { name: /Comprobar si encaja en mi economía/i });
    fireEvent.click(checkBtn);

    await waitFor(() => {
      expect(screen.getByText(/Holgado para tu bolsillo/i)).toBeInTheDocument();
      expect(screen.getAllByText(/363\s*€\/mes/i).length).toBeGreaterThanOrEqual(1);
    });

    const results = await axe.run(container);
    expect(results.violations).toHaveLength(0);
  });
});
