import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider, usePlatform } from "../context/PlatformContext";
import { AuthContext } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { ComparePage } from "../pages/ComparePage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const mockApiRequest = vi.fn();

vi.mock("../api/client", () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  resetAuthStateHandler: vi.fn(),
  registerAuthInvalidatedHandler: vi.fn(),
}));

const ThemeProbe: React.FC = () => {
  const { userThemeOverride, setUserThemeOverride } = usePlatform();
  return (
    <div>
      <span data-testid="theme-val">{userThemeOverride ?? "default"}</span>
      <button type="button" onClick={() => setUserThemeOverride("light")}>
        Activar claro
      </button>
    </div>
  );
};

describe("Tier 18 — Comparador multi-año 100 % Backend, persistencia de tema y Moderación/CMS asistidos", () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("permite personalizar región, km/año y años de uso en el comparador delegando el 100 % del cálculo llave en mano al servidor sin violaciones WCAG", async () => {
    window.sessionStorage.setItem(
      "vm_compare_public_v1",
      JSON.stringify([
        {
          public_id: "11111111-1111-1111-1111-111111111111",
          slug: "porsche-taycan-4s",
          title: "Porsche Taycan 4S Concesionario",
          price_eur: 62000,
          estimated_monthly_eur: 660,
          year: 2024,
          mileage_km: 8500,
          power_cv: 490,
          fuel_type: "electrico",
          transmission: "automatico",
          province: "Madrid",
          city: "Madrid",
          category_slug: "coches",
          category_name: "Coches",
          brand_name: "Porsche",
          environmental_badge: { code: "0", label: "Etiqueta CERO Emisiones", zbe_summary: "" },
          cover_image_url: "/media/vehicles/porsche-taycan.jpg",
          is_featured: true,
        },
        {
          public_id: "22222222-2222-2222-2222-222222222222",
          slug: "porsche-macan-gts",
          title: "Porsche Macan GTS Particular",
          price_eur: 60000,
          estimated_monthly_eur: 639,
          year: 2023,
          mileage_km: 24000,
          power_cv: 440,
          fuel_type: "gasolina",
          transmission: "automatico",
          province: "Sevilla",
          city: "Sevilla",
          category_slug: "coches",
          category_name: "Coches",
          brand_name: "Porsche",
          environmental_badge: { code: "C", label: "Etiqueta C (Verde)", zbe_summary: "" },
          cover_image_url: "/media/vehicles/porsche-macan.jpg",
          is_featured: false,
        },
      ])
    );

    mockApiRequest.mockImplementation(async (url: string, opts?: { body?: Record<string, unknown> }) => {
      if (url.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (url === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (url === "/api/v1/catalog/compare/") {
        const horizon = Number(opts?.body?.horizon_years ?? 5);
        const km = Number(opts?.body?.annual_km ?? 15000);
        const region = String(opts?.body?.region ?? "Madrid");
        return {
          remaining_slots: 1,
          profile: { region, annual_km: km, horizon_years: horizon },
          vehicles: JSON.parse(window.sessionStorage.getItem("vm_compare_public_v1") || "[]"),
          highlights: {
            best_price_public_id: "22222222-2222-2222-2222-222222222222",
            best_turnkey_public_id: "11111111-1111-1111-1111-111111111111",
            best_horizon_outlay_public_id: "11111111-1111-1111-1111-111111111111",
            lowest_mileage_public_id: "11111111-1111-1111-1111-111111111111",
            highest_power_public_id: "11111111-1111-1111-1111-111111111111",
            newest_year_public_id: "11111111-1111-1111-1111-111111111111",
            lowest_monthly_public_id: "22222222-2222-2222-2222-222222222222",
            lowest_tco_public_id: "11111111-1111-1111-1111-111111111111",
            price_per_cv_eur: {
              "11111111-1111-1111-1111-111111111111": 127,
              "22222222-2222-2222-2222-222222222222": 136,
            },
            turnkey_price_eur: {
              "11111111-1111-1111-1111-111111111111": 62055,
              "22222222-2222-2222-2222-222222222222": 63895,
            },
            annual_tco_eur: {
              "11111111-1111-1111-1111-111111111111": 1180,
              "22222222-2222-2222-2222-222222222222": 3240,
            },
            horizon_total_outlay_eur: {
              "11111111-1111-1111-1111-111111111111": 62055 + 1180 * horizon,
              "22222222-2222-2222-2222-222222222222": 63895 + 3240 * horizon,
            },
            verdict_es: `En ${region} recorriendo ${km} km/año durante ${horizon} años, Porsche Taycan 4S resulta más económico en desembolso total.`,
          },
        };
      }
      return {};
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/comparar"]}>
        <PlatformProvider>
          <CompareProvider>
            <ComparePage />
          </CompareProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Precio llave en mano/i)).toBeInTheDocument();
    expect(screen.getByText(/Desembolso total estimado/i)).toBeInTheDocument();
    // Sevilla no debe repetirse como "Sevilla (Sevilla)"
    expect(screen.queryByText("Sevilla (Sevilla)")).not.toBeInTheDocument();

    const kmSelect = screen.getByLabelText(/Kilómetros al año/i);
    fireEvent.change(kmSelect, { target: { value: "25000" } });

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith(
        "/api/v1/catalog/compare/",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ annual_km: 25000 }),
        })
      );
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("persiste el tema claro en sessionStorage sin guardar tokens y muestra Moderación/CMS asistidos con formato español de 4 cifras", async () => {
    mockApiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (url === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (url.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          counts: { pending_moderation: 1, published: 8, sold: 1, rejected: 0 },
          results: [
            {
              public_id: "33333333-3333-3333-3333-333333333333",
              slug: "ducati-monster-sp",
              title: "Ducati Monster SP Termignoni",
              status: "pending_moderation",
              status_label: "En revisión",
              category_name: "Motos",
              city: "Valencia",
              province: "Valencia",
              price_eur: 14950,
              year: 2025,
              mileage_km: 1900,
              is_featured: false,
              cover_image_url: "/media/vehicles/ducati-monster.jpg",
              photo_count: 3,
              seller_badge_es: "Vendedor particular",
              moderation_readiness_es: "Listo para publicar",
              moderation_hints_es: ["3 fotografías verificadas", "Descripción comercial completa"],
            },
          ],
        };
      }
      return { results: [] };
    });

    const { unmount } = render(
      <PlatformProvider>
        <ThemeProbe />
      </PlatformProvider>
    );
    fireEvent.click(screen.getByText("Activar claro"));
    expect(window.sessionStorage.getItem("vm_theme_override")).toBe("light");
    expect(window.localStorage.length).toBe(0);
    unmount();

    // Al volver a montar tras recarga, restaura modo claro
    const remounted = render(
      <PlatformProvider>
        <ThemeProbe />
      </PlatformProvider>
    );
    expect(screen.getByTestId("theme-val").textContent).toBe("light");
    remounted.unmount();

    const adminAuth = {
      authenticated: true,
      mfaVerified: true,
      loading: false,
      user: {
        public_id: "adm-1",
        email: "superadmin.demo@verticemotors.local",
        full_name: "Elena Vázquez",
        role_slug: "superadmin",
        role_name: "Superadministrador",
        seller_type: "individual",
        dealer_verified: false,
        mfa_enabled: true,
        permissions: ["moderation.review_listings", "cms.manage_content", "config.view_admin"],
      },
      refreshSession: vi.fn(),
      logout: vi.fn(),
      hasPerm: () => true,
    };

    const { container } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=moderation"]}>
        <PlatformProvider>
          <AuthContext.Provider value={adminAuth as never}>
            <AdminWorkspacePage />
          </AuthContext.Provider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText("Ducati Monster SP Termignoni")).toBeInTheDocument();
    // 1900 km debe mostrarse con separador de miles español: 1.900 km
    expect(screen.getByText(/1\.900 km/)).toBeInTheDocument();
    expect(screen.getByText("Listo para publicar")).toBeInTheDocument();
    expect(screen.getByText("Vendedor particular")).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });
});
