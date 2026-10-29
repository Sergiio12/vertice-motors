import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiRequest, ApiRequestError, resetCryptoChannelForTests } from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { CatalogPage } from "../pages/CatalogPage";
import { ComparePage } from "../pages/ComparePage";
import type { VehicleListing } from "../types/domain";
import React, { useEffect } from "react";

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

const CompareSeeder: React.FC<{ items: VehicleListing[]; children: React.ReactNode }> = ({ items, children }) => {
  const { compared, toggleCompare } = useCompare();
  useEffect(() => {
    if (compared.length === 0) {
      items.forEach((it) => toggleCompare(it));
    }
  }, [compared.length, items, toggleCompare]);
  return <>{children}</>;
};

describe("VÉRTICE Motors — Tier 8: Integridad SHA-256 WebCrypto, Asesor Guiado en 3 Pasos y Comparador Ejecutivo con TCO", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetCryptoChannelForTests();
    window.localStorage.clear();
  });

  it("verifica la firma X-Vertice-Content-SHA256 con WebCrypto y bloquea respuestas manipuladas en tránsito", async () => {
    const validBody = JSON.stringify({ status: "ok", count: 3 });
    const validHash = await sha256Hex(validBody);

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/tampered/")) {
          return new Response(JSON.stringify({ status: "hacked", price_eur: 1 }), {
            status: 200,
            headers: {
              "Content-Type": "application/json",
              "X-Vertice-Content-SHA256": "0".repeat(64),
            },
          });
        }
        return new Response(validBody, {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "X-Vertice-Content-SHA256": validHash,
          },
        });
      })
    );

    const okData = await apiRequest<{ status: string; count: number }>("/api/v1/health/");
    expect(okData.count).toBe(3);

    await expect(apiRequest("/api/v1/catalog/tampered/")).rejects.toMatchObject({
      code: "integrity_mismatch",
    } satisfies Partial<ApiRequestError>);
  });

  it("ofrece en el Catálogo el Asesor Guiado en 3 pasos (100 % Backend) con porcentaje de encaje y motivos claros", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null, csrfToken: "csrf-t8" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [{ slug: "coches", name: "Coches", singular_name: "Coche" }],
              brands: [{ slug: "toyota", name: "Toyota", category_slugs: ["coches"] }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/advisor/")) {
          return new Response(
            JSON.stringify({
              usage_profile: "ciudad_diario",
              payment_mode: "monthly",
              effective_max_vehicle_price_eur: 26400,
              needs_zbe_access: true,
              advisor_summary_es:
                "Hemos analizado el inventario publicado para moverte a diario por ciudad con un presupuesto real de hasta 26.400 € priorizando acceso libre a Zonas de Bajas Emisiones.",
              results: [
                {
                  public_id: "88888888-8888-8888-8888-888888888881",
                  slug: "toyota-corolla-hybrid-eco-2024",
                  title: "Toyota Corolla Hybrid Automático ECO",
                  status: "published",
                  is_featured: true,
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_slug: "toyota",
                  brand_name: "Toyota",
                  model_name: "Corolla Hybrid",
                  year: 2024,
                  price_eur: 24900,
                  monthly_from_eur: 299,
                  mileage_km: 9500,
                  power_cv: 140,
                  fuel_type: "hibrido",
                  transmission: "automatico",
                  province: "Cáceres",
                  city: "Cáceres",
                  commercial_tags: ["Etiqueta ECO"],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_favorited: false,
                  match_score_pct: 96,
                  match_reasons_es: [
                    "Cuota orientativa desde 299 €/mes dentro de tu presupuesto cómodo.",
                    "Etiqueta ECO ideal para uso diario urbano y estacionamiento bonificado.",
                  ],
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 0, page: 1, page_size: 12, total_pages: 1, results: [] }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/catalogo" element={<CatalogPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const openBtn = await screen.findByRole("button", { name: /Ayúdame a elegir en 3 pasos/i });
    fireEvent.click(openBtn);

    const runBtn = await screen.findByRole("button", { name: /Ver vehículos recomendados para mí/i });
    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(screen.getByText(/96 % de encaje/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Toyota Corolla Hybrid Automático ECO/i)).toBeInTheDocument();
    expect(screen.getByText(/Etiqueta ECO ideal para uso diario urbano/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("muestra en el Comparador el veredicto ejecutivo del servidor, cuota mensual y gasto anual TCO sin imágenes rotas", async () => {
    const sampleItems: VehicleListing[] = [
      {
        public_id: "77777777-7777-7777-7777-777777777771",
        slug: "bmw-i4-edrive40-2024",
        title: "BMW i4 Eléctrico 2024",
        status: "published",
        is_featured: true,
        category_slug: "coches",
        category_name: "Coches",
        brand_slug: "bmw",
        brand_name: "BMW",
        model_name: "i4",
        year: 2024,
        price_eur: 48900,
        monthly_from_eur: 587,
        mileage_km: 11000,
        power_cv: 340,
        fuel_type: "electrico",
        transmission: "automatico",
        province: "Madrid",
        city: "Madrid",
        commercial_tags: [],
        dynamic_attributes: {},
        environmental_badge: {
          code: "0",
          label: "Etiqueta CERO Emisiones",
          zbe_summary: "Acceso libre.",
        },
        primary_image: "",
        is_favorited: false,
        published_at: "2026-10-01T10:00:00Z",
      },
      {
        public_id: "77777777-7777-7777-7777-777777777772",
        slug: "bmw-m3-competition-2024",
        title: "BMW M3 Competition 510 CV",
        status: "published",
        is_featured: true,
        category_slug: "coches",
        category_name: "Coches",
        brand_slug: "bmw",
        brand_name: "BMW",
        model_name: "M3",
        year: 2024,
        price_eur: 92500,
        monthly_from_eur: 1111,
        mileage_km: 6000,
        power_cv: 510,
        fuel_type: "gasolina",
        transmission: "automatico",
        province: "Madrid",
        city: "Madrid",
        commercial_tags: [],
        dynamic_attributes: {},
        environmental_badge: {
          code: "C",
          label: "Etiqueta C (Verde)",
          zbe_summary: "Circulación permitida.",
        },
        primary_image: "",
        is_favorited: false,
        published_at: "2026-10-01T10:00:00Z",
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null, csrfToken: "csrf-t8" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/compare/")) {
          return new Response(
            JSON.stringify({
              vehicles: sampleItems,
              highlights: {
                best_price_public_id: sampleItems[0].public_id,
                lowest_mileage_public_id: sampleItems[1].public_id,
                highest_power_public_id: sampleItems[1].public_id,
                newest_year_public_id: sampleItems[0].public_id,
                lowest_monthly_public_id: sampleItems[0].public_id,
                lowest_tco_public_id: sampleItems[0].public_id,
                price_per_cv_eur: {
                  [sampleItems[0].public_id]: 144,
                  [sampleItems[1].public_id]: 181,
                },
                annual_tco_eur: {
                  [sampleItems[0].public_id]: 1120,
                  [sampleItems[1].public_id]: 3480,
                },
                verdict_es:
                  "Para ajustar tu presupuesto mensual, BMW i4 Eléctrico 2024 ofrece el precio y la cuota más accesibles; en gasto anual destaca con 1.120 €/año.",
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/comparar"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CompareSeeder items={sampleItems}>
                <Routes>
                  <Route path="/comparar" element={<ComparePage />} />
                </Routes>
              </CompareSeeder>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Para ajustar tu presupuesto mensual, BMW i4 Eléctrico 2024/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Menor gasto anual/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
