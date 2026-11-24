import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import * as apiClient from "../api/client";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { ReauthCountdownBadge } from "../components/ReauthCountdownBadge";

const ADMIN_USER = {
  public_id: "adm-t68",
  email: "admin68@verticemotors.es",
  full_name: "Marta Administradora",
  role_slug: "admin",
  role_name: "Administrador",
  account_status: "active",
  email_verified: true,
  mfa_enabled: true,
  requires_mfa: true,
  permissions: ["moderation.review_listings"],
};

const renders = { consumer: 0, badge: 0 };

/** Consumidor genérico de sesión: representa la superficie pesada de la aplicación. */
const HeavyConsumer: React.FC = () => {
  const { user, reauthRemainingSeconds, reauthDeadlineTs } = useAuth();
  renders.consumer += 1;
  return (
    <div>
      <span data-testid="consumer-name">{user?.full_name ?? "anónimo"}</span>
      <span data-testid="consumer-snapshot">{reauthRemainingSeconds}</span>
      <span data-testid="consumer-deadline">{reauthDeadlineTs > 0 ? "con-marca" : "sin-marca"}</span>
    </div>
  );
};

describe("Tier 68 — Cuenta atrás de confirmación reforzada sin re-render del árbol completo", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    renders.consumer = 0;
    renders.badge = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mockSession(remainingSeconds: number) {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          mfaPending: false,
          reauthenticatedRecently: remainingSeconds > 0,
          reauthRemainingSeconds: remainingSeconds,
          csrfToken: "csrf-token-t68",
          user: ADMIN_USER,
        } as never;
      }
      return {} as never;
    });
  }

  it("muestra la cuenta atrás y la actualiza sin volver a renderizar el resto de la aplicación", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockSession(300);

    render(
      <AuthProvider>
        <HeavyConsumer />
        <ReauthCountdownBadge onRequestReauth={() => undefined} />
      </AuthProvider>
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });

    expect(screen.getByTestId("consumer-name")).toHaveTextContent("Marta Administradora");
    expect(screen.getByTestId("consumer-deadline")).toHaveTextContent("con-marca");
    // La instantánea del proveedor ya no decrementa: es estable entre refrescos de sesión.
    expect(screen.getByTestId("consumer-snapshot")).toHaveTextContent("300");
    expect(screen.getByText(/Confirmación activa · 05:00/)).toBeInTheDocument();

    const rendersAfterMount = renders.consumer;
    expect(rendersAfterMount).toBeGreaterThan(0);

    // Tres segundos de cuenta atrás: la insignia se actualiza y el árbol de la app NO se re-renderiza.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3200);
    });

    expect(screen.getByText(/Confirmación activa · 04:57/)).toBeInTheDocument();
    expect(renders.consumer).toBe(rendersAfterMount);
    expect(screen.getByTestId("consumer-snapshot")).toHaveTextContent("300");

    // Al agotarse la ventana, la acción vuelve a ofrecer la confirmación de identidad.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300 * 1000);
    });
    expect(screen.getByRole("button", { name: /Confirmar identidad/i })).toBeInTheDocument();
    expect(renders.consumer).toBe(rendersAfterMount);
  });

  it("sin ventana de reautenticación muestra directamente la acción de confirmar identidad", async () => {
    mockSession(0);
    const onRequest = vi.fn();
    render(
      <AuthProvider>
        <ReauthCountdownBadge onRequestReauth={onRequest} />
      </AuthProvider>
    );

    const button = await screen.findByRole("button", { name: /Confirmar identidad/i });
    expect(button).toBeInTheDocument();
    expect(screen.queryByText(/Confirmación activa/i)).not.toBeInTheDocument();
  });
});
