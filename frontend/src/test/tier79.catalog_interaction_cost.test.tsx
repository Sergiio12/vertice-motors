import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

/** Contador de renders de las tarjetas: proxy determinista del coste de interacción. */
const cardRenders = vi.fn();

vi.mock("../components/VehicleCard", () => ({
  VehicleCard: (props: { vehicle: { public_id: string } }) => {
    cardRenders(props.vehicle.public_id);
    return <article data-testid={`card-${props.vehicle.public_id}`}>{props.vehicle.public_id}</article>;
  },
}));

import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { CatalogPage } from "../pages/CatalogPage";

function listing(i: number) {
  return {
    public_id: `pub-${i}`,
    slug: `vehiculo-${i}`,
    title: `Vehículo ${i}`,
    category_slug: "coches",
    category_name: "Coches",
    brand_slug: "porsche",
    brand_name: "Porsche",
    model_name: "911",
    year: 2024,
    price_eur: 100000 + i,
    mileage_km: 1000,
    fuel_type: "gasolina",
    transmission: "automatico",
    power_cv: 400,
    province: "Madrid",
    city: "Madrid",
    is_featured: false,
    status: "published",
    published_at: "2026-10-01T10:00:00Z",
    primary_image: "/media/vehicles/porsche-911-gt.jpg",
    image_count: 3,
    monthly_from_eur: 900,
    is_favorited: false,
    images: [],
    price_history: [],
  };
}

const RESULTS = Array.from({ length: 12 }, (_, i) => listing(i));

beforeEach(() => {
  cardRenders.mockClear();
  window.sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const json = (body: unknown) =>
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      if (url.includes("/api/v1/auth/me/")) return json({ authenticated: false, user: null });
      if (url.includes("/api/v1/config/public/")) return json({ version: 1, isPreview: false, sections: {} });
      if (url.includes("/api/v1/catalog/metadata/"))
        return json({
          categories: [{ id: 1, slug: "coches", name: "Coches" }],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"], is_active: true }],
          models: [],
          dynamicAttributes: [],
        });
      if (url.includes("/api/v1/catalog/listings/"))
        return json({
          count: RESULTS.length,
          total_pages: 1,
          current_page: 1,
          page_size: 12,
          next: null,
          previous: null,
          results: RESULTS,
        });
      return json({ results: [] });
    })
  );
});

describe("Tier 79 — Coste de render al escribir en el buscador del catálogo", () => {
  it("escribir no vuelve a renderizar las tarjetas ya pintadas", async () => {
    const user = userEvent.setup();
    render(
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

    await waitFor(() => expect(screen.getAllByTestId(/^card-/)).toHaveLength(12));
    const initialRenders = cardRenders.mock.calls.length;
    expect(initialRenders).toBeGreaterThanOrEqual(12);

    const input = screen.getByLabelText(/^Búsqueda$/i) as HTMLInputElement;
    cardRenders.mockClear();
    await user.click(input);
    await user.type(input, "porsche");

    // Mientras se teclea, la rejilla no se toca: se comprueba en el instante previo a que
    // venza el retardo del buscador (110 ms), sin esperar a la recarga de resultados.
    expect(cardRenders.mock.calls.length).toBe(0);

    // Pasado ese instante, el servidor devuelve el mismo conjunto y la rejilla se repinta como
    // mucho dos veces (una por el estado de carga, otra con la respuesta). Medido: antes de la
    // optimización eran 108 renders con 7 pulsaciones; ahora son 24 (una sola recarga).
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(cardRenders.mock.calls.length).toBeLessThanOrEqual(24);
    expect(cardRenders.mock.calls.length).toBeLessThan(108);
  });

  it("la rejilla sí se repinta cuando llegan resultados nuevos del servidor", async () => {
    let currentResults = RESULTS;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown) =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        if (url.includes("/api/v1/auth/me/")) return json({ authenticated: false, user: null });
        if (url.includes("/api/v1/config/public/"))
          return json({ version: 1, isPreview: false, sections: {} });
        if (url.includes("/api/v1/catalog/metadata/"))
          return json({
            categories: [{ id: 1, slug: "coches", name: "Coches" }],
            brands: [
              { id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"], is_active: true },
            ],
            models: [],
            dynamicAttributes: [],
          });
        if (url.includes("/api/v1/catalog/listings/"))
          return json({
            count: currentResults.length,
            total_pages: 1,
            current_page: 1,
            page_size: 12,
            next: null,
            previous: null,
            results: currentResults,
          });
        return json({ results: [] });
      })
    );

    const user = userEvent.setup();
    render(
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

    await waitFor(() => expect(screen.getAllByTestId(/^card-/)).toHaveLength(12));

    // El servidor devuelve otro conjunto: la rejilla memoizada debe repintarse con esos datos.
    currentResults = RESULTS.slice(0, 5).map((item, i) => ({ ...item, public_id: `otro-${i}` }));
    cardRenders.mockClear();
    const orderSelect = screen.getByLabelText(/Ordenar/i) as HTMLSelectElement;
    await user.selectOptions(orderSelect, orderSelect.options[orderSelect.options.length - 1].value);

    await waitFor(() => expect(screen.getAllByTestId(/^card-/)).toHaveLength(5));
    expect(cardRenders).toHaveBeenCalledTimes(5);
    expect(screen.getByTestId("card-otro-0")).toBeInTheDocument();
  });
});
