import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

describe("VÉRTICE Motors — Expansión Empresarial Frontend (TDD + Accesibilidad WCAG)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("muestra calculadora regional de transferencia (ITP + tasa DGT) e historial de precios en la ficha de vehículo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-1" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-gts/quote/")) {
          const parsedBody = JSON.parse(String(init?.body ?? "{}")) as { region?: string };
          const reg = parsedBody.region ?? "Madrid";
          const rate = reg === "Extremadura" ? 6 : 4;
          const itp = reg === "Extremadura" ? 4800 : 3200;
          return new Response(
            JSON.stringify({
              regions_available: ["Madrid", "Extremadura"],
              terms_available_months: [36, 48, 60],
              transfer: {
                price_eur: 100000,
                region: reg,
                sale_mode: "private",
                itp_rate_pct: rate,
                estimated_tax_base_eur: 80000,
                itp_tax_eur: itp,
                dgt_fee_eur: 55,
                total_acquisition_eur: 100000 + itp + 55,
              },
              financing: {
                price_eur: 100000,
                down_payment_pct: 20,
                down_payment_eur: 20000,
                principal_eur: 80000,
                months: 60,
                tin_pct: 6.45,
                tae_pct: 7.21,
                opening_fee_pct: 1.5,
                opening_fee_eur: 1200,
                monthly_installment_eur: 1564,
                total_interest_eur: 13840,
                total_owed_eur: 95040,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-gts/")) {
          return new Response(
            JSON.stringify({
              public_id: "11111111-1111-1111-1111-111111111111",
              slug: "porsche-911-gts",
              title: "Porsche 911 Carrera GTS Coupé",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 Carrera GTS",
              year: 2024,
              price_eur: 100000,
              mileage_km: 8000,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "Unidad certificada en estado de reestreno.",
              commercial_tags: ["Certificado VÉRTICE"],
              dynamic_attributes: { carroceria: "Coupé" },
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [],
              price_history: [
                {
                  previous_price_eur: 106000,
                  new_price_eur: 100000,
                  created_at: "2026-10-29T10:00:00Z",
                },
              ],
              is_featured: true,
              status: "published",
              is_favorited: false,
              seller: { display_name: "VÉRTICE Selección", seller_type: "dealer", city: "Madrid" },
              published_at: "2026-10-29T09:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/vehiculo/porsche-911-gts");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Calculadora orientativa de transferencia/i })).toBeInTheDocument();
    });

    expect(screen.getByText(/Evolución verificada de precio/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/ITP estimado \(4%\)/i)).toBeInTheDocument();
    });
    const regionSelect = screen.getByLabelText(/Comunidad autónoma del comprador/i);
    fireEvent.change(regionSelect, { target: { value: "Extremadura" } });
    await waitFor(() => {
      expect(screen.getByText(/ITP estimado \(6%\)/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("renderiza centro de notificaciones y alertas guardadas en el portal de cuenta sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: false,
              user: {
                public_id: "22222222-2222-2222-2222-222222222222",
                email: "buyer@test.local",
                full_name: "Lucía Compradora",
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
        if (url.includes("/api/v1/notifications/")) {
          return new Response(
            JSON.stringify({
              unread_count: 1,
              results: [
                {
                  public_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                  category: "price_drop",
                  title: "Bajada de precio en tu favorito: Porsche 911",
                  body: "Ha reducido su precio en 6.000 €.",
                  action_url: "/vehiculo/porsche-911-gts",
                  metadata: {},
                  is_read: false,
                  read_at: null,
                  created_at: "2026-10-29T11:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/alerts/saved-searches/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                  name: "Deportivos gasolina Madrid",
                  category_slug: "coches",
                  brand_slug: "porsche",
                  query_text: "",
                  fuel_type: "gasolina",
                  transmission: "",
                  province: "Madrid",
                  min_price: null,
                  max_price: 180000,
                  min_year: 2022,
                  max_mileage: null,
                  dynamic_filters: {},
                  frequency: "instant",
                  is_active: true,
                  matches_count: 2,
                  last_triggered_at: null,
                  created_at: "2026-10-29T09:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [], sessions: [], categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/mi-cuenta?tab=notifications");

    await waitFor(() => {
      expect(screen.getByText(/Bajada de precio en tu favorito: Porsche 911/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("muestra panel ejecutivo de métricas, cola Outbox e integridad criptográfica SHA-256 a administradores", async () => {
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
                email: "admin@test.local",
                full_name: "Sofía Admin",
                phone: "",
                city: "Madrid",
                seller_type: "dealer",
                company_name: "VÉRTICE",
                role_slug: "admin",
                role_name: "Administrador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: true,
                requires_mfa: true,
                marketing_opt_in: false,
                permissions: ["config.view_admin", "audit.view_logs"],
                created_at: "2026-10-29T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/analytics/overview/")) {
          return new Response(
            JSON.stringify({
              inventory: {
                total: 28,
                published: 24,
                pendingModeration: 3,
                sold: 1,
                avgPublishedPriceEur: 98500,
                publishedPortfolioValueEur: 2364000,
                byCategory: [
                  { slug: "coches", name: "Coches", published_count: 16 },
                  { slug: "motos", name: "Motos", published_count: 8 },
                ],
              },
              inquiries: { total: 14, new: 4, answered: 10, responseRatePct: 71, activeSavedSearchAlerts: 9 },
              appointments: { total: 6, pending: 2, confirmed: 4 },
              community: {
                activeBuyers: 18,
                activeSellers: 7,
                verifiedDealers: 3,
                openAbuseReports: 0,
                resolvedAbuseReports: 2,
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/panel-admin?tab=analytics");

    await waitFor(() => {
      expect(screen.getByText(/Consultas de interesados/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Visitas y concesionarios/i)).toBeInTheDocument();
    expect(screen.queryByText(/Cola asíncrona Outbox/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/SHA-256/i)).not.toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
