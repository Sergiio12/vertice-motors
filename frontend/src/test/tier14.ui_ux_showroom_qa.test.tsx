import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { VehicleCard } from "../components/VehicleCard";
import { AuthPage } from "../pages/AuthPage";
import { PublicContentPage } from "../pages/PublicContentPage";
import type { VehicleListing } from "../types/domain";

const SAMPLE_ELECTRIC_CAR: VehicleListing = {
  public_id: "veh-ev-001",
  slug: "porsche-taycan-4s-performance-plus-2025",
  title: "Porsche Taycan 4S Batería Performance Plus AWD",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "Taycan 4S",
  year: 2025,
  price_eur: 109500,
  monthly_from_eur: 1170,
  mileage_km: 6200,
  power_cv: 598,
  fuel_type: "electrico",
  transmission: "automatico",
  province: "Madrid",
  city: "Alcobendas",
  commercial_tags: ["Certificado VÉRTICE"],
  dynamic_attributes: { carroceria: "Berlina" },
  environmental_badge: {
    code: "0",
    label: "Etiqueta CERO Emisiones",
    zbe_summary: "Acceso libre ZBE.",
  },
  primary_image: "/media/vehicles/taycan-performance.jpg",
  is_featured: true,
  status: "published",
  status_label: "Publicado",
  is_favorited: false,
  published_at: "2026-10-29T10:00:00Z",
};

describe("TDD Tier 14 — Mejora integral UI/UX, claridad comercial y accesibilidad WCAG", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/v1/security/channel/handshake/")) {
        return new Response(JSON.stringify({ unavailable: true }), { status: 503 });
      }
      if (url.includes("/api/v1/cms/pages/garantia-y-certificacion/")) {
        return new Response(
          JSON.stringify({
            id: 2,
            slug: "garantia-y-certificacion",
            title: "Criterios de Selección y Certificación",
            summary: "Estándares de verificación documental, kilometraje y revisión visual previa.",
            body_markdown:
              "Los vehículos con sello **Certificado VÉRTICE** superan revisión documental.\n\nRecomendamos inspección presencial.",
            meta_title: "Certificación | VÉRTICE Motors",
            meta_description: "Estándares de certificación.",
            is_published: true,
            is_indexable: true,
            updated_at: "2026-10-29T10:00:00Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ authenticated: false }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
  });

  it("muestra texto visible «Comparar», etiqueta «DGT CERO» y separador de miles en 4 cifras (6.200 km y 1.170 €) y persiste selección en sessionStorage sin violaciones WCAG", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(
      <MemoryRouter>
        <PlatformProvider>
          <CompareProvider>
            <VehicleCard vehicle={SAMPLE_ELECTRIC_CAR} />
          </CompareProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("DGT CERO Emisiones")).toBeInTheDocument();
    expect(screen.getByText(/6\.200 km/)).toBeInTheDocument();
    expect(screen.getByText(/1\.170/)).toBeInTheDocument();
    expect(screen.getByText("Comparar")).toBeInTheDocument();

    const compareBtn = screen.getByRole("button", { name: /Añadir .* al comparador/i });
    await user.click(compareBtn);
    expect(screen.getByText("En comparador")).toBeInTheDocument();

    const axeResults = await axe.run(container);
    expect(axeResults.violations).toHaveLength(0);

    // Al remontar en la misma pestaña, la selección pública del comparador se conserva en sessionStorage
    unmount();
    render(
      <MemoryRouter>
        <PlatformProvider>
          <CompareProvider>
            <VehicleCard vehicle={SAMPLE_ELECTRIC_CAR} />
          </CompareProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    expect(screen.getByText("En comparador")).toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
  });

  it("presenta en /acceso beneficios claros del área de cliente y conmutador accesible de contraseña sin violaciones WCAG", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MemoryRouter initialEntries={["/acceso"]}>
        <PlatformProvider>
          <AuthProvider>
            <AuthPage />
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: /Acceso a su cuenta/i })).toBeInTheDocument();
    expect(screen.getByText(/Ventajas de tu espacio personal VÉRTICE/i)).toBeInTheDocument();

    const pwdInput = screen.getByLabelText("Contraseña") as HTMLInputElement;
    expect(pwdInput.type).toBe("password");

    const togglePwdBtn = screen.getByRole("button", { name: /Mostrar contraseña/i });
    await user.click(togglePwdBtn);
    expect(pwdInput.type).toBe("text");

    const axeResults = await axe.run(container);
    expect(axeResults.violations).toHaveLength(0);
  });

  it("renderiza páginas informativas CMS con énfasis tipográfico real y navegación rápida al catálogo sin violaciones WCAG", async () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/p/garantia-y-certificacion"]}>
        <PlatformProvider>
          <Routes>
            <Route path="/p/:slug" element={<PublicContentPage />} />
          </Routes>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByRole("heading", { name: /Criterios de Selección y Certificación/i })
    ).toBeInTheDocument();
    await waitFor(() => {
      const strongEl = container.querySelector("strong");
      expect(strongEl?.textContent).toContain("Certificado VÉRTICE");
    });
    expect(screen.getByRole("link", { name: /Explorar inventario verificado/i })).toBeInTheDocument();

    const axeResults = await axe.run(container);
    expect(axeResults.violations).toHaveLength(0);
  });
});
