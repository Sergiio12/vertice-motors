import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";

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

describe("Tier 19 — Localidades sin Duplicar, Bloques Editoriales CMS y Edición Rápida del Vendedor", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("muestra localidades calculadas en servidor sin duplicar en tarjetas del catálogo con 0 violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t19" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
            status: 200,
          });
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
              results: [
                {
                  public_id: "22222222-2222-2222-2222-222222222222",
                  slug: "porsche-911-carrera-gts",
                  title: "Porsche 911 Carrera GTS Coupé PDK",
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_name: "Porsche",
                  brand_slug: "porsche",
                  model_name: "911 Carrera GTS",
                  year: 2024,
                  price_eur: 168900,
                  monthly_from_eur: 1805,
                  mileage_km: 9400,
                  power_cv: 480,
                  fuel_type: "gasolina",
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  location_label_es: "Madrid",
                  commercial_tags: ["Único propietario"],
                  dynamic_attributes: {},
                  primary_image: "/media/vehicles/porsche-911-gt.jpg",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-20T10:00:00Z",
                },
                {
                  public_id: "11111111-1111-1111-1111-111111111111",
                  slug: "triumph-thruxton-rs",
                  title: "Triumph Thruxton RS Edición Verde Competición",
                  category_slug: "motos",
                  category_name: "Motos",
                  brand_name: "Triumph",
                  brand_slug: "triumph",
                  model_name: "Thruxton RS",
                  year: 2024,
                  price_eur: 16800,
                  monthly_from_eur: 180,
                  mileage_km: 4300,
                  power_cv: 105,
                  fuel_type: "gasolina",
                  transmission: "manual",
                  province: "Sevilla",
                  city: "Sevilla",
                  location_label_es: "Sevilla",
                  commercial_tags: ["Único propietario"],
                  dynamic_attributes: {},
                  primary_image: "/media/vehicles/ducati-panigale.jpg",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-20T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderApp("/catalogo");

    expect(await screen.findByText("Porsche 911 Carrera GTS Coupé PDK")).toBeInTheDocument();
    expect(screen.queryByText("Madrid, Madrid")).not.toBeInTheDocument();
    expect(screen.queryByText("Sevilla, Sevilla")).not.toBeInTheDocument();
    expect(screen.getByText("Sevilla")).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("renderiza bloques editoriales CMS estructurados y permite al vendedor editar su anuncio en línea sin jerga criptográfica", async () => {
    let patchPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method || "GET").toUpperCase();

        if (url.includes("/api/v1/cms/pages/sobre-nosotros/")) {
          return new Response(
            JSON.stringify({
              id: 1,
              slug: "sobre-nosotros",
              title: "Sobre VÉRTICE Motors",
              summary: "Plataforma especializada en compra-venta transparente de coches y motocicletas.",
              body_markdown: "## Qué revisamos antes de publicar\n\n- Historial oficial verificado",
              reading_time_label_es: "Lectura rápida · 1 min",
              content_blocks: [
                { type: "heading", text: "Qué revisamos antes de publicar" },
                { type: "bullet_list", items: ["Historial oficial verificado", "Fotografías reales validadas"] },
              ],
              is_published: true,
              updated_at: "2026-10-30T08:00:00Z",
            }),
            { status: 200 }
          );
        }

        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-seller",
              user: {
                id: 5,
                email: "vendedor.demo@verticemotors.local",
                full_name: "Javier Ortega",
                role_slug: "seller",
                role_name: "Vendedor",
                seller_type: "professional",
                company_name: "Vértice Selección Madrid Norte",
                city: "Madrid",
                phone: "+34 600 111 222",
                mfa_enabled: true,
                requires_mfa: false,
                permissions: ["marketplace.create_listings"],
              },
            }),
            { status: 200 }
          );
        }

        if (url.includes("/api/v1/seller/listings/dddddddd-dddd-dddd-dddd-dddddddddddd/") && method === "PATCH") {
          patchPayload = JSON.parse(String(init?.body || "{}"));
          return new Response(
            JSON.stringify({
              public_id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
              slug: "ducati-monster-sp",
              title: String(patchPayload?.title || "Ducati Monster SP Termignoni Homologado"),
              price_eur: Number(patchPayload?.price_eur || 14500),
              mileage_km: 1900,
              year: 2025,
              city: "Valencia",
              province: "Valencia",
              status: "pending_moderation",
              status_label: "En revisión",
            }),
            { status: 200 }
          );
        }

        if (url.includes("/api/v1/seller/listings/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
                  slug: "ducati-monster-sp",
                  title: "Ducati Monster SP Termignoni Homologado",
                  category_slug: "motos",
                  category_name: "Motos",
                  brand_name: "Ducati",
                  brand_slug: "ducati",
                  model_name: "Monster SP",
                  year: 2025,
                  price_eur: 14950,
                  mileage_km: 1900,
                  power_cv: 111,
                  fuel_type: "gasolina",
                  transmission: "manual",
                  province: "Valencia",
                  city: "Valencia",
                  description: "Unidad revisada en servicio oficial con escape homologado y neumáticos nuevos.",
                  commercial_tags: [],
                  dynamic_attributes: {},
                  primary_image: "/media/vehicles/ducati-panigale.jpg",
                  is_featured: false,
                  status: "pending_moderation",
                  status_label: "En revisión",
                  is_favorited: false,
                  published_at: null,
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (url.includes("/api/v1/seller/dashboard-summary/")) {
          return new Response(
            JSON.stringify({
              published_count: 1,
              pending_moderation_count: 1,
              draft_count: 0,
              sold_count: 0,
              total_portfolio_eur: 14950,
              favorites_received_count: 2,
              unanswered_inquiries_count: 0,
              pending_appointments_count: 0,
              action_tips_es: ["Tienes 1 anuncio en revisión comercial; te avisaremos en cuanto quede publicado."],
            }),
            { status: 200 }
          );
        }

        if (url.includes("/api/v1/auth/sessions/")) {
          return new Response(JSON.stringify({ sessions: [] }), { status: 200 });
        }

        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const cmsRender = renderApp("/p/sobre-nosotros");
    expect(await screen.findByRole("heading", { name: "Qué revisamos antes de publicar" })).toBeInTheDocument();
    expect(screen.getByText("Historial oficial verificado")).toBeInTheDocument();
    await expectZeroAxeViolations(cmsRender.container);
    cmsRender.unmount();

    const sellerRender = renderApp("/mi-cuenta");
    expect(await screen.findByText("Ducati Monster SP Termignoni Homologado")).toBeInTheDocument();
    expect(screen.getByText(/1\.900 km/)).toBeInTheDocument();

    const editBtn = screen.getByRole("button", { name: /Modificar datos/i });
    fireEvent.click(editBtn);

    const priceInput = await screen.findByLabelText(/Precio de venta \(€\)/i);
    fireEvent.change(priceInput, { target: { value: "14500" } });
    fireEvent.click(screen.getByRole("button", { name: /Guardar actualización/i }));

    await waitFor(() => {
      expect(patchPayload).not.toBeNull();
      expect(patchPayload?.price_eur).toBe(14500);
    });

    fireEvent.click(screen.getByRole("button", { name: /Perfil y sesiones/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Argon2id/i)).not.toBeInTheDocument();
    });

    await expectZeroAxeViolations(sellerRender.container);
  });
});
