import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";

function renderWithProviders(initialRoute = "/") {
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
    rules: {
      // jsdom no computa lienzo gráfico real; el contraste cromático se verifica matemáticamente en servidor y tests dedicados
      "color-contrast": { enabled: false },
    },
  });
  expect(results.violations).toEqual([]);
}

describe("VÉRTICE Motors — Frontend UX, Accesibilidad (axe-core), Configurabilidad y Seguridad", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("renderiza portada con 0 violaciones WCAG (axe), sin tokens en localStorage y sin exponer aviso interno", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-1" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ id: 1, slug: "coches", name: "Coches", singular_name: "Coche", description: "", is_active: true, display_order: 1 }],
              brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "DE", category_slugs: ["coches"], is_active: true }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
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
              results: [
                {
                  public_id: "11111111-1111-1111-1111-111111111111",
                  slug: "porsche-911-carrera-gts-2024",
                  title: "Porsche 911 Carrera GTS Coupé PDK",
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_name: "Porsche",
                  brand_slug: "porsche",
                  model_name: "911 Carrera GTS",
                  year: 2024,
                  price_eur: 168900,
                  mileage_km: 9400,
                  power_cv: 480,
                  fuel_type: "gasolina",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Único propietario"],
                  dynamic_attributes: {},
                  primary_image: "/media/vehicles/porsche-911-gt.jpg",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-29T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/cms/faqs/")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    const { container } = renderWithProviders("/");

    await waitFor(() => {
      expect(screen.getByText(/Porsche 911 Carrera GTS Coupé PDK/i)).toBeInTheDocument();
    });

    expect(localStorage.length).toBe(0);
    expect(screen.queryByText(/Administración/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Aviso interno exclusivo/i)).not.toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("redirige fuera de /panel-admin a usuarios sin permisos sin consultar el endpoint restringido", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            mfaSatisfied: false,
            user: {
              public_id: "22222222-2222-2222-2222-222222222222",
              email: "comprador@test.local",
              full_name: "Marta Compradora",
              phone: "",
              city: "Cáceres",
              seller_type: "private",
              company_name: "",
              role_slug: "buyer",
              role_name: "Usuario Comprador",
              account_status: "active",
              email_verified: true,
              mfa_enabled: false,
              requires_mfa: false,
              marketing_opt_in: false,
              permissions: ["marketplace.favorite_listings"],
              created_at: "2026-10-29T10:00:00Z",
            },
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ results: [], categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchSpy);

    renderWithProviders("/panel-admin?tab=internal_notice");

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });

    const calledUrls = fetchSpy.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes("internal-legal-notice"))).toBe(false);
  });

  it("muestra el aviso interno versionado únicamente a administradores con permiso explícito", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              user: {
                public_id: "33333333-3333-3333-3333-333333333333",
                email: "superadmin@test.local",
                full_name: "SuperAdmin Test",
                phone: "",
                city: "Madrid",
                seller_type: "professional",
                company_name: "VÉRTICE",
                role_slug: "superadmin",
                role_name: "Superadministrador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: true,
                requires_mfa: true,
                marketing_opt_in: false,
                permissions: ["legal_internal.view_developer_liability_notice"],
                created_at: "2026-10-29T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/internal-legal-notice/")) {
          return new Response(
            JSON.stringify({
              title: "AVISO INTERNO VERIFICADO DESDE SERVIDOR",
              body: "Texto restringido entregado exclusivamente tras validación RBAC y MFA.",
              legal_review_advisory: "Revisar con asesoría jurídica.",
              current_version: 1,
              updated_at: "2026-10-29T10:00:00Z",
              can_edit: true,
              versions: [
                {
                  version_number: 1,
                  title: "AVISO INTERNO VERIFICADO DESDE SERVIDOR",
                  body: "Texto restringido",
                  legal_review_advisory: "Revisar",
                  change_reason: "Inicial",
                  changed_by_identifier: "system_seed",
                  created_at: "2026-10-29T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [], categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/panel-admin?tab=internal_notice");

    await waitFor(() => {
      expect(screen.getByText(/AVISO INTERNO VERIFICADO DESDE SERVIDOR/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("valida accesibilidad WCAG (axe) en catálogo filtrable y pantalla de acceso MFA/registro", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            authenticated: false,
            count: 0,
            total_pages: 1,
            current_page: 1,
            page_size: 12,
            results: [],
            categories: [],
            brands: [],
            models: [],
            dynamicAttributes: [],
          }),
          { status: 200 }
        )
      )
    );

    const catalogRender = renderWithProviders("/catalogo");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Catálogo de vehículos/i })).toBeInTheDocument();
    });
    await expectZeroAxeViolations(catalogRender.container);
    catalogRender.unmount();

    const authRender = renderWithProviders("/acceso");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Acceso a su cuenta/i })).toBeInTheDocument();
    });
    await expectZeroAxeViolations(authRender.container);
  });
});
