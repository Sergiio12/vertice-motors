import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";
import { clearApiMemoryCache } from "../api/client";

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

const MULTI_PHOTO_CAR = {
  public_id: "veh-t33-gt3",
  slug: "porsche-911-gt3-t33-test",
  title: "Porsche 911 GT3 Touring",
  brand_name: "Porsche",
  model_name: "911 GT3 Touring",
  category_slug: "coches",
  category_name: "Coches",
  year: 2024,
  mileage_km: 4100,
  price_eur: 214900,
  monthly_from_eur: 2290,
  fuel_type: "gasolina",
  transmission: "manual",
  power_cv: 510,
  province: "Madrid",
  city: "Madrid",
  status: "published",
  is_featured: true,
  is_favorited: false,
  primary_image: "https://example.test/gt3-1.jpg",
  gallery_preview_urls: [
    "https://example.test/gt3-1.jpg",
    "https://example.test/gt3-2.jpg",
    "https://example.test/gt3-3.jpg",
  ],
  environmental_badge: { code: "C", label: "Etiqueta C (Verde)" },
};

const SECOND_CAR = {
  ...MULTI_PHOTO_CAR,
  public_id: "veh-t33-taycan",
  slug: "porsche-taycan-gts-t33-test",
  title: "Porsche Taycan GTS Sport Turismo",
  model_name: "Taycan GTS",
  price_eur: 138500,
  monthly_from_eur: 1480,
  fuel_type: "electrico",
  transmission: "automatico",
  environmental_badge: { code: "0", label: "Etiqueta 0 Emisiones" },
};

