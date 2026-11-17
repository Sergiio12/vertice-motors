import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import * as apiClientModule from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { CompareProvider } from "../context/CompareContext";
import {
  TRANSITION_SOURCE_CLASS,
  VEHICLE_DETAIL_TITLE_ID,
  clearTransitionSources,
  consumePendingFocusTarget,
  markTransitionSource,
  prefersReducedMotion,
  runViewTransition,
  setPendingFocusTarget,
  supportsViewTransitions,
} from "../utils/viewTransitions";

/** jsdom no trae la API: se inyecta y se retira en cada prueba. */
type WithViewTransitions = { startViewTransition?: (callback: () => void) => { finished: Promise<void> } };

const fakeDocument = document as unknown as WithViewTransitions;

function stubStartViewTransition(impl: unknown) {
  fakeDocument.startViewTransition = impl as WithViewTransitions["startViewTransition"];
}

function mockMotion(prefersReduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion") ? prefersReduced : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
      onchange: null,
    }))
  );
}

describe("Tier 78 — Transiciones de vista catálogo → ficha y representación diferida", () => {
  beforeEach(() => {
    clearTransitionSources();
    setPendingFocusTarget(null);
    mockMotion(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fakeDocument.startViewTransition = undefined;
    clearTransitionSources();
  });

  it("aplica el cambio sin animación cuando el navegador no soporta transiciones de vista", () => {
    expect(supportsViewTransitions()).toBe(false);
    const update = vi.fn();
    expect(runViewTransition(update)).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("envuelve la actualización del DOM en startViewTransition cuando existe la API", async () => {
    const callbacks: Array<() => void> = [];
    const finished = Promise.resolve();
    stubStartViewTransition(
      vi.fn((cb: () => void) => {
        callbacks.push(cb);
        return { finished };
      })
    );

    expect(supportsViewTransitions()).toBe(true);
    const update = vi.fn();
    runViewTransition(update);

    // El callback se ejecuta dentro de la transición, no antes.
    expect(update).not.toHaveBeenCalled();
    expect(fakeDocument.startViewTransition).toHaveBeenCalledTimes(1);
    callbacks[0]();
    expect(update).toHaveBeenCalledTimes(1);
    await finished;
  });

  it("respeta prefers-reduced-motion: reduce sin iniciar ninguna transición", () => {
    mockMotion(true);
    stubStartViewTransition(vi.fn(() => ({ finished: Promise.resolve() })));
    const update = vi.fn();

    expect(prefersReducedMotion()).toBe(true);
    expect(runViewTransition(update)).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
    expect(fakeDocument.startViewTransition).not.toHaveBeenCalled();
  });

  it("nunca deja dos orígenes marcados: los nombres de transición deben ser únicos", () => {
    const first = document.createElement("div");
    const second = document.createElement("div");

    expect(markTransitionSource(first)).toBe(true);
    expect(first.classList.contains(TRANSITION_SOURCE_CLASS)).toBe(true);

    expect(markTransitionSource(second)).toBe(true);
    expect(first.classList.contains(TRANSITION_SOURCE_CLASS)).toBe(false);
    expect(second.classList.contains(TRANSITION_SOURCE_CLASS)).toBe(true);

    clearTransitionSources();
    expect(second.classList.contains(TRANSITION_SOURCE_CLASS)).toBe(false);
    expect(markTransitionSource(null)).toBe(false);
  });

  it("no bloquea la navegación si la API falla a mitad de la transición", () => {
    stubStartViewTransition(
      vi.fn(() => {
        throw new Error("transición ya en curso");
      })
    );
    const update = vi.fn();

    expect(runViewTransition(update)).toBeNull();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("entrega el destino de foco una sola vez para no robar el foco después", () => {
    setPendingFocusTarget(VEHICLE_DETAIL_TITLE_ID);
    expect(consumePendingFocusTarget()).toBe(VEHICLE_DETAIL_TITLE_ID);
    expect(consumePendingFocusTarget()).toBeNull();
    expect(VEHICLE_DETAIL_TITLE_ID).toBe("vm-vehicle-detail-title");
  });

  it("la tarjeta y la ficha comparten el nombre de transición y el catálogo intercepta el clic", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../styles/global.css"), "utf8");
    const pairRule = css.match(/\.vm-vt-source,\s*\.vm-vt-destination\s*\{[^}]*\}/);
    expect(pairRule?.[0]).toContain("view-transition-name: vm-vehicle-media");
    // La duración y la curva se declaran una sola vez para el grupo del morph.
    expect(css).toMatch(/::view-transition-group\(vm-vehicle-media\)\s*\{[^}]*260ms/);
    expect(css).toMatch(/::view-transition-group\(vm-vehicle-media\)\s*\{[^}]*cubic-bezier\(0\.23, 1, 0\.32, 1\)/);
    // Sin movimiento animado cuando la persona lo ha pedido.
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*::view-transition-group\(\*\),\s*::view-transition-old\(\*\),\s*::view-transition-new\(\*\)\s*\{\s*animation: none !important;/
    );

    const card = fs.readFileSync(path.resolve(__dirname, "../components/VehicleCard.tsx"), "utf8");
    expect(card).toContain("runViewTransition(() => navigate(`/vehiculo/${vehicle.slug}`))");
    expect(card).toContain("markTransitionSource(mediaRef.current)");
    // Abrir en otra pestaña o con teclas modificadoras sigue siendo navegación normal.
    expect(card).toContain("event.metaKey");
    expect(card).toContain("event.defaultPrevented");

    const detail = fs.readFileSync(path.resolve(__dirname, "../pages/VehicleDetailPage.tsx"), "utf8");
    expect(detail).toContain("vm-card vm-vt-destination");
    expect(detail).toContain("id={VEHICLE_DETAIL_TITLE_ID}");
    expect(detail).toContain("consumePendingFocusTarget");
  });

  it("difiere solo las tarjetas fuera de la primera pantalla y reserva su altura", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../styles/global.css"), "utf8");
    const deferred = css.slice(css.indexOf("@supports (content-visibility: auto)"));

    // Solo a partir de la séptima tarjeta: las seis primeras pueden estar a la vista y
    // diferirlas retrasaría justo el contenido que se quiere ver primero.
    expect(deferred).toContain(".vm-catalog-grid > :nth-child(n + 7)");
    expect(deferred).toContain("content-visibility: auto");
    // OBLIGATORIO: sin altura estimada el navegador colapsa la tarjeta a 0 px y la barra
    // de desplazamiento salta mientras se baja.
    expect(deferred).toMatch(/content-visibility: auto;\s*contain-intrinsic-size: auto 372px;/);
    expect(deferred).toMatch(/\.vm-catalog-compact-grid > :nth-child\(n \+ 7\)[\s\S]*contain-intrinsic-size: auto 300px;/);
    expect(deferred).toMatch(/contain-intrinsic-size: auto 208px;/);

    // Nunca sobre la primera tarjeta (dentro del primer viewport).
    expect(deferred).not.toMatch(/:nth-child\(-n \+ [1-6]\)\s*\{[\s\S]{0,80}content-visibility/);
  });
});

describe("Tier 78 — La tarjeta abre la ficha sin perder la navegación normal", () => {
  beforeEach(() => {
    mockMotion(false);
    vi.spyOn(apiClientModule, "apiRequest").mockResolvedValue({} as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearTransitionSources();
  });

  it("navega a la ficha, marca la fotografía de origen y cede el foco al titular", async () => {
    const { VehicleCard } = await import("../components/VehicleCard");
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <CompareProvider>
            <Routes>
              <Route
                path="/catalogo"
                element={
                  <VehicleCard
                    vehicle={{
                      public_id: "11111111-1111-4111-8111-111111111111",
                      slug: "porsche-911-gt-t78",
                      title: "Porsche 911 GT",
                      brand_name: "Porsche",
                      model_name: "911 GT",
                      city: "Madrid",
                      province: "Madrid",
                      price_eur: 150000,
                      year: 2023,
                      mileage_km: 12000,
                      power_cv: 510,
                      fuel_type: "gasolina",
                      transmission: "automatico",
                      primary_image: "/media/vehicles/porsche-911-gt.jpg",
                    } as never}
                  />
                }
              />
              <Route path="/vehiculo/:slug" element={<div>Ficha del vehículo</div>} />
            </Routes>
          </CompareProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const media = container.querySelector(".vm-vehicle-card-media") as HTMLElement;
    expect(media).not.toBeNull();

    await user.click(screen.getByRole("heading", { name: /Porsche 911 GT/i }).querySelector("a") as HTMLElement);

    // jsdom no implementa la API: la navegación se aplica igualmente, sin animación.
    expect(await screen.findByText("Ficha del vehículo")).toBeInTheDocument();
    expect(consumePendingFocusTarget()).toBe(VEHICLE_DETAIL_TITLE_ID);
  });

  it("no intercepta el clic con teclas modificadoras (abrir en otra pestaña)", async () => {
    const { VehicleCard } = await import("../components/VehicleCard");
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <CompareProvider>
            <Routes>
              <Route
                path="/catalogo"
                element={
                  <VehicleCard
                    vehicle={{
                      public_id: "22222222-2222-4222-8222-222222222222",
                      slug: "bmw-m5-t78",
                      title: "BMW M5",
                      brand_name: "BMW",
                      model_name: "M5",
                      city: "Cáceres",
                      province: "Cáceres",
                      price_eur: 120000,
                      year: 2024,
                      mileage_km: 8000,
                      power_cv: 600,
                      fuel_type: "gasolina",
                      transmission: "automatico",
                    } as never}
                  />
                }
              />
              <Route path="/vehiculo/:slug" element={<div>Ficha del vehículo</div>} />
            </Routes>
          </CompareProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    // jsdom no implementa «abrir en pestaña nueva»: se registra el comportamiento del
    // enlace y se anula la navegación real para no ensuciar la prueba.
    let defaultAllowed = false;
    const capture = (event: MouseEvent) => {
      defaultAllowed = !event.defaultPrevented;
      event.preventDefault();
    };
    document.addEventListener("click", capture, { capture: false });

    try {
      const link = screen.getByRole("heading", { name: /BMW M5/i }).querySelector("a") as HTMLElement;
      await user.keyboard("{Meta>}");
      await user.click(link);
      await user.keyboard("{/Meta}");
    } finally {
      document.removeEventListener("click", capture);
    }

    // El enlace conserva su comportamiento por defecto: no hay navegación en la SPA ni
    // marca de transición, que es lo que permite abrir en pestaña nueva.
    expect(defaultAllowed).toBe(true);
    expect(screen.queryByText("Ficha del vehículo")).toBeNull();
    expect(consumePendingFocusTarget()).toBeNull();
  });
});
