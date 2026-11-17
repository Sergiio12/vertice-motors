import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";

const EMPTY_CURATED = {
  summary: { published_total: 0, dgt_eco_zero_count: 0, min_monthly_from_eur: 0 },
  featured_vehicles: [],
  latest_arrivals: [],
  exclusive_opportunities: [],
  most_searched_brands: [],
  sports_vehicles: [],
  premium_suvs: [],
  executive_sedans: [],
  hybrid_electric_vehicles: [],
  price_drop_highlights: [],
  faqs: [],
};

function mountHome() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <HomePage />
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

describe("Tier 77 — Reserva de espacio del héroe frente a desplazamientos de diseño", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    apiClient.clearApiMemoryCache();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (requestPath: string) => {
      if (requestPath.startsWith("/api/v1/config/public/")) {
        return {
          version: 1,
          isPreview: false,
          sections: {},
        } as never;
      }
      if (requestPath === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (requestPath.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] } as never;
      }
      if (requestPath.startsWith("/api/v1/catalog/home-curated/")) return EMPTY_CURATED as never;
      if (requestPath.startsWith("/api/v1/catalog/pulse/")) {
        return { price_drop_highlights: [] } as never;
      }
      return {} as never;
    });
  });

  it("mantiene la fila de señales aunque todavía no haya inventario", async () => {
    const { container } = mountHome();

    const signalRow = await screen.findByTestId("vm-hero-signal-row");
    expect(signalRow).toBeInTheDocument();
    expect(signalRow.className).toContain("vm-hero-signal-row");
    // Sin datos no hay indicadores, pero la fila sigue ocupando su altura reservada.
    expect(signalRow.textContent?.trim()).toBe("");

    const heroTitle = container.querySelector("h1");
    expect(heroTitle).not.toBeNull();
    expect(signalRow.compareDocumentPosition(heroTitle as Node)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it("reserva la altura de la fila en la hoja de estilos, con dos filas en móvil", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "../styles/global.css"), "utf8");
    const rule = css.match(/\.vm-hero-signal-row\s*\{[^}]*\}/);
    expect(rule).not.toBeNull();
    expect(rule?.[0]).toContain("min-height: 32px");
    const mobileRule = css.match(
      /@media \(max-width: 719px\)\s*\{\s*\/\*[\s\S]*?\*\/\s*\.vm-hero-signal-row\s*\{[^}]*\}/
    );
    expect(mobileRule?.[0]).toContain("min-height: 64px");
  });

  it("rellena la fila con los indicadores cuando llega el inventario, sin cambiar de petición", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (requestPath: string) => {
      if (requestPath.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} } as never;
      }
      if (requestPath === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (requestPath.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] } as never;
      }
      if (requestPath.startsWith("/api/v1/catalog/home-curated/")) {
        return {
          ...EMPTY_CURATED,
          summary: { published_total: 18, dgt_eco_zero_count: 6, min_monthly_from_eur: 390 },
        } as never;
      }
      return { price_drop_highlights: [] } as never;
    });

    mountHome();

    await waitFor(() =>
      expect(screen.getByTestId("vm-hero-signal-row").textContent).toMatch(/unidades verificadas/)
    );
    expect(screen.getByTestId("vm-hero-signal-row").className).toContain("vm-hero-signal-row");
  });
});
