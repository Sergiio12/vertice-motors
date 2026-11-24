import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { AppShell } from "../App";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container);
  expect(results.violations).toEqual([]);
}

function renderApp(initialRoute: string) {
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

describe("Tier 20 — Eliminación completa de Concesionarios y Certificaciones sin código muerto", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t20" }), { status: 200 });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(
          JSON.stringify({
            categories: [
              { id: 1, slug: "coches", name: "Coches", singular_name: "Coche" },
              { id: 2, slug: "motos", name: "Motos", singular_name: "Moto" },
            ],
            brands: [{ id: 1, slug: "porsche", name: "Porsche", categories: ["coches"] }],
            dynamicAttributes: [],
            provinces: ["Madrid", "Cáceres"],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/catalog/pulse/")) {
        return new Response(
          JSON.stringify({
            published_total: 10,
            dgt_eco_zero_count: 6,
            min_monthly_from_eur: 295,
            recent_price_drops_count: 0,
            price_drop_highlights: [],
            categories_summary: [],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/cms/faqs/")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.includes("/api/v1/cms/pages/sobre-nosotros/")) {
        return new Response(
          JSON.stringify({
            slug: "sobre-nosotros",
            title: "Sobre VÉRTICE Motors",
            summary: "Plataforma especializada en compra-venta transparente de coches y motocicletas.",
            body_markdown: "Contacto directo entre compradores, propietarios y especialistas.",
            reading_time_label_es: "Lectura rápida · 1 min",
            content_blocks: [
              { type: "paragraph", text: "Contacto directo entre compradores, propietarios y especialistas." },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(JSON.stringify({ count: 0, results: [], facets: { byCategory: {}, byFuel: {} } }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
    });
  });

  it("no muestra enlaces ni secciones de Concesionarios ni Certificaciones en portada, cabecera, pie ni páginas informativas", async () => {
    const homeView = renderApp("/");
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();

    expect(screen.queryByText(/concesionarios/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/certificaci[oó]n/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/certificado v[eé]rtice/i)).not.toBeInTheDocument();
    await expectZeroAxeViolations(homeView.container);
    homeView.unmount();

    const cmsView = renderApp("/p/sobre-nosotros");
    expect(await screen.findByRole("heading", { name: /Sobre VÉRTICE Motors/i })).toBeInTheDocument();
    expect(screen.queryByText(/concesionarios/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/garant[ií]a y certificaci[oó]n/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/unidades certificadas/i)).not.toBeInTheDocument();
    await expectZeroAxeViolations(cmsView.container);
    cmsView.unmount();
  });

  it("responde con página 404 amigable al visitar rutas antiguas /concesionarios o /concesionario/:slug", async () => {
    const deadRoute = renderApp("/concesionarios");
    expect(await screen.findByRole("heading", { name: /No hemos encontrado esta página/i })).toBeInTheDocument();
    await expectZeroAxeViolations(deadRoute.container);
    deadRoute.unmount();
  });
});
