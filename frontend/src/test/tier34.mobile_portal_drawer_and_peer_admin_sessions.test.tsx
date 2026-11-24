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

describe("Tier 34 — Mobile Account Portal Ergonomics, Inspection Drawer Moderation & Peer Admin Session Revocation", () => {
  beforeEach(() => {
    clearApiMemoryCache();
    sessionStorage.clear();
    document.body.style.overflow = "";
    vi.restoreAllMocks();
  });

  it("auto-centers active account tabs, links 'Consultas nuevas' in 1 tap, and prioritizes incoming seller inquiries on mobile", async () => {
    const scrollToSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      writable: true,
      value: scrollToSpy,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-t34-user",
              user: {
                id: 10,
                public_id: "usr-seller-10",
                email: "carlos@vertice.local",
                full_name: "Carlos Anunciante",
                role_slug: "user",
                role_name: "Usuario",
                mfa_enabled: false,
                permissions: [],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/seller/dashboard-summary/")) {
          return new Response(
            JSON.stringify({
              published_count: 1,
              pending_moderation_count: 0,
              draft_count: 0,
              sold_count: 0,
              favorites_received_count: 3,
              unanswered_inquiries_count: 2,
              action_tips_es: ["Responde hoy a tus interesados para acelerar la venta."],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/seller/listings/")) {
          return new Response(JSON.stringify({ results: [] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/seller/inquiries/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 91,
                  listing_title: "Porsche 911 GT3 Touring",
                  listing_slug: "porsche-911-gt3",
                  sender_name: "Laura Compradora",
                  sender_email: "laura@example.test",
                  topic: "Disponibilidad",
                  message: "¿Sigue disponible esta semana?",
                  reply_message: "",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/seller/appointments/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "appt-seller-1",
                  listing_title: "Porsche 911 GT3 Touring",
                  listing_slug: "porsche-911-gt3",
                  requester_name: "Laura Compradora",
                  requester_email: "laura@example.test",
                  appointment_kind: "visita_presencial",
                  scheduled_for: "2026-11-04T10:30:00Z",
                  status: "pending",
                },
              ],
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
    const { container } = renderApp("/mi-cuenta");

    const newInquiriesBtn = await screen.findByRole("button", { name: /Consultas nuevas/i });
    expect(newInquiriesBtn).toHaveTextContent("2");

    await user.click(newInquiriesBtn);

    const receivedHeading = await screen.findByRole("heading", {
      name: /Consultas y citas recibidas en mis anuncios/i,
    });
    const myApptsHeading = screen.getByRole("heading", { name: /Mis citas programadas/i });

    // Incoming seller inquiries/appointments appear BEFORE empty buyer sections on mobile!
    expect(
      receivedHeading.compareDocumentPosition(myApptsHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(scrollToSpy).toHaveBeenCalled();

    await expectZeroAxeViolations(container);
  });

  it("locks body scroll and allows inline review note + moderation inside the admin inspection drawer", async () => {
    const modCalls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-t34-adm",
              mfaSatisfied: true,
              user: {
                id: 1,
                public_id: "adm-1",
                email: "admin@vertice.local",
                full_name: "Sofía Directora",
                role_slug: "admin",
                role_name: "Administrador",
                requires_mfa: true,
                mfa_enabled: true,
                permissions: ["moderation.review_listings", "config.view_admin"],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/moderation/listings/veh-pend-1/")) {
          modCalls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
          return new Response(JSON.stringify({ status: "rejected" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/admin/moderation/listings/")) {
          return new Response(
            JSON.stringify({
              counts: { pending_moderation: 1, published: 4, draft: 0, sold: 0, rejected: 0 },
              results: [
                {
                  public_id: "veh-pend-1",
                  slug: "ducati-panigale-v4-t34",
                  title: "Ducati Panigale V4 S",
                  brand_name: "Ducati",
                  model_name: "Panigale V4 S",
                  category_name: "Motos",
                  price_eur: 29900,
                  year: 2024,
                  mileage_km: 1900,
                  power_cv: 215,
                  city: "Madrid",
                  province: "Madrid",
                  status: "pending_moderation",
                  status_label: "Pendiente de revisión",
                  is_featured: false,
                  description: "Unidad impecable.",
                  moderation_hints_es: ["Revisar fotografías laterales"],
                },
              ],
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
    const { container } = renderApp("/panel-admin?tab=moderation");

    const inspectBtn = await screen.findByRole("button", { name: /Inspeccionar ficha/i });
    await user.click(inspectBtn);

    expect(document.body.style.overflow).toBe("hidden");
    const drawer = screen.getByRole("dialog", { name: /Inspección de anuncio/i });
    await expectZeroAxeViolations(container);

    const drawerNoteInput = within(drawer).getByLabelText(/Nota de revisión en cajón para Ducati Panigale V4 S/i);
    await user.type(drawerNoteInput, "Añadir foto del número de bastidor");
    await user.click(within(drawer).getByRole("button", { name: /Solicitar corrección/i }));

    await waitFor(() => {
      expect(modCalls.length).toBe(1);
    });
    expect(modCalls[0].body).toMatchObject({
      decision: "reject",
      notes: "Añadir foto del número de bastidor",
    });
  });

  it("displays peer admin sessions and step-up individual revocation in /panel-admin?tab=security", async () => {
    let reauthenticated = false;
    let peerRevoked = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              csrfToken: "csrf-t34-sec",
              mfaSatisfied: true,
              reauthenticatedRecently: reauthenticated,
              reauthRemainingSeconds: reauthenticated ? 600 : 0,
              user: {
                id: 1,
                public_id: "adm-1",
                email: "directora@vertice.local",
                full_name: "Sofía Directora",
                role_slug: "admin",
                role_name: "Administrador",
                requires_mfa: true,
                mfa_enabled: true,
                permissions: ["config.view_admin", "security.manage_critical"],
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/security/posture/")) {
          return new Response(
            JSON.stringify({
              protectionSummary: {
                mfaSatisfied: true,
                mfaEnabled: true,
                reauthenticatedRecently: reauthenticated,
                reauthRemainingSeconds: reauthenticated ? 600 : 0,
                reauthWindowMinutes: 10,
                adminIdleTimeoutMinutes: 30,
                sessionTimeoutMinutes: 480,
                remainingBackupCodes: 2,
                activeAdminSessions: peerRevoked ? 1 : 2,
                activePlatformSessions: peerRevoked ? 1 : 2,
                deviceBindingActive: true,
                adminsWithoutMfa: 0,
                readOnlyMarketplace: false,
                securityScorePct: 92,
              },
              auditHealth: {
                valid: true,
                checkedCount: 18,
                statusLabel: "Registro íntegro y verificado",
              },
              activeAdminSessions: [
                {
                  session_token: "tok-self",
                  user_agent: "Mozilla/5.0 Chrome/130.0 Macintosh",
                  mfa_verified: true,
                  created_at: "2026-11-01T10:00:00Z",
                  last_seen_at: "2026-11-01T12:00:00Z",
                  expires_at: "2026-11-01T18:00:00Z",
                  is_current: true,
                },
              ],
              activePeerAdminSessions: peerRevoked
                ? [
                    {
                      session_token: "tok-self",
                      operator_name: "Sofía Directora",
                      operator_email: "directora@vertice.local",
                      user_agent: "Mozilla/5.0 Chrome/130.0 Macintosh",
                      mfa_verified: true,
                      last_seen_at: "2026-11-01T12:00:00Z",
                      expires_at: "2026-11-01T18:00:00Z",
                      is_current: true,
                    },
                  ]
                : [
                    {
                      session_token: "tok-self",
                      operator_name: "Sofía Directora",
                      operator_email: "directora@vertice.local",
                      user_agent: "Mozilla/5.0 Chrome/130.0 Macintosh",
                      mfa_verified: true,
                      last_seen_at: "2026-11-01T12:00:00Z",
                      expires_at: "2026-11-01T18:00:00Z",
                      is_current: true,
                    },
                    {
                      session_token: "tok-peer-99",
                      operator_name: "Marcos Operador",
                      operator_email: "marcos@vertice.local",
                      user_agent: "Mozilla/5.0 Firefox/132.0 Windows",
                      mfa_verified: true,
                      last_seen_at: "2026-11-01T11:55:00Z",
                      expires_at: "2026-11-01T17:55:00Z",
                      is_current: false,
                    },
                  ],
              securityRecommendationsEs: [
                "Regenere códigos de respaldo MFA (quedan 2 disponibles).",
              ],
              recentAlerts: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/security/sessions/tok-peer-99/revoke/") && init?.method === "POST") {
          if (!reauthenticated) {
            return new Response(
              JSON.stringify({
                error: { code: "reauth_required", message: "Confirme su identidad reciente." },
              }),
              { status: 403, headers: { "Content-Type": "application/json" } }
            );
          }
          peerRevoked = true;
          return new Response(JSON.stringify({ revoked: true }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/auth/reauthenticate/") && init?.method === "POST") {
          reauthenticated = true;
          return new Response(JSON.stringify({ reauthenticated: true, remainingSeconds: 600 }), {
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

    const user = userEvent.setup();
    const { container } = renderApp("/panel-admin?tab=security");

    expect(
      await screen.findByText(/Regenere códigos de respaldo MFA \(quedan 2 disponibles\)\./i)
    ).toBeInTheDocument();
    expect(screen.getByText("Marcos Operador")).toBeInTheDocument();
    await expectZeroAxeViolations(container);

    // Two-step confirmation + automatic step-up prompt
    await user.click(screen.getByRole("button", { name: /Revocar puesto de Marcos Operador/i }));
    await user.click(screen.getByRole("button", { name: /Confirmar desconexión/i }));

    // ReauthModal opens automatically when 403 reauth_required is returned
    const reauthDialog = await screen.findByRole("dialog", { name: /Confirmación de seguridad/i });
    await user.type(within(reauthDialog).getByLabelText(/Contraseña actual/i), "SecretPass!123");
    await user.type(within(reauthDialog).getByLabelText(/Código MFA de 6 dígitos/i), "123456");
    await user.click(within(reauthDialog).getByRole("button", { name: /Confirmar identidad/i }));

    await waitFor(() => {
      expect(peerRevoked).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByText("Marcos Operador")).toBeNull();
    });
  });
});
