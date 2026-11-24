import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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

const SAMPLE_VEHICLE = {
  public_id: "veh-mob-911",
  slug: "porsche-911-carrera-gts-mob",
  title: "Porsche 911 Carrera GTS",
  brand_name: "Porsche",
  model_name: "911 Carrera GTS",
  category_slug: "coches",
  category_name: "Coches",
  year: 2024,
  mileage_km: 5800,
  price_eur: 168900,
  monthly_from_eur: 1890,
  fuel_type: "gasolina",
  transmission: "automatico",
  power_cv: 480,
  province: "Madrid",
  city: "Madrid",
  status: "published",
  is_featured: true,
  is_favorited: false,
  primary_image: "",
  gallery_preview_urls: [],
  environmental_badge: { code: "C", label: "Etiqueta C (Verde)" },
};

describe("Tier 32 — Permanent sticky AdminStatusRibbon & mobile-first UX", () => {
  beforeEach(() => {
    clearApiMemoryCache();
    vi.restoreAllMocks();
  });

  it("pins AdminStatusRibbon and Header together inside .vm-sticky-chrome for admins while preserving the independent red/white button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-t32",
              user: {
                id: 1,
                email: "admin@vertice.es",
                full_name: "Sofía Directora",
                role_slug: "admin",
                role_name: "Administrador",
                mfa_enabled: true,
                requires_mfa: true,
                permissions: ["config.view", "config.edit", "listings.moderate"],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/status-ribbon/")) {
          return new Response(
            JSON.stringify({
              functional: {
                platform_mode: "Operativa",
                read_only: false,
                maintenance_active: false,
                published_listings: 14,
                draft_listings: 2,
                pending_requests: 1,
                active_users: 28,
                sanctioned_users: 0,
                open_reports: 0,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 1, next: null, previous: null, results: [SAMPLE_VEHICLE] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/");

    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon");
    const stickyChrome = container.querySelector(".vm-sticky-chrome");
    expect(stickyChrome).not.toBeNull();
    expect(stickyChrome!.contains(ribbon)).toBe(true);

    const header = container.querySelector("header.vm-luxury-header");
    expect(header).not.toBeNull();
    expect(stickyChrome!.contains(header)).toBe(true);

    // El header negro de administración aparece justo encima del header normal dentro del contenedor fijo común
    expect(stickyChrome!.firstElementChild).toBe(ribbon);
    expect(stickyChrome!.lastElementChild).toBe(header);

    await waitFor(() => {
      expect(within(ribbon).getByTestId("admin-sq-pending-requests")).toHaveTextContent("1");
    });
    expect(ribbon.textContent).toContain("Anuncios por revisar");
    expect(ribbon.textContent).toContain("Tasaciones por revisar");

    const adminBtn = within(ribbon).getByRole("link", { name: /Administración/i });
    expect(adminBtn.classList.contains("vm-admin-independent-btn")).toBe(true);
    expect((adminBtn as HTMLElement).style.marginLeft).toBe("auto");
    expect((adminBtn as HTMLElement).style.backgroundColor).toContain("rgba(220, 38, 38");
    expect((adminBtn as HTMLElement).style.color).toMatch(/^(#ffffff|rgb\(255,\s*255,\s*255\))$/i);

    await expectZeroAxeViolations(container);
  });

  it("renders mobile-first quick category pills on /catalogo without wiping container horizontal padding", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t32" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [
                { slug: "coches", name: "Coches" },
                { slug: "motos", name: "Motos" },
              ],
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
              count: 1,
              total_pages: 1,
              current_page: 1,
              page_size: 12,
              next: null,
              previous: null,
              results: [SAMPLE_VEHICLE],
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

    await screen.findByRole("heading", { name: "Porsche 911 Carrera GTS" });

    const catalogContainer = container.querySelector("main .vm-container") as HTMLElement | null;
    expect(catalogContainer).not.toBeNull();
    // Nunca debe sobrescribir padding-left/right con inline `padding: ... 0 ...`
    expect(catalogContainer!.style.paddingLeft).toBe("");
    expect(catalogContainer!.style.paddingRight).toBe("");

    const quickNav = screen.getByRole("group", { name: /Segmento rápido/i });
    const motosPill = within(quickNav).getByRole("button", { name: /^Motos$/i });
    await user.click(motosPill);

    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes("category=motos"))).toBe(true);
    });

    await expectZeroAxeViolations(container);
  });

  it("places the interactive login form ahead of secondary benefits on /acceso for mobile-first ergonomics and WCAG focus order", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t32" }), {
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

    const { container } = renderApp("/acceso");
    const authLayout = await waitFor(() => {
      const el = container.querySelector(".vm-auth-layout");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });

    const benefitsSection = screen.getByRole("region", { name: /Beneficios del área de cliente/i });
    const emailInput = screen.getByLabelText(/Correo electrónico/i);

    // El formulario interactivo aparece antes en el DOM que el bloque secundario de beneficios
    expect(
      Boolean(emailInput.compareDocumentPosition(benefitsSection) & Node.DOCUMENT_POSITION_FOLLOWING)
    ).toBe(true);
    expect(authLayout.children.length).toBe(2);

    await expectZeroAxeViolations(container);
  });

  it("renders a thumb-friendly mobile quick-action bar on /vehiculo/:slug with zero axe violations", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t32" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-mob/similar/")) {
          return new Response(JSON.stringify({ results: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-mob/appointment-slots/")) {
          return new Response(JSON.stringify({ slots: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-mob/")) {
          return new Response(JSON.stringify(SAMPLE_VEHICLE), {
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

    const { container } = renderApp("/vehiculo/porsche-911-carrera-gts-mob");
    await screen.findByRole("heading", { name: "Porsche 911 Carrera GTS", level: 1 });

    const quickBar = screen.getByRole("region", { name: /Acciones rápidas del vehículo/i });
    expect(quickBar).toBeInTheDocument();
    expect(within(quickBar).getByRole("button", { name: /Consultar/i })).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
