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
  public_id: "usr-admin-t30",
  email: "admin@verticemotors.es",
  full_name: "Sofía Directora",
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
    "legal_internal.view_developer_liability_notice",
    "legal_internal.edit_developer_liability_notice",
  ],
  created_at: "2026-10-01T10:00:00Z",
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

describe("Tier 30 — Escudo de solo lectura, respaldo de ajustes, confirmación de FAQs y avisos enriquecidos", () => {
  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:tier30");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    mockedApiRequest.mockReset();
    mockedApiRequest.mockImplementation(async (path: string, options?: { method?: string }) => {
      const method = (options?.method ?? "GET").toUpperCase();

      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          reauthenticatedRecently: true,
          reauthRemainingSeconds: 540,
          user: ADMIN_USER,
        };
      }
      if (path.startsWith("/api/v1/config/public") || path === "/api/v1/platform/bootstrap/") {
        return {
          version: 2,
          sections: {
            visual_identity: {
              brand_name: "VÉRTICE",
              brand_tagline: "Selección verificada",
              theme_mode: "dark",
              bg_primary: "#0A0D0B",
              bg_elevated: "#16231C",
              brand_accent: "#B8F23A",
              text_on_accent: "#0A0D0B",
              text_primary: "#F4F7F5",
              text_secondary: "#A5B4AC",
              border_subtle: "#22342A",
              radius_profile: "precision",
              button_style: "solid",
            },
          },
        };
      }
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ id: 1, slug: "coches", name: "Coches", singular_name: "Coche" }],
          brands: [],
          models: [],
          attributes_by_category: {},
          provinces: ["Madrid"],
          fuel_choices: [],
          transmission_choices: [],
        };
      }
      if (path === "/api/v1/admin/security/posture/") {
        return {
          protectionSummary: {
            mfaSatisfied: true,
            mfaEnabled: true,
            reauthenticatedRecently: true,
            reauthRemainingSeconds: 520,
            reauthWindowMinutes: 10,
            adminIdleTimeoutMinutes: 30,
            sessionTimeoutMinutes: 480,
            remainingBackupCodes: 8,
            activeAdminSessions: 1,
            activePlatformSessions: 2,
            deviceBindingActive: true,
            adminsWithoutMfa: 0,
            readOnlyMarketplace: false,
            securityScorePct: 100,
          },
          auditHealth: {
            valid: true,
            checkedCount: 30,
            statusLabel: "Registro íntegro y verificado",
          },
          activeAdminSessions: [
            {
              session_token: "sess-curr",
              user_agent: "Mozilla/5.0 Chrome/128.0 Linux",
              last_seen_at: "2026-10-31T10:00:00Z",
              expires_at: "2026-10-31T18:00:00Z",
              is_current: true,
            },
          ],
          recentAlerts: [],
        };
      }
      if (path === "/api/v1/admin/security/read-only-shield/" && method === "POST") {
        return { readOnlyMarketplace: true, publishedVersion: 3, hasUnpublishedChanges: false };
      }
      if (path === "/api/v1/admin/config/") {
        return {
          publishedVersion: 2,
          hasUnpublishedChanges: false,
          published: {
            visual_identity: {
              brand_name: "VÉRTICE",
              bg_primary: "#0A0D0B",
              bg_elevated: "#16231C",
              brand_accent: "#B8F23A",
              text_on_accent: "#0A0D0B",
              text_primary: "#F4F7F5",
              text_secondary: "#A5B4AC",
              border_subtle: "#22342A",
              radius_profile: "precision",
              button_style: "solid",
            },
          },
          draft: {
            visual_identity: {
              brand_name: "VÉRTICE",
              bg_primary: "#0A0D0B",
              bg_elevated: "#16231C",
              brand_accent: "#B8F23A",
              text_on_accent: "#0A0D0B",
              text_primary: "#F4F7F5",
              text_secondary: "#A5B4AC",
              border_subtle: "#22342A",
              radius_profile: "precision",
              button_style: "solid",
            },
          },
          sectionsMeta: [
            {
              key: "visual_identity",
              order: 1,
              title: "Identidad visual",
              permission: "config.edit_visual",
              requiresReauth: false,
            },
          ],
          versions: [],
        };
      }
      if (path === "/api/v1/admin/config/export-snapshot/") {
        return {
          publishedVersion: 2,
          exportedAt: "2026-10-31T11:00:00Z",
          sectionsCount: 1,
          sections: { visual_identity: { brand_name: "VÉRTICE" } },
        };
      }
      if (path.startsWith("/api/v1/admin/audit-logs/")) {
        return { results: [] };
      }
      if (path === "/api/v1/admin/cms/pages/") {
        return { results: [] };
      }
      if (path === "/api/v1/admin/cms/faqs/" && method === "GET") {
        return {
          results: [
            {
              id: 101,
              question: "¿Cómo solicitar una visita presencial?",
              answer: "Desde la ficha del vehículo pulsando Reservar cita.",
              display_order: 1,
              is_visible: true,
            },
          ],
        };
      }
      if (path === "/api/v1/admin/cms/faqs/101/" && method === "PATCH") {
        return {
          id: 101,
          question: "¿Cómo solicitar una visita presencial?",
          answer: "Desde la ficha del vehículo pulsando Reservar cita.",
          display_order: 1,
          is_visible: false,
        };
      }
      if (path === "/api/v1/admin/cms/faqs/101/" && method === "DELETE") {
        return {};
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return {
          results: [
            {
              public_id: "rep-t30-1",
              listing_title: "Porsche 911 Carrera GTS",
              listing_slug: "porsche-911-t30",
              listing_status: "published",
              listing_status_label: "Publicado",
              reporter_identifier: "cliente@test.local",
              reason: "precio_enganoso",
              reason_label: "Precio o condiciones engañosas",
              details: "El importe indicado no coincide con el anunciado en el texto.",
              status: "open",
              status_label: "Pendiente de revisión",
              resolution_notes: "",
              created_at: "2026-10-31T08:00:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return { results: [] };
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return { results: [], availablePermissions: [] };
      }
      return {};
    });
  });

  it("permite activar el escudo de modo solo lectura con confirmación en dos pasos en Protección y sesiones", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=security");

    const toggleBtn = await screen.findByRole("button", { name: /Activar modo solo lectura/i });
    fireEvent.click(toggleBtn);

    const confirmBtn = await screen.findByRole("button", { name: /Confirmar modo solo lectura/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      const shieldCalled = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/security/read-only-shield/" &&
          (init?.method ?? "GET").toUpperCase() === "POST"
      );
      expect(shieldCalled).toBe(true);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("permite descargar respaldo auditado de ajustes desde Personalización y reglas", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=config");

    const backupBtn = await screen.findByRole("button", { name: /Descargar respaldo/i });
    fireEvent.click(backupBtn);

    await waitFor(() => {
      const called = mockedApiRequest.mock.calls.some(
        ([u]) => String(u) === "/api/v1/admin/config/export-snapshot/"
      );
      expect(called).toBe(true);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("permite ocultar temporalmente FAQs y exige confirmación en dos pasos antes de retirarlas", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=cms");

    const visBtn = await screen.findByRole("button", { name: /Ocultar en tienda/i });
    fireEvent.click(visBtn);

    await waitFor(() => {
      const patchCalled = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/cms/faqs/101/" &&
          (init?.method ?? "GET").toUpperCase() === "PATCH"
      );
      expect(patchCalled).toBe(true);
    });

    const removeBtn = screen.getByRole("button", { name: /^Retirar$/i });
    fireEvent.click(removeBtn);

    // No debe haber lanzado DELETE aún sin confirmar
    expect(
      mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/cms/faqs/101/" &&
          (init?.method ?? "GET").toUpperCase() === "DELETE"
      )
    ).toBe(false);

    const confirmRemoveBtn = await screen.findByRole("button", { name: /Confirmar retirada/i });
    fireEvent.click(confirmRemoveBtn);

    await waitFor(() => {
      const deleteCalled = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/cms/faqs/101/" &&
          (init?.method ?? "GET").toUpperCase() === "DELETE"
      );
      expect(deleteCalled).toBe(true);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("enriquece Avisos de usuarios con enlace directo al vehículo, notas rápidas y exportación CSV", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=reports");

    const vehicleLink = await screen.findByRole("link", { name: /Ver anuncio afectado/i });
    expect(vehicleLink).toHaveAttribute("href", "/vehiculo/porsche-911-t30");

    const quickNoteBtn = screen.getByRole("button", { name: /\+ Incidencia verificada y corregida/i });
    fireEvent.click(quickNoteBtn);

    const noteInput = screen.getByLabelText("Nota de resolución para aviso rep-t30-1") as HTMLInputElement;
    expect(noteInput.value).toContain("Incidencia verificada y corregida");
    expect(screen.getByRole("button", { name: /Exportar avisos CSV/i })).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });
});
