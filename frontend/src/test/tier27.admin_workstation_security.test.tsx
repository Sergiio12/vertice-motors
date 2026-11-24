import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const mockedApiRequest = vi.mocked(apiClient.apiRequest);

const ADMIN_USER = {
  public_id: "usr-admin-27",
  email: "admin@verticemotors.es",
  full_name: "Elena Vázquez",
  phone: "+34 600 111 222",
  city: "Madrid",
  seller_type: "private" as const,
  company_name: "",
  role_slug: "admin",
  role_name: "Administrador",
  account_status: "active",
  email_verified: true,
  mfa_enabled: true,
  requires_mfa: true,
  marketing_opt_in: false,
  permissions: [
    "config.view_admin",
    "config.edit_visual",
    "config.edit_operational",
    "moderation.review_listings",
    "catalog.manage_schema",
    "cms.manage_content",
    "users.view_directory",
    "users.manage_accounts",
    "users.manage_roles",
    "audit.view_logs",
    "security.manage_critical",
  ],
  created_at: "2026-10-01T10:00:00Z",
};

const REGULAR_USER = {
  public_id: "usr-seller-27",
  email: "vendedor@ejemplo.es",
  full_name: "Carlos Mendoza",
  phone: "+34 611 333 444",
  city: "Valencia",
  seller_type: "private" as const,
  company_name: "",
  role_slug: "user",
  role_name: "Usuario",
  account_status: "active",
  email_verified: true,
  mfa_enabled: false,
  requires_mfa: false,
  marketing_opt_in: false,
  permissions: ["marketplace.create_listings"],
  created_at: "2026-10-12T10:00:00Z",
};