describe("Tier 33 — Native touch-swipe gallery, sticky compare sheet, filter apply drawer & mobile backdrop", () => {
  beforeEach(() => {
    clearApiMemoryCache();
    sessionStorage.clear();
    document.body.style.overflow = "";
    vi.restoreAllMocks();
  });

  it("supports touch-swipe gestures and inline photo counter on /vehiculo/:slug with zero axe violations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t33" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/similar/")) {
          return new Response(JSON.stringify({ results: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/available-slots/")) {
          return new Response(JSON.stringify({ slots: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-gt3-t33-test/")) {
          return new Response(JSON.stringify(MULTI_PHOTO_CAR), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/vehiculo/porsche-911-gt3-t33-test");
    await screen.findByRole("heading", { name: "Porsche 911 GT3 Touring", level: 1 });

    const stage = screen.getByTestId("vehicle-gallery-stage");
    expect(within(stage).getByText("1 / 3")).toBeInTheDocument();

    // Deslizar el dedo hacia la izquierda avanza a la foto 2 / 3
    fireEvent.touchStart(stage, { touches: [{ clientX: 280, clientY: 160 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 90, clientY: 165 }] });

    await waitFor(() => {
      expect(within(stage).getByText("2 / 3")).toBeInTheDocument();
    });

    // Deslizar hacia la derecha regresa a la foto 1 / 3
    fireEvent.touchStart(stage, { touches: [{ clientX: 90, clientY: 160 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 275, clientY: 162 }] });

    await waitFor(() => {
      expect(within(stage).getByText("1 / 3")).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("provides a thumb-friendly 'Ver resultados' footer button inside catalog filters that collapses the drawer on tap", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t33" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches" }],
              brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({
              count: 2,
              total_pages: 1,
              current_page: 1,
              page_size: 12,
              next: null,
              previous: null,
              results: [MULTI_PHOTO_CAR, SECOND_CAR],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    const { container } = renderApp("/catalogo");
    await screen.findByRole("heading", { name: "Porsche 911 GT3 Touring" });

    // Si en el entorno de test está plegado, lo abrimos primero
    const existingPanel = screen.queryByRole("region", { name: /Filtros del catálogo/i });
    if (!existingPanel) {
      await user.click(screen.getByRole("button", { name: /Mostrar filtros/i }));
    }

    const filterRegion = screen.getByRole("region", { name: /Filtros del catálogo/i });
    const applyBtn = within(filterRegion).getByRole("button", { name: /Ver resultados/i });
    expect(applyBtn).toHaveTextContent("2");

    await user.click(applyBtn);
    expect(screen.queryByRole("region", { name: /Filtros del catálogo/i })).toBeNull();

    await expectZeroAxeViolations(container);
  });

  it("pins sticky specification headers in CompareModal and renders a compact single-rail CompareDock", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t33" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/compare/")) {
          return new Response(
            JSON.stringify({
              vehicles: [MULTI_PHOTO_CAR, SECOND_CAR],
              decision_summary_es: ["Comparativa lista para decisión."],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({
              count: 2,
              total_pages: 1,
              current_page: 1,
              page_size: 12,
              next: null,
              previous: null,
              results: [MULTI_PHOTO_CAR, SECOND_CAR],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    const { container } = renderApp("/catalogo");
    await screen.findByRole("heading", { name: "Porsche 911 GT3 Touring" });

    const compareBtns = screen.getAllByRole("button", { name: /Añadir .* al comparador/i });
    await user.click(compareBtns[0]);
    await user.click(compareBtns[1]);

    const dock = screen.getByRole("complementary", { name: /Selección activa del comparador/i });
    expect(dock.querySelector(".vm-pill-rail")).not.toBeNull();

    await user.click(within(dock).getByRole("button", { name: /Abrir comparador/i }));

    const dialog = await screen.findByRole("dialog", { name: /Comparador de vehículos/i });
    const stickyHeaderCell = dialog.querySelector("th.vm-compare-sticky-col");
    expect(stickyHeaderCell).not.toBeNull();

    await expectZeroAxeViolations(container);
  });

  it("locks body scroll and closes the mobile navigation drawer when tapping its backdrop", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t33" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    const { container } = renderApp("/");

    const toggleBtn = await screen.findByRole("button", { name: /Abrir menú/i });
    await user.click(toggleBtn);

    expect(document.getElementById("vm-mobile-drawer")).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");

    const backdrop = screen.getByTestId("mobile-drawer-backdrop");
    await expectZeroAxeViolations(container);

    await user.click(backdrop);
    expect(document.getElementById("vm-mobile-drawer")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("renders swipeable .vm-pill-rail category filters on /ayuda and sticky quick-save bar in /panel-admin?tab=config", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-t33-admin",
              user: {
                id: 1,
                email: "admin@vertice.local",
                full_name: "Admin VÉRTICE",
                role_slug: "admin",
                role_name: "Administrador",
                mfa_enabled: true,
                mfa_verified: true,
                permissions: [
                  "config.view_admin",
                  "moderation.review_listings",
                  "catalog.manage_schema",
                  "cms.manage_content",
                  "users.view_directory",
                ],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/status-ribbon/")) {
          return new Response(
            JSON.stringify({
              published_listings: 12,
              pending_moderation: 0,
              open_reports: 0,
              active_users: 4,
              published_config_version: 2,
              has_unpublished_config: false,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/config/")) {
          return new Response(
            JSON.stringify({
              publishedVersion: 2,
              hasUnpublishedChanges: false,
              updatedAt: "2026-11-01T10:00:00Z",
              sectionsMeta: [
                {
                  key: "visual_identity",
                  order: 1,
                  title: "Identidad visual",
                  public: true,
                  requiresReauth: false,
                },
              ],
              published: {
                visual_identity: {
                  brand_name: "VÉRTICE Motors",
                  bg_primary: "#0A0D0B",
                  brand_accent: "#B8F23A",
                  text_primary: "#F4F7F5",
                  text_secondary: "#A5B4AC",
                  text_on_accent: "#0A0D0B",
                },
              },
              draft: {
                visual_identity: {
                  brand_name: "VÉRTICE Motors",
                  bg_primary: "#0A0D0B",
                  brand_accent: "#B8F23A",
                  text_primary: "#F4F7F5",
                  text_secondary: "#A5B4AC",
                  text_on_accent: "#0A0D0B",
                },
              },
              versions: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const user = userEvent.setup();
    const helpRender = renderApp("/ayuda");
    const topicGroup = await screen.findByRole("group", { name: /Filtrar guía por tema/i });
    expect(topicGroup.classList.contains("vm-pill-rail")).toBe(true);
    await expectZeroAxeViolations(helpRender.container);
    helpRender.unmount();

    const adminRender = renderApp("/panel-admin?tab=config");
    await screen.findByRole("heading", { name: "Identidad visual", level: 2 });

    expect(
      screen.queryByRole("region", { name: /Acciones rápidas de guardado y publicación/i })
    ).toBeNull();

    // Aplicar un preset curado marca la sección con edición local y muestra la barra flotante de guardado
    await user.click(screen.getByRole("button", { name: /Oro Gran Turismo/i }));

    const quickSaveRegion = await screen.findByRole("region", {
      name: /Acciones rápidas de guardado y publicación/i,
    });
    expect(within(quickSaveRegion).getByRole("button", { name: /Guardar borrador/i })).toBeInTheDocument();
    await expectZeroAxeViolations(adminRender.container);
  });
});
