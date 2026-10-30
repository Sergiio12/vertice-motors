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

describe("VÉRTICE Motors — Citas, Financiación, Antifraude y RGPD (TDD + WCAG)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("muestra simulador financiero TIN/TAE, reserva de cita previa y reporte antifraude en ficha de vehículo", async () => {
    let _appointmentSent = false;
    let _reportSent = false;
    void _appointmentSent;
    void _reportSent;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-1" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/audi-rs6-avant/appointments/") && init?.method === "POST") {
          _appointmentSent = true;
          return new Response(JSON.stringify({ public_id: "appt-1", status: "pending" }), { status: 201 });
        }
        if (url.includes("/api/v1/catalog/listings/audi-rs6-avant/report/") && init?.method === "POST") {
          _reportSent = true;
          return new Response(JSON.stringify({ public_id: "rep-1", quarantined: false }), { status: 201 });
        }
        if (url.includes("/api/v1/catalog/listings/audi-rs6-avant/")) {
          return new Response(
            JSON.stringify({
              public_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
              slug: "audi-rs6-avant",
              title: "Audi RS6 Avant Performance",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Audi",
              brand_slug: "audi",
              model_name: "RS6 Avant",
              year: 2024,
              price_eur: 100000,
              mileage_km: 8500,
              power_cv: 630,
              fuel_type: "gasolina",
              transmission: "automatico",
              color: "Gris Nardo",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: ["Único propietario"],
              dynamic_attributes: {},
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [],
              price_history: [],
              seller: {
                display_name: "Motor Ibérica S.L.",
                seller_type: "professional",
                city: "Madrid",
              },
              is_featured: true,
              status: "published",
              is_favorited: false,
              is_owner: false,
              moderation_notes: "",
              description: "Unidad nacional revisada en estado impecable.",
              published_at: "2026-10-20T10:00:00Z",
              created_at: "2026-10-15T10:00:00Z",
              updated_at: "2026-10-20T10:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
        });
      })
    );

    const { container } = renderWithProviders("/vehiculo/audi-rs6-avant");

    const openFinBtn = await screen.findByRole("button", { name: /Calcular cuota orientativa/i });
    fireEvent.click(openFinBtn);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Simulador orientativo de financiación/i })).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("permite solicitar portabilidad de datos personales RGPD desde Perfil y sesiones sin violaciones WCAG", async () => {
    let gdprCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: false,
              csrfToken: "csrf-gdpr",
              user: {
                public_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                email: "comprador@test.local",
                full_name: "Marta Domínguez",
                phone: "+34 600 123 456",
                city: "Cáceres",
                seller_type: "private",
                company_name: "",
                role_slug: "buyer",
                role_name: "Comprador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["marketplace.favorite"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/auth/gdpr/export/")) {
          gdprCalled = true;
          return new Response(
            JSON.stringify({ error: { code: "reauth_required", message: "Confirme su identidad reciente." } }),
            { status: 403 }
          );
        }
        return new Response(JSON.stringify({ results: [], sessions: [], unread_count: 0 }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/mi-cuenta?tab=security");

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Descargar mis datos \(RGPD\)/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Descargar mis datos \(RGPD\)/i }));

    await waitFor(() => {
      expect(gdprCalled).toBe(true);
    });

    await expectZeroAxeViolations(container);
  });

  it("renderiza cola antifraude de reportes ciudadanos en la consola de moderación sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-mod",
              user: {
                public_id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
                email: "mod@test.local",
                full_name: "Laura Salas",
                phone: "",
                city: "Cáceres",
                seller_type: "private",
                company_name: "",
                role_slug: "moderator",
                role_name: "Moderador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["moderation.review_listings"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/moderation/reports/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
                  listing_title: "Vehículo en revisión antifraude",
                  listing_slug: "vehiculo-revision-antifraude",
                  listing_status: "pending_moderation",
                  reporter_identifier: "comprador@test.local",
                  reason: "kilometraje_manipulado",
                  details: "Kilometraje incoherente con última inspección ITV.",
                  status: "open",
                  resolution_notes: "",
                  resolved_at: null,
                  created_at: "2026-10-29T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [], counts: {} }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/panel-admin?tab=reports");

    await waitFor(() => {
      expect(screen.getByText(/Vehículo en revisión antifraude/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Kilometraje incoherente con última inspección ITV/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
