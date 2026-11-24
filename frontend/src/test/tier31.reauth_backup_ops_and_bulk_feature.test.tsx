import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import { ReauthModal } from "../components/ReauthModal";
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
  public_id: "usr-admin-t31",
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

describe("Tier 31 — ReauthModal con código de respaldo, gobernanza de bandeja comercial y destacado en lote", () => {
  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:tier31");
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
      if (path === "/api/v1/auth/reauthenticate/" && method === "POST") {
        return {
          reauthenticated: true,
          usedBackupCode: true,
          mfaSatisfied: true,
          reauthRemainingSeconds: 600,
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
      if (path === "/api/v1/admin/analytics/overview/") {
        return {
          inventory: {
            total: 4,
            published: 3,
            pendingModeration: 1,
            sold: 0,
            avgPublishedPriceEur: 95000,
            publishedPortfolioValueEur: 285000,
            byCategory: [{ name: "Coches", published_count: 3, share_pct: 100, bar_width_pct: 100 }],
          },
          inquiries: {
            total: 2,
            new: 1,
            answered: 1,
            responseRatePct: 50,
            activeSavedSearchAlerts: 2,
          },
          appointments: {
            total: 1,
            pending: 1,
            confirmed: 0,
            completed: 0,
          },
          community: {
            activeUsers: 5,
            activeAdmins: 1,
            sanctionedUsers: 0,
            openAbuseReports: 0,
            resolvedAbuseReports: 0,
          },
          catalogHealth: {
            featuredPublished: 1,
            listingsWithoutPhotos: 0,
            activeBrands: 8,
            dynamicAttributes: 5,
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
              listing_title: "Porsche Taycan 4S",
              listing_slug: "porsche-taycan-4s",
              sender_name: "Lucía Compradora",
              topic: "Disponibilidad inmediata",
              status: "new",
              status_label: "Pendiente de respuesta",
              created_at: "2026-10-31T09:00:00Z",
            },
          ],
          appointments: [
            {
              public_id: "appt-t31-1",
              listing_title: "Porsche Taycan 4S",
              listing_slug: "porsche-taycan-4s",
              requester_name: "Carlos Interesado",
              appointment_kind_label: "Visita presencial",
              scheduled_for: "2026-11-02T11:00:00Z",
              status: "pending",
              status_label: "Pendiente de confirmar",
              created_at: "2026-10-31T09:30:00Z",
            },
          ],
        };
      }
      if (path === "/api/v1/admin/operations/appointments/appt-t31-1/" && method === "PATCH") {
        return {
          public_id: "appt-t31-1",
          status: "confirmed",
          status_label: "Confirmada",
        };
      }
      if (path === "/api/v1/admin/operations/inquiries/501/" && method === "PATCH") {
        return {
          id: 501,
          status: "answered",
          status_label: "Respondida",
        };
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/") && method === "GET") {
        return {
          results: [
            {
              public_id: "lst-t31-1",
              slug: "audi-rs6-avant",
              title: "Audi RS6 Avant Performance",
              category_name: "Coches",
              brand_name: "Audi",
              model_name: "RS6",
              year: 2024,
              price_eur: 134000,
              mileage_km: 4100,
              power_cv: 630,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              status: "published",
              status_label: "Publicado",
              is_featured: false,
              photo_count: 3,
              moderation_readiness_es: "Listo para publicar",
              moderation_hints_es: ["3 fotografías verificadas"],
            },
          ],
          counts: { published: 1, pending_moderation: 0, draft: 0, sold: 0, rejected: 0 },
        };
      }
      if (path === "/api/v1/admin/moderation/listings/bulk-decision/" && method === "POST") {
        return { action: "feature", processed_count: 1, skipped_count: 0, processed_ids: ["lst-t31-1"] };
      }
      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return { results: [] };
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return { results: [], availablePermissions: [] };
      }
      return {};
    });
  });

  it("permite usar un código de respaldo en ReauthModal y cerrar con tecla Escape sin violaciones WCAG", async () => {
    const onClose = vi.fn();
    const onVerified = vi.fn();

    const { container } = render(
      <MemoryRouter>
        <PlatformProvider>
          <AuthProvider>
            <ReauthModal open={true} onClose={onClose} onVerified={onVerified} />
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const toggleBackupBtn = await screen.findByRole("button", { name: /Usar código de respaldo/i });
    fireEvent.click(toggleBackupBtn);

    fireEvent.change(screen.getByLabelText(/Contraseña actual/i), {
      target: { value: "SafePassword!2026#Adm" },
    });
    fireEvent.change(screen.getByLabelText(/Código de respaldo de un solo uso/i), {
      target: { value: "ABCD-EFGH-JKLM" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Confirmar identidad/i }));

    await waitFor(() => {
      expect(onVerified).toHaveBeenCalledTimes(1);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("permite confirmar citas, marcar consultas atendidas y exportar CSV desde la Bandeja comercial", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=analytics");

    const openInboxBtn = await screen.findByRole("button", { name: /Consultar bandeja comercial/i });
    fireEvent.click(openInboxBtn);

    const confirmApptBtn = await screen.findByRole("button", { name: /Confirmar cita/i });
    fireEvent.click(confirmApptBtn);

    await waitFor(() => {
      const apptPatched = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/operations/appointments/appt-t31-1/" &&
          (init?.method ?? "GET").toUpperCase() === "PATCH"
      );
      expect(apptPatched).toBe(true);
    });

    const markAnsweredBtn = screen.getByRole("button", { name: /Marcar atendida/i });
    fireEvent.click(markAnsweredBtn);

    await waitFor(() => {
      const inqPatched = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/operations/inquiries/501/" &&
          (init?.method ?? "GET").toUpperCase() === "PATCH"
      );
      expect(inqPatched).toBe(true);
    });

    expect(screen.getByRole("button", { name: /Exportar bandeja CSV/i })).toBeInTheDocument();

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });

  it("permite destacar anuncios seleccionados en lote desde Revisión de anuncios", async () => {
    const { container } = renderAdminAt("/panel-admin?tab=moderation");

    const selectAllBtn = await screen.findByRole("button", { name: /Seleccionar visibles/i });
    fireEvent.click(selectAllBtn);

    const bulkFeatureBtn = await screen.findByRole("button", { name: /Destacar seleccionados/i });
    fireEvent.click(bulkFeatureBtn);

    await waitFor(() => {
      const bulkCalled = mockedApiRequest.mock.calls.some(
        ([u, init]) =>
          String(u) === "/api/v1/admin/moderation/listings/bulk-decision/" &&
          (init?.method ?? "GET").toUpperCase() === "POST"
      );
      expect(bulkCalled).toBe(true);
    });

    const axeRes = await axe.run(container);
    expect(axeRes.violations).toEqual([]);
  });
});
