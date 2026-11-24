import { fireEvent, render, screen, within } from "@testing-library/react";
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
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  is_featured: true,
  status: "published",
  is_favorited: false,
  published_at: "2026-10-30T08:00:00Z",
};

describe("Tier 21 + Tier 22 — Estética Black Emerald Luxury simplificada sin Favoritos en navbar ni sobrecarga visual", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("presenta cabecera depurada Black Emerald sin enlace a Favoritos ni botones duplicados y sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-21" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [
                { id: 1, slug: "coches", name: "Coches" },
                { id: 2, slug: "motos", name: "Motos" },
              ],
              brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 1, results: [SAMPLE_LUXURY_CAR] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderApp("/");

    expect(await screen.findByText(/Porsche 911 Carrera GTS Coupé PDK/i)).toBeInTheDocument();
    const header = container.querySelector("header")!;
    expect(within(header).queryByText(/Favoritos/i)).toBeNull();
    expect(within(header).getByRole("button", { name: /Comparador/i })).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("ofrece en el panel de usuario un flujo limpio de solicitud de publicación sin exponer borradores", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: false,
              csrfToken: "csrf-21-u",
              user: {
                public_id: "u-21",
                email: "usuario@verticemotors.local",
                full_name: "Alejandro Usuario",
                phone: "+34 611 222 333",
                city: "Madrid",
                seller_type: "private",
                company_name: "",
                role_slug: "user",
                role_name: "Usuario",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["marketplace.create_listings"],
                created_at: "2026-10-30T08:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [], categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
        });
      })
    );

    const { container } = renderApp("/mi-cuenta?tab=publish");
    expect(await screen.findByRole("heading", { name: /Solicitar publicación de vehículo/i })).toBeInTheDocument();
    await expectZeroAxeViolations(container);
  });

  it("permite filtrar en catálogo y abrir el comparador modal directamente desde la cabecera sin cambiar de ruta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-21" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 1, total_pages: 1, results: [SAMPLE_LUXURY_CAR] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [], vehicles: [SAMPLE_LUXURY_CAR] }), {
          status: 200,
        });
      })
    );

    const { container } = renderApp("/catalogo");
    expect(await screen.findByText(/Porsche 911 Carrera GTS Coupé PDK/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Añadir .* al comparador/i }));
    fireEvent.click(screen.getByRole("button", { name: /Abrir comparador/i }));

    expect(await screen.findByRole("dialog", { name: /Comparador/i })).toBeInTheDocument();
    await expectZeroAxeViolations(container);
  });
});
