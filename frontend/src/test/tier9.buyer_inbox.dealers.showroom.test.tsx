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

describe("TDD Tier 9 — Bandeja bidireccional del comprador, cancelación autoservicio y concesionarios enriquecidos", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("permite al comprador consultar las respuestas recibidas de vendedores y cancelar sus citas en 1 clic sin violaciones WCAG", async () => {
    let appointmentStatus = "confirmed";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-buyer-t9",
              user: {
                id: 90,
                email: "comprador.demo@verticemotors.local",
                full_name: "Lucía Compradora",
                phone: "+34 600 123 456",
                city: "Cáceres",
                role_slug: "buyer",
                role_name: "Comprador",
                seller_type: "private",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                mfa_verified: false,
                permissions: [],
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/inquiries/mine/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 501,
                  listing_title: "Porsche Taycan 4S Cross Turismo",
                  listing_slug: "porsche-taycan-4s",
                  sender_name: "Lucía Compradora",
                  sender_email: "comprador.demo@verticemotors.local",
                  sender_phone: "+34 600 123 456",
                  topic: "Historial de batería",
                  message: "¿Dispone de certificado de salud de batería oficial?",
                  reply_message: "Sí, salud certificada al 96% en Centro Oficial Porsche Madrid.",
                  replied_at: "2026-10-28T11:30:00Z",
                  status: "answered",
                  status_label: "Respondida por el vendedor",
                  created_at: "2026-10-28T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/appointments/mine/") && url.endsWith("/cancel/") && method === "POST") {
          appointmentStatus = "cancelled";
          return new Response(
            JSON.stringify({
              public_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
              listing_title: "Porsche Taycan 4S Cross Turismo",
              listing_slug: "porsche-taycan-4s",
              appointment_kind: "prueba_dinamica",
              scheduled_for: "2026-11-05T17:00:00Z",
              requester_name: "Lucía Compradora",
              requester_email: "comprador.demo@verticemotors.local",
              requester_phone: "+34 600 123 456",
              notes: "Deseo probar regeneración en autovía.",
              status: "cancelled",
              seller_response: "",
              created_at: "2026-10-28T12:00:00Z",
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/appointments/mine/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
                  listing_title: "Porsche Taycan 4S Cross Turismo",
                  listing_slug: "porsche-taycan-4s",
                  appointment_kind: "prueba_dinamica",
                  scheduled_for: "2026-11-05T17:00:00Z",
                  requester_name: "Lucía Compradora",
                  requester_email: "comprador.demo@verticemotors.local",
                  requester_phone: "+34 600 123 456",
                  notes: "Deseo probar regeneración en autovía.",
                  status: appointmentStatus,
                  seller_response: "Te esperamos en la puerta principal con placas de prueba.",
                  created_at: "2026-10-28T12:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/auth/sessions/")) {
          return new Response(JSON.stringify({ sessions: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ results: [], unread_count: 0 }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/mi-cuenta?tab=my_activity");

    expect(await screen.findByText(/Respondida por el vendedor/i)).toBeInTheDocument();
    expect(screen.getByText(/Sí, salud certificada al 96% en Centro Oficial Porsche Madrid/i)).toBeInTheDocument();
    expect(screen.getByText(/Prueba en carretera/i)).toBeInTheDocument();

    const cancelBtn = screen.getByRole("button", { name: /Cancelar mi cita/i });
    fireEvent.click(cancelBtn);

    await waitFor(() => {
      expect(screen.getByText(/Cita cancelada y tramo horario liberado/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("muestra horquilla de precios, cuota orientativa desde y buscador interno en la exposición del concesionario", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-pub" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/dealers/centro-premium-madrid/")) {
          const allListings = [
                {
                  public_id: "11111111-1111-1111-1111-111111111111",
                  slug: "volvo-xc60-hibrido",
                  title: "Volvo XC60 Recharge T6",
                  category_slug: "suv-4x4",
                  category_name: "SUV y 4x4",
                  brand_name: "Volvo",
                  brand_slug: "volvo",
                  model_name: "XC60",
                  year: 2024,
                  price_eur: 38900,
                  monthly_from_eur: 467,
                  mileage_km: 19000,
                  power_cv: 350,
                  fuel_type: "hibrido_enchufable",
                  dgt_badge: { code: "0", label: "DGT 0 Emisiones", tone: "zero" },
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Entrega inmediata"],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-20T10:00:00Z",
                },
                {
                  public_id: "22222222-2222-2222-2222-222222222222",
                  slug: "bmw-m4-competition",
                  title: "BMW M4 Competition Coupé",
                  category_slug: "coches",
                  category_name: "Coches",
                  brand_name: "BMW",
                  brand_slug: "bmw",
                  model_name: "M4",
                  year: 2025,
                  price_eur: 112000,
                  monthly_from_eur: 1344,
                  mileage_km: 4200,
                  power_cv: 510,
                  fuel_type: "gasolina",
                  dgt_badge: { code: "C", label: "DGT C", tone: "c" },
                  transmission: "automatico",
                  province: "Madrid",
                  city: "Madrid",
                  commercial_tags: ["Certificado VÉRTICE"],
                  dynamic_attributes: {},
                  primary_image: "",
                  is_featured: false,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-21T10:00:00Z",
                },
          ];
          const isVolvoOnly = url.includes("q=Volvo");
          return new Response(
            JSON.stringify({
              dealer: {
                dealer_slug: "centro-premium-madrid",
                company_name: "Centro Premium Madrid",
                city: "Madrid",
                dealer_verified: true,
                trust_badge_label: "Exposición oficial verificada",
                dealer_bio: "Vehículos revisados en 120 puntos con garantía nacional.",
                dealer_schedule: "L–S 09:30–20:30",
                published_listings_count: 2,
                min_price_eur: 38900,
                max_price_eur: 112000,
                min_monthly_from_eur: 467,
                response_rate_pct: 99,
                member_since: "2024-05-01T10:00:00Z",
              },
              total_published_count: 2,
              listings: isVolvoOnly ? [allListings[0]] : allListings,
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/concesionario/centro-premium-madrid");

    expect(await screen.findByText(/Centro Premium Madrid/i)).toBeInTheDocument();
    expect(screen.getByText(/Cuota orientativa desde/i)).toBeInTheDocument();
    expect(screen.getAllByText(/467 €/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Volvo XC60 Recharge T6/i)).toBeInTheDocument();
    expect(screen.getByText(/BMW M4 Competition Coupé/i)).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Buscar modelo dentro de esta exposición/i);
    fireEvent.change(searchInput, { target: { value: "Volvo" } });

    await waitFor(() => {
      expect(screen.getByText(/Volvo XC60 Recharge T6/i)).toBeInTheDocument();
      expect(screen.queryByText(/BMW M4 Competition Coupé/i)).not.toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });
});
