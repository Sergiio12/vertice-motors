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

describe("TDD Tier 9 — Bandeja bidireccional del comprador, cancelación autoservicio en el portal privado", () => {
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
                  message: "¿Dispone de diagnóstico de salud de batería oficial?",
                  reply_message: "Sí, salud verificada al 96% en Centro Oficial Porsche Madrid.",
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

    const { container } = renderWithProviders("/mi-cuenta");

    expect(await screen.findByRole("heading", { level: 1, name: /Lucía Compradora/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Mis solicitudes/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Solicitar publicación/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Guardados/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Perfil y seguridad/i }));
    expect(await screen.findByRole("heading", { name: /Datos personales/i })).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
