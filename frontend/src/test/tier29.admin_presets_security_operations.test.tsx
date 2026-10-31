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
  public_id: "usr-admin-t29",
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

describe("Tier 29 — Presets curados, respuesta de emergencia, bandeja comercial y filtros de esquema", () => {
  beforeEach(() => {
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
      if (path === "/api/v1/platform/bootstrap/") {
        return {
          version: 1,
          config: {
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
          menus: { header: [], footer: [] },
          home_blocks: [],
          faqs: [],
        };
      }
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ id: 1, slug: "coches", name: "Coches", singular_name: "Coche" }],
          brands: [
            { id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"] },
            { id: 2, slug: "ducati", name: "Ducati", country_origin: "Italia", category_slugs: ["coches"] },
          ],
          models: [],
          attributes_by_category: {
            coches: [
              {
                id: 11,
                category_slug: "coches",
                key: "carroceria",
                label: "Carrocería",
                field_type: "select",
                field_type_label: "Lista de opciones",
                options: ["Coupé", "SUV"],
                is_required: true,
                is_filterable: true,
              },
            ],
          },
          provinces: ["Madrid"],
          fuel_choices: [{ value: "electrico", label: "Eléctrico" }],
          transmission_choices: [{ value: "automatico", label: "Automático" }],
        };
      }
      if (path === "/api/v1/admin/config/" || path === "/api/v1/admin/config/state/") {
        return {
          version: 3,
          hasUnpublishedChanges: false,
          published: {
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
          draft: {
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
      if (path.startsWith("/api/v1/admin/audit-logs/")) {
        return { results: [] };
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
            activePlatformSessions: 4,
            deviceBindingActive: true,
            adminsWithoutMfa: 0,
            readOnlyMarketplace: false,
            securityScorePct: 100,
          },
          auditHealth: {
            valid: true,
            checkedCount: 24,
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
      if (path === "/api/v1/auth/mfa/backup-codes/regenerate/" && method === "POST") {
        return { codes: ["ABCD-1111", "EFGH-2222", "IJKL-3333"], count: 3 };
      }
      if (path === "/api/v1/admin/security/emergency-revoke-sessions/" && method === "POST") {
        return { revoked: true, revokedCount: 3, scope: "everyone_except_current" };
      }
      if (path === "/api/v1/admin/analytics/overview/") {
        return {
          inventory: {
            total: 10,
            published: 8,
            pendingModeration: 1,
            sold: 1,
            averagePublishedPriceEur: 85000,
            portfolioPublishedValueEur: 680000,
            byCategory: [{ name: "Coches", published_count: 8, share_pct: 100, bar_width_pct: 100 }],
          },
          inquiries: { total: 5, new: 2, answered: 3, responseRatePct: 60 },
          appointments: { total: 2, pending: 1, confirmed: 1, completed: 0 },
          community: {
            activeBuyers: 14,
            activeSellers: 14,
            openAbuseReports: 0,
            resolvedAbuseReports: 2,
          },
          catalogHealth: {
            featuredPublished: 2,
            listingsWithoutPhotos: 0,
            activeBrands: 2,
            dynamicAttributes: 1,
          },
          priorityQueue: [],
          recentActivity: [],
        };
      }
      if (path === "/api/v1/admin/operations/communications/") {
        return {
          inquiries: [
            {
              id: 501,
              listing_title: "Porsche Taycan Turbo S",
              listing_slug: "porsche-taycan-turbo-s",
              sender_name: "Laura Interesada",
              topic: "Disponibilidad inmediata",
              status: "new",
              status_label: "Pendiente de respuesta",
              created_at: "2026-10-31T09:15:00Z",
            },
          ],
          appointments: [
            {
              public_id: "appt-t29-1",
              listing_title: "Porsche Taycan Turbo S",
              listing_slug: "porsche-taycan-turbo-s",
              requester_name: "Lucía Compradora",
              appointment_kind_label: "Visita presencial",
              scheduled_for: "2026-11-04T11:00:00Z",
              status: "pending",
              status_label: "Pendiente de confirmar",
              created_at: "2026-10-31T09:20:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/") && method === "GET") {
        return {
          results: [
            {
              public_id: "lst-t29-1",
              slug: "porsche-taycan-t29",
              title: "Porsche Taycan GTS 2025",
              brand_name: "Porsche",
              category_name: "Coches",
              price_eur: 118000,
              year: 2025,
              mileage_km: 4100,
              city: "Madrid",
              province: "Madrid",
              status: "pending_moderation",
              status_label: "En revisión",
              is_featured: false,
            },
          ],
        };
      }
      if (path === "/api/v1/admin/moderation/listings/lst-t29-1/feature/" && method === "PATCH") {
        return { public_id: "lst-t29-1", is_featured: true };
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return { results: [] };
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return { results: [], availablePermissions: [] };
      }
      if (path.startsWith("/api/v1/admin/cms/")) {
        return { results: [] };
      }
      return {};
    });
  });

  it("aplica paletas curadas de un clic en Identidad visual manteniendo contraste AA y accesibilidad", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=config");

    const presetBtn = await screen.findByRole("button", { name: /Platino Nocturno/i });
    fireEvent.click(presetBtn);

    const accentHex = screen.getByLabelText("Código hexadecimal de Color lima de botones principales") as HTMLInputElement;
    await waitFor(() => {
      expect(accentHex.value.toUpperCase()).toBe("#5EEAD4");
    });
    expect(screen.getAllByText(/Cumple AA/i).length).toBeGreaterThanOrEqual(2);

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("muestra índice de blindaje, copia códigos de respaldo y ejecuta cierre global de emergencia", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=security");

    expect(await screen.findByText(/Índice de blindaje activo/i)).toBeInTheDocument();
    expect(screen.getByText("100 %")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Generar nuevos códigos de respaldo/i }));
    expect(await screen.findByRole("button", { name: /Copiar códigos/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Cerrar demás sesiones de la plataforma/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Confirmar cierre global/i }));

    await waitFor(() => {
      const called = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/security/emergency-revoke-sessions/" &&
          (init?.method ?? "GET").toUpperCase() === "POST"
      );
      expect(called).toBe(true);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("carga la bandeja comercial de consultas y citas desde Resumen comercial", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=analytics");

    const openInboxBtn = await screen.findByRole("button", { name: /Consultar bandeja comercial/i });
    fireEvent.click(openInboxBtn);

    expect(await screen.findByText("Laura Interesada")).toBeInTheDocument();
    expect(screen.getByText("Lucía Compradora")).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("permite destacar anuncios desde el panel lateral, cerrarlo con Escape y filtrar marcas en esquema", async () => {
    const { unmount } = renderAdminAt("/panel-admin?tab=moderation");

    const inspectBtn = await screen.findByRole("button", { name: /Inspeccionar ficha/i });
    fireEvent.click(inspectBtn);

    const dialog = await screen.findByRole("dialog", { name: /Inspección de anuncio/i });
    expect(dialog).toBeInTheDocument();

    const featureBtn = screen.getByRole("button", { name: /Destacar en portada/i });
    fireEvent.click(featureBtn);

    await waitFor(() => {
      const featuredCall = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/moderation/listings/lst-t29-1/feature/" &&
          (init?.method ?? "GET").toUpperCase() === "PATCH"
      );
      expect(featuredCall).toBe(true);
    });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Inspección de anuncio/i })).not.toBeInTheDocument();
    });

    unmount();

    renderAdminAt("/panel-admin?tab=schema");

    expect(await screen.findByText("Ducati")).toBeInTheDocument();
    const filterInput = screen.getByLabelText(/Filtrar marcas o características/i);
    fireEvent.change(filterInput, { target: { value: "Porsche" } });
    expect(screen.getByText("Porsche")).toBeInTheDocument();
    expect(screen.queryByText("Ducati")).not.toBeInTheDocument();
  });
});
