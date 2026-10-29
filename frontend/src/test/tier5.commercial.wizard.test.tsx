import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { resetCryptoChannelForTests } from "../api/client";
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
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

describe("VÉRTICE Motors — Tier 5: Distintivo DGT, Hoja de Compra Segura, Tasador Vendedor y Admin 0% JSON", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetCryptoChannelForTests();
  });

  it("muestra en catálogo el distintivo ambiental DGT, cuota mensual desde servidor y chips visuales de filtros activos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t5" }), { status: 200 });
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
                  public_id: "99999999-9999-9999-9999-999999999999",
                  slug: "porsche-taycan-4s-2025",
                  title: "Porsche Taycan 4S Performance Plus",
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_name: "Porsche",
                  brand_slug: "porsche",
                  model_name: "Taycan 4S",
                  year: 2025,
                  price_eur: 98500,
                  monthly_from_eur: 985,
                  mileage_km: 5200,
                  power_cv: 544,
                  fuel_type: "electrico",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Certificado VÉRTICE"],
                  dynamic_attributes: {},
                  environmental_badge: {
                    code: "0",
                    label: "Etiqueta CERO Emisiones",
                    zbe_summary: "Acceso libre sin restricciones en ZBE.",
                  },
                  primary_image: "/media/vehicles/taycan-performance.jpg",
                  is_featured: true,
                  status: "published",
                  status_label: "Publicado",
                  allowed_actions: [],
                  is_favorited: false,
                  published_at: "2026-10-28T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response("{}", { status: 200 });
      })
    );

    const { container } = renderWithProviders("/catalogo?category=coches");

    await waitFor(() => {
      expect(screen.getByText(/Porsche Taycan 4S Performance Plus/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/DGT 0|CERO Emisiones/i)).toBeInTheDocument();
    expect(screen.getByText(/Desde.*985/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Quitar filtro Tipo: Coches/i })).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("genera en servidor la Hoja Informativa de Compra Segura en la ficha del vehículo con pasos legales en español llano", async () => {
    let dossierCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-d" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/taycan-dossier/dossier/") && init?.method === "POST") {
          dossierCalled = true;
          return new Response(
            JSON.stringify({
              vehicle: {
                slug: "taycan-dossier",
                title: "Porsche Taycan 4S",
                brand_name: "Porsche",
                model_name: "Taycan 4S",
                year: 2025,
                mileage_km: 5000,
                power_cv: 544,
                city: "Madrid",
                province: "Madrid",
                price_eur: 98500,
              },
              environmental_badge: {
                code: "0",
                label: "Etiqueta CERO Emisiones",
                zbe_summary: "Acceso y estacionamiento libre sin restricciones en Zonas de Bajas Emisiones (ZBE).",
              },
              quote: {
                regions_available: ["Madrid"],
                terms_available_months: [60],
                transfer: {
                  price_eur: 98500,
                  region: "Madrid",
                  sale_mode: "dealer",
                  itp_rate_pct: 0,
                  estimated_tax_base_eur: 78800,
                  itp_tax_eur: 0,
                  dgt_fee_eur: 55,
                  total_acquisition_eur: 98555,
                },
                financing: {
                  price_eur: 98500,
                  down_payment_pct: 20,
                  down_payment_eur: 19700,
                  principal_eur: 78800,
                  months: 60,
                  tin_pct: 6.45,
                  tae_pct: 7.25,
                  opening_fee_pct: 1.5,
                  opening_fee_eur: 1182,
                  monthly_installment_eur: 1540,
                  total_interest_eur: 13600,
                  total_owed_eur: 93582,
                },
              },
              buyer_checklist: [
                {
                  step: 1,
                  title: "Solicitar informe oficial de la DGT",
                  detail: "Confirma que la matrícula está libre de cargas antes de entregar señal.",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/taycan-dossier/")) {
          return new Response(
            JSON.stringify({
              public_id: "88888888-8888-8888-8888-888888888888",
              slug: "taycan-dossier",
              title: "Porsche Taycan 4S",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Taycan 4S",
              year: 2025,
              price_eur: 98500,
              monthly_from_eur: 985,
              mileage_km: 5000,
              power_cv: 544,
              fuel_type: "electrico",
              transmission: "automatico",
              color: "Negro Jet",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: ["Certificado VÉRTICE"],
              dynamic_attributes: {},
              environmental_badge: {
                code: "0",
                label: "Etiqueta CERO Emisiones",
                zbe_summary: "Acceso y estacionamiento libre sin restricciones en Zonas de Bajas Emisiones (ZBE).",
              },
              primary_image: "/media/vehicles/taycan-performance.jpg",
              images: [],
              price_history: [],
              seller: { display_name: "Centro Oficial Madrid", seller_type: "dealer", city: "Madrid", dealer_verified: true },
              is_featured: true,
              status: "published",
              is_favorited: false,
              is_owner: false,
              moderation_notes: "",
              description: "Unidad eléctrica certificada.",
              published_at: "2026-10-28T10:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/vehiculo/taycan-dossier");

    await waitFor(() => {
      expect(screen.getByText(/Etiqueta CERO Emisiones/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Ver hoja de compra segura/i }));

    await waitFor(() => {
      expect(dossierCalled).toBe(true);
    });
    expect(screen.getByText(/Solicitar informe oficial de la DGT/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("ofrece asistente automático de tasación y título recomendado al publicar un anuncio y editores 100 % visuales en Admin", async () => {
    let valuationCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-seller",
              user: {
                public_id: "55555555-5555-5555-5555-555555555555",
                email: "vendedor@test.local",
                full_name: "Carlos Vendedor",
                phone: "+34 611 222 333",
                city: "Madrid",
                seller_type: "private",
                company_name: "",
                role_slug: "seller",
                role_name: "Vendedor",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["marketplace.create_listings", "marketplace.favorite"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/valuation-estimate/") && init?.method === "POST") {
          valuationCalled = true;
          return new Response(
            JSON.stringify({
              min_recommended_eur: 58000,
              ideal_recommended_eur: 63500,
              max_recommended_eur: 69000,
              suggested_title: "Porsche Macan S 380 CV Automático (2024)",
              environmental_badge: {
                code: "C",
                label: "Etiqueta C (Verde)",
                zbe_summary: "Circulación permitida en ZBE.",
              },
              comparable_count: 4,
              explanation_es: "Rango orientativo calculado por nuestro servidor combinando 4 anuncios comparables.",
            }),
            { status: 200 }
          );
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
        return new Response(JSON.stringify({ results: [], sessions: [], unread_count: 0 }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/mi-cuenta?tab=listings");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Nuevo anuncio/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Nuevo anuncio/i }));
    fireEvent.click(screen.getByRole("button", { name: /Calcular precio recomendado y título/i }));

    await waitFor(() => {
      expect(valuationCalled).toBe(true);
    });
    expect(screen.getByText(/Porsche Macan S 380 CV Automático \(2024\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Aplicar precio y título recomendados/i }));
    expect((screen.getByLabelText(/Titular comercial del anuncio/i) as HTMLInputElement).value).toBe(
      "Porsche Macan S 380 CV Automático (2024)"
    );

    await expectZeroAxeViolations(container);
  });

  it("sustituye editores JSON por controles 100 % visuales en español para menús y opciones de Administración", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-admin",
              user: {
                public_id: "66666666-6666-6666-6666-666666666666",
                email: "admin@test.local",
                full_name: "Elena Administradora",
                phone: "",
                city: "Madrid",
                seller_type: "private",
                company_name: "",
                role_slug: "admin",
                role_name: "Administrador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: true,
                requires_mfa: true,
                marketing_opt_in: false,
                permissions: ["config.view_admin", "config.edit_content_pages"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/config/")) {
          return new Response(
            JSON.stringify({
              publishedVersion: 3,
              hasUnpublishedChanges: false,
              updatedAt: "2026-10-29T10:00:00Z",
              sectionsMeta: [
                {
                  key: "content_pages",
                  order: 3,
                  title: "Textos y navegación",
                  permission: "config.edit_content_pages",
                  public: true,
                  requiresReauth: false,
                },
              ],
              published: {
                content_pages: {
                  announcement_enabled: true,
                  announcement_text: "Atención en toda España",
                  header_links: [{ label: "Catálogo", href: "/catalogo" }],
                },
              },
              draft: {
                content_pages: {
                  announcement_enabled: true,
                  announcement_text: "Atención en toda España",
                  header_links: [{ label: "Catálogo", href: "/catalogo" }],
                },
              },
              versions: [],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/panel-admin?tab=config");

    await waitFor(() => {
      expect(screen.getByLabelText(/Texto del enlace #1/i)).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /Añadir enlace al menú/i })).toBeInTheDocument();
    expect(container.querySelectorAll("textarea").length).toBe(0);

    await expectZeroAxeViolations(container);
  });
});
