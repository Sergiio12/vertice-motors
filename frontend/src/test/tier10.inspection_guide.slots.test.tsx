import { fireEvent, render, screen } from "@testing-library/react";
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

describe("TDD Tier 10 — Guía de Revisión Mecánica en Lenguaje Llano, Preguntas Rápidas y Huecos Libres de Cita (100 % Backend)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("muestra guía personalizada de revisión, rellena preguntas sugeridas en 1 clic y ofrece huecos libres del servidor al reservar cita sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t10" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/inspection-guide/")) {
          return new Response(
            JSON.stringify({
              vehicle_slug: "porsche-taycan-4s",
              vehicle_title: "Porsche Taycan 4S Performance Plus",
              powertrain_summary_es:
                "Vehículo 100 % eléctrico: el elemento más importante es la salud real de la batería de tracción y los cables de recarga.",
              inspection_points: [
                {
                  area: "Salud de la batería y recarga",
                  what_to_look_for_es:
                    "Solicitar certificado reciente del estado de salud de la batería (SoH) y verificar ambos cables.",
                  why_it_matters_es: "Determina la autonomía real diaria.",
                },
              ],
              suggested_questions_es: [
                "¿Cuenta con certificado reciente de salud de la batería (SoH) y se entregan ambos cables de carga?",
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/available-slots/")) {
          return new Response(
            JSON.stringify({
              slots: [
                {
                  datetime_local: "2026-10-30T11:00",
                  label_es: "Viernes 30/10 · 11:00",
                },
                {
                  datetime_local: "2026-10-30T17:30",
                  label_es: "Viernes 30/10 · 17:30",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/similar/")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/quote/")) {
          return new Response(
            JSON.stringify({
              transfer: {
                region: "Madrid",
                sale_mode: "dealer",
                vehicle_price_eur: 89500,
                itp_rate_pct: 0,
                transfer_tax_eur: 0,
                dgt_fee_eur: 0,
                total_transfer_cost_eur: 0,
                total_acquisition_eur: 89500,
                legal_note: "IVA incluido en el precio profesional.",
              },
              financing: {
                vehicle_price_eur: 89500,
                down_payment_pct: 20,
                down_payment_eur: 17900,
                financed_principal_eur: 71600,
                opening_fee_eur: 1074,
                months: 60,
                tin_pct: 6.49,
                tae_pct: 7.31,
                monthly_installment_eur: 1401,
                total_repaid_eur: 84060,
                total_cost_of_credit_eur: 13534,
                total_operation_eur: 103034,
                disclaimer: "Simulación orientativa.",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/porsche-taycan-4s/")) {
          return new Response(
            JSON.stringify({
              public_id: "33333333-3333-3333-3333-333333333333",
              slug: "porsche-taycan-4s",
              title: "Porsche Taycan 4S Performance Plus",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Taycan 4S",
              year: 2024,
              price_eur: 89500,
              monthly_from_eur: 1074,
              mileage_km: 14000,
              power_cv: 571,
              fuel_type: "electrico",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              description: "Unidad nacional con batería Performance Plus.",
              commercial_tags: ["Certificado VÉRTICE"],
              dynamic_attributes: {},
              primary_image: "",
              images: [],
              price_history: [],
              is_featured: true,
              status: "published",
              is_favorited: false,
              seller: {
                display_name: "Centro Oficial Madrid",
                seller_type: "dealer",
                city: "Madrid",
                dealer_slug: "centro-oficial-madrid",
                dealer_verified: true,
              },
              published_at: "2026-10-20T10:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/vehiculo/porsche-taycan-4s");

    expect(await screen.findByText(/Porsche Taycan 4S Performance Plus/i)).toBeInTheDocument();

    // 1. Guía mecánica personalizada en lenguaje llano
    const guideBtn = screen.getByRole("button", { name: /Qué revisar en este vehículo antes de comprar/i });
    fireEvent.click(guideBtn);
    expect(await screen.findByText(/Salud de la batería y recarga/i)).toBeInTheDocument();

    // 2. Pregunta rápida en 1 clic rellena el recuadro de Mensaje
    const quickQBtn = await screen.findByRole("button", {
      name: /¿Cuenta con certificado reciente de salud de la batería/i,
    });
    fireEvent.click(quickQBtn);
    const msgBox = screen.getByLabelText(/Mensaje/i) as HTMLTextAreaElement;
    expect(msgBox.value).toContain("certificado reciente de salud de la batería");

    // 3. Reserva de cita con huecos libres reales del servidor en 1 clic
    const openApptBtn = screen.getByRole("button", { name: /Reservar cita o prueba/i });
    fireEvent.click(openApptBtn);

    const slotBtn = await screen.findByRole("button", { name: /Viernes 30\/10 · 11:00/i });
    fireEvent.click(slotBtn);
    const dateInput = screen.getByLabelText(/Fecha y hora deseada/i) as HTMLInputElement;
    expect(dateInput.value).toBe("2026-10-30T11:00");

    await expectZeroAxeViolations(container);
  });
});