function renderAdminAt(initialUrl: string) {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <Routes>
              <Route path="/panel-admin" element={<AdminWorkspacePage />} />
            </Routes>
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

describe("Tier 27 — Estación ejecutiva de administración y blindaje MFA en profundidad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("bloquea el acceso visual y las consultas /admin/* cuando mfaSatisfied es false y permite desbloquear con contraseña + TOTP", async () => {
    let unlocked = false;
    const requestedPaths: string[] = [];

    mockedApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      requestedPaths.push(path);
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return {
          authenticated: true,
          mfaSatisfied: unlocked,
          reauthenticatedRecently: unlocked,
          reauthRemainingSeconds: unlocked ? 580 : 0,
          user: ADMIN_USER,
        };
      }
      if (path.startsWith("/api/v1/auth/reauthenticate/") && opts?.method === "POST") {
        unlocked = true;
        return { reauthenticated: true, mfaSatisfied: true, reauthRemainingSeconds: 580 };
      }
      if (path.startsWith("/api/v1/admin/config/")) {
        return {
          publishedVersion: 1,
          hasUnpublishedChanges: false,
          updatedAt: "2026-10-30T10:00:00Z",
          sectionsMeta: [],
          published: {},
          draft: {},
          versions: [],
        };
      }
      return { results: [] };
    });

    const { container } = renderAdminAt("/panel-admin?tab=config");

    expect(await screen.findByRole("heading", { name: /Sesión administrativa protegida/i })).toBeInTheDocument();
    expect(requestedPaths.some((p) => p.startsWith("/api/v1/admin/"))).toBe(false);

    const axeLocked = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeLocked.violations).toEqual([]);

    fireEvent.change(screen.getByLabelText(/Contraseña de administrador/i), {
      target: { value: "SafePassword!2026#Adm" },
    });
    fireEvent.change(screen.getByLabelText(/Código MFA de 6 dígitos/i), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Desbloquear consola/i }));

    expect(await screen.findByRole("heading", { name: /Gestión Comercial de la Tienda/i })).toBeInTheDocument();
  });

  it("ofrece paleta rápida de comandos (Ctrl+K), temporizador de confirmación reforzada y bloqueo preventivo en 1 clic", async () => {
    let lockedByClick = false;
    const calls: Array<{ path: string; method?: string }> = [];

    mockedApiRequest.mockImplementation(async (path: string, opts?: { method?: string }) => {
      calls.push({ path, method: opts?.method });
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return {
          authenticated: true,
          mfaSatisfied: !lockedByClick,
          reauthenticatedRecently: !lockedByClick,
          reauthRemainingSeconds: lockedByClick ? 0 : 540,
          user: ADMIN_USER,
        };
      }
      if (path.startsWith("/api/v1/admin/security/lock-session/") && opts?.method === "POST") {
        lockedByClick = true;
        return { locked: true, mfaSatisfied: false };
      }
      if (path.startsWith("/api/v1/admin/security/posture/")) {
        return {
          protectionSummary: {
            mfaSatisfied: true,
            mfaEnabled: true,
            reauthenticatedRecently: true,
            reauthRemainingSeconds: 540,
            reauthWindowMinutes: 10,
            adminIdleTimeoutMinutes: 30,
            sessionTimeoutMinutes: 480,
            remainingBackupCodes: 7,
            activeAdminSessions: 1,
            activePlatformSessions: 4,
            deviceBindingActive: true,
          },
          auditHealth: {
            valid: true,
            checkedCount: 48,
            statusLabel: "Registro íntegro y verificado",
          },
          activeAdminSessions: [
            {
              session_token: "sess-curr-1",
              user_agent: "Mozilla/5.0 Showroom Console",
              mfa_verified: true,
              created_at: "2026-10-30T09:00:00Z",
              last_seen_at: "2026-10-30T10:15:00Z",
              expires_at: "2026-10-30T17:00:00Z",
              is_current: true,
            },
          ],
          recentAlerts: [
            {
              id: 501,
              summary: "Intento de inicio de sesión fallido.",
              domain_label: "Autenticación",
              actor_label: "att***",
              created_at: "2026-10-30T08:40:00Z",
            },
          ],
        };
      }
      return { results: [], roles: [] };
    });

    const { container } = renderAdminAt("/panel-admin?tab=security");

    expect(await screen.findByText(/Registro íntegro y verificado/i)).toBeInTheDocument();
    expect(screen.getByText(/Confirmación activa/i)).toBeInTheDocument();

    // Abrir paleta rápida con Ctrl+K
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(await screen.findByRole("dialog", { name: /Paleta rápida de administración/i })).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);

    fireEvent.keyDown(window, { key: "Escape" });

    // Bloqueo preventivo en 1 clic
    fireEvent.click(screen.getByRole("button", { name: /Bloquear consola/i }));
    await waitFor(() => {
      expect(calls.some((c) => c.path === "/api/v1/admin/security/lock-session/" && c.method === "POST")).toBe(true);
    });
    expect(await screen.findByRole("heading", { name: /Sesión administrativa protegida/i })).toBeInTheDocument();
  });

  it("permite moderación masiva en lote, cajón de inspección de ficha, cierre de sesiones de usuarios y vista previa CMS", async () => {
    const mutations: Array<{ path: string; method?: string; body?: unknown }> = [];

    mockedApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (opts?.method && opts.method !== "GET") {
        mutations.push({ path, method: opts.method, body: opts.body });
      }
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [{ id: 1, slug: "coches", name: "Coches", singular_name: "Coche", description: "" }], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaSatisfied: true, reauthenticatedRecently: true, reauthRemainingSeconds: 420, user: ADMIN_USER };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/bulk-decision/")) {
        return { action: "approve", processed_count: 2, skipped_count: 0 };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          counts: { pending_moderation: 2, published: 5, draft: 1, sold: 0, rejected: 0 },
          results: [
            {
              public_id: "lst-1",
              slug: "porsche-911-carrera-4-gts",
              title: "Porsche 911 Carrera 4 GTS",
              brand_name: "Porsche",
              model_name: "911",
              status: "pending_moderation",
              status_label: "En revisión",
              category_name: "Coches",
              city: "Madrid",
              province: "Madrid",
              price_eur: 162900,
              year: 2024,
              mileage_km: 6800,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              is_featured: false,
              description: "Unidad nacional con historial completo de revisiones y paquete Sport Chrono.",
              cover_image_url: "",
              photo_count: 4,
              seller_badge_es: "Vendedor particular",
              moderation_readiness_es: "Listo para publicar",
              moderation_hints_es: ["4 fotografías verificadas", "Descripción comercial completa"],
            },
            {
              public_id: "lst-2",
              slug: "bmw-m3-touring",
              title: "BMW M3 Competition Touring",
              brand_name: "BMW",
              model_name: "M3",
              status: "pending_moderation",
              status_label: "En revisión",
              category_name: "Coches",
              city: "Barcelona",
              province: "Barcelona",
              price_eur: 118500,
              year: 2025,
              mileage_km: 4100,
              power_cv: 530,
              fuel_type: "gasolina",
              transmission: "automatico",
              is_featured: false,
              description: "Configuración individual verde oscuro metalizado en estado impecable.",
              cover_image_url: "",
              photo_count: 5,
              seller_badge_es: "Vendedor particular",
              moderation_readiness_es: "Listo para publicar",
              moderation_hints_es: ["5 fotografías verificadas"],
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/users/usr-seller-27/revoke-sessions/")) {
        return { revoked: true, revoked_count: 2 };
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return { results: [ADMIN_USER, REGULAR_USER] };
      }
      if (path.startsWith("/api/v1/admin/roles/")) {
        return { roles: [] };
      }
      if (path.startsWith("/api/v1/admin/cms/pages/")) {
        return {
          results: [
            {
              id: 1,
              slug: "sobre-nosotros",
              title: "Sobre VÉRTICE Motors",
              summary: "Información corporativa",
              body_markdown: "## Compromiso con la transparencia\n\n- Fotografías reales verificadas",
              is_published: true,
              updated_at: "2026-10-30T10:00:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/cms/faqs/")) {
        return { results: [] };
      }
      return { results: [] };
    });

    const { container } = renderAdminAt("/panel-admin?tab=moderation");

    expect(await screen.findByText("Porsche 911 Carrera 4 GTS")).toBeInTheDocument();

    // Abrir cajón rápido de inspección sin salir de la cola
    fireEvent.click(screen.getAllByRole("button", { name: /Inspeccionar ficha/i })[0]);
    expect(await screen.findByRole("dialog", { name: /Inspección de anuncio/i })).toBeInTheDocument();
    expect(screen.getByText(/paquete Sport Chrono/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cerrar inspección/i }));

    // Seleccionar visibles y ejecutar aprobación masiva en lote
    fireEvent.click(screen.getByRole("button", { name: /Seleccionar visibles/i }));
    fireEvent.click(screen.getByRole("button", { name: /Aprobar seleccionados/i }));
    await waitFor(() => {
      expect(mutations.some((m) => m.path === "/api/v1/admin/moderation/listings/bulk-decision/")).toBe(true);
    });

    // Ir a Cuentas de usuarios y cerrar sesiones activas de un usuario
    fireEvent.click(screen.getByRole("button", { name: /Cuentas de usuarios/i }));
    expect(await screen.findByText("Carlos Mendoza")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cerrar sesiones de Carlos Mendoza/i }));
    await waitFor(() => {
      expect(mutations.some((m) => m.path === "/api/v1/admin/users/usr-seller-27/revoke-sessions/")).toBe(true);
    });

    // Ir a Páginas informativas y activar vista previa formateada
    fireEvent.click(screen.getByRole("button", { name: /Páginas informativas/i }));
    expect(await screen.findByDisplayValue("Sobre VÉRTICE Motors")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Vista previa/i }));
    expect(
      await screen.findByRole("heading", { name: /Compromiso con la transparencia/i })
    ).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });
});
