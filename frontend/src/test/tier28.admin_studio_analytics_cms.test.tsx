import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as apiClient from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { AdminWorkspacePage, sanitizeCsvCell } from "../pages/admin/AdminWorkspacePage";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const mockedApiRequest = vi.mocked(apiClient.apiRequest);

const ADMIN_USER = {
  public_id: "usr-admin-t28",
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
    "config.edit_catalog_rules",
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

describe("Tier 28 — Estudio Ejecutivo de Personalización, Inteligencia Operativa y Blindaje CMS/CSV", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("neutraliza fórmulas maliciosas en celdas CSV exportadas (CWE-1236)", () => {
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(sanitizeCsvCell("  +SUM(A1:A5)")).toBe("'  +SUM(A1:A5)");
    expect(sanitizeCsvCell("@IMPORTXML('https://evil.example')")).toBe("'@IMPORTXML('https://evil.example')");
    expect(sanitizeCsvCell("Porsche 911 Carrera")).toBe("Porsche 911 Carrera");
  });

  it("preserva foco al editar colores hex, muestra vista en vivo con contraste WCAG AA y exporta CSV de auditoría", async () => {
    const requestedPaths: string[] = [];

    mockedApiRequest.mockImplementation(async (path: string) => {
      requestedPaths.push(path);
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 3, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaPending: false, mfaSatisfied: true, user: ADMIN_USER };
      }
      if (path.startsWith("/api/v1/admin/config/")) {
        return {
          publishedVersion: 3,
          hasUnpublishedChanges: false,
          updatedAt: "2026-10-30T10:00:00Z",
          sectionsMeta: [
            {
              key: "visual_identity",
              order: 1,
              title: "Identidad visual",
              permission: "config.edit_visual",
              public: true,
              requiresReauth: false,
            },
          ],
          published: {
            visual_identity: {
              brand_name: "VÉRTICE Motors",
              brand_tagline: "Selección transparente",
              bg_primary: "#0A0D0B",
              bg_surface: "#111814",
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
              brand_name: "VÉRTICE Motors",
              brand_tagline: "Selección transparente",
              bg_primary: "#0A0D0B",
              bg_surface: "#111814",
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
          versions: [],
        };
      }
      if (path.startsWith("/api/v1/admin/audit-logs/export-csv/")) {
        return {
          filename: "auditoria_operativa_vertice_motors.csv",
          rows_count: 1,
          csv_content: "Fecha y hora,Ámbito\n2026-10-30,Protección",
        };
      }
      if (path.startsWith("/api/v1/admin/audit-logs/")) {
        return { results: [] };
      }
      return {};
    });

    const createObjectUrlSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:audit-csv");
    const revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const { container } = renderAdminAt("/panel-admin?tab=config");

    expect(await screen.findByText(/Vista en vivo de identidad y contraste/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Cumple AA/i).length).toBeGreaterThanOrEqual(2);

    const hexInput = await screen.findByLabelText(/Código hexadecimal de Color de fondo principal/i);
    // Simular escritura intermedia incompleta (#121A1): no debe desmontarse el selector de color
    fireEvent.change(hexInput, { target: { value: "#121A1" } });
    expect(screen.getByLabelText(/Selector de Color de fondo principal/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Código hexadecimal de Color de fondo principal/i)).toHaveValue("#121A1");

    // Restablecer cambios locales sin guardar en la sección
    fireEvent.click(screen.getByRole("button", { name: /Restablecer área/i }));
    expect(screen.getByLabelText(/Código hexadecimal de Color de fondo principal/i)).toHaveValue("#0A0D0B");

    // Exportar CSV de auditoría por canal cifrado
    fireEvent.click(screen.getByRole("button", { name: /Exportar actividad CSV/i }));
    await waitFor(() => {
      expect(requestedPaths.some((p) => p.startsWith("/api/v1/admin/audit-logs/export-csv/?enc_csv=1"))).toBe(true);
    });

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it("muestra salud del catálogo, cola prioritaria y pulso reciente en Resumen comercial sin violaciones WCAG", async () => {
    mockedApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/config/public/")) return { version: 1, isPreview: false, sections: {} };
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaPending: false, mfaSatisfied: true, user: ADMIN_USER };
      }
      if (path.startsWith("/api/v1/admin/analytics/overview/")) {
        return {
          inventory: {
            total: 12,
            published: 9,
            pendingModeration: 2,
            sold: 1,
            avgPublishedPriceEur: 49500,
            publishedPortfolioValueEur: 445500,
            byCategory: [{ name: "Coches", published_count: 9, share_pct: 100, bar_width_pct: 100 }],
          },
          inquiries: { total: 8, new: 1, answered: 7, responseRatePct: 88, activeSavedSearchAlerts: 4 },
          appointments: { total: 5, pending: 1, confirmed: 3, completed: 1 },
          community: { activeBuyers: 24, activeSellers: 9, openAbuseReports: 0, resolvedAbuseReports: 3 },
          catalogHealth: {
            featuredPublished: 3,
            listingsWithoutPhotos: 1,
            activeBrands: 11,
            dynamicAttributes: 8,
          },
          priorityQueue: [
            {
              public_id: "lst-pend-1",
              title: "Alpine A110 GT 2024",
              slug: "alpine-a110-gt-2024",
              price_eur: 71900,
              city: "Bilbao",
              seller_name: "Marcos Vendedor",
              created_at: "2026-10-30T08:15:00Z",
            },
          ],
          recentActivity: [
            {
              id: 77,
              actor_identifier: "admin@verticemotors.es",
              actor_role_label: "Administrador",
              domain_label: "Revisión de anuncios",
              action_label: "Aprobación y publicación de anuncio",
              outcome: "success",
              outcome_label: "Completado",
              summary: "Ficha Porsche Taycan validada.",
              created_at: "2026-10-30T09:00:00Z",
            },
          ],
        };
      }
      return {};
    });

    const { container } = renderAdminAt("/panel-admin?tab=analytics");

    expect(await screen.findByText(/Salud del catálogo y calidad de fichas/i)).toBeInTheDocument();
    expect(screen.getByText(/Alpine A110 GT 2024/i)).toBeInTheDocument();
    expect(screen.getByText(/Ficha Porsche Taycan validada/i)).toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("permite crear páginas informativas personalizadas, protege las páginas legales y restaura versiones en aviso interno", async () => {
    const calls: Array<{ path: string; method?: string; body?: unknown }> = [];

    mockedApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      calls.push({ path, method: opts?.method, body: opts?.body });
      if (path.startsWith("/api/v1/config/public/")) return { version: 1, isPreview: false, sections: {} };
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaPending: false, mfaSatisfied: true, user: ADMIN_USER };
      }
      if (path === "/api/v1/admin/cms/pages/" && opts?.method === "POST") {
        return {
          id: 50,
          slug: "guia-compra-segura",
          title: "Guía de compra segura",
          summary: "Pasos recomendados",
          body_markdown: "## Revisión documental",
          is_published: true,
          updated_at: "2026-10-30T10:30:00Z",
        };
      }
      if (path.startsWith("/api/v1/admin/cms/pages/")) {
        return {
          results: [
            {
              id: 1,
              slug: "privacidad",
              title: "Política de Privacidad",
              summary: "Tratamiento de datos",
              body_markdown: "## Responsable",
              is_published: true,
              updated_at: "2026-10-29T10:00:00Z",
            },
            {
              id: 2,
              slug: "consejos-entrega",
              title: "Consejos de entrega",
              summary: "Guía opcional",
              body_markdown: "## Día de entrega",
              is_published: true,
              updated_at: "2026-10-29T11:00:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/cms/faqs/")) {
        return { results: [] };
      }
      if (path.startsWith("/api/v1/admin/internal-legal-notice/")) {
        return {
          title: "AVISO INTERNO PARA ADMINISTRADORES — USO Y RESPONSABILIDAD",
          body: "Texto vigente v2.",
          legal_review_advisory: "Revisar con asesoría.",
          current_version: 2,
          updated_at: "2026-10-30T09:00:00Z",
          can_edit: true,
          versions: [
            {
              version_number: 2,
              title: "AVISO INTERNO PARA ADMINISTRADORES — USO Y RESPONSABILIDAD",
              body: "Texto vigente v2.",
              legal_review_advisory: "Revisar con asesoría.",
              change_reason: "Revisión trimestral",
              changed_by_identifier: "admin@verticemotors.es",
              created_at: "2026-10-30T09:00:00Z",
            },
            {
              version_number: 1,
              title: "AVISO INTERNO INICIAL",
              body: "Texto histórico inicial v1 listo para restaurar.",
              legal_review_advisory: "Nota jurídica inicial.",
              change_reason: "Alta inicial",
              changed_by_identifier: "sistema",
              created_at: "2026-10-01T09:00:00Z",
            },
          ],
        };
      }
      return {};
    });

    renderAdminAt("/panel-admin?tab=cms");

    expect(await screen.findByText(/Página legal obligatoria/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Eliminar página Política de Privacidad/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Eliminar página Consejos de entrega/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Título de la nueva página/i), {
      target: { value: "Guía de compra segura" },
    });
    fireEvent.change(screen.getByLabelText(/Resumen breve de la página/i), {
      target: { value: "Pasos recomendados" },
    });
    fireEvent.change(screen.getByLabelText(/Contenido de la nueva página/i), {
      target: { value: "## Revisión documental" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Publicar nueva página/i }));

    await waitFor(() => {
      expect(calls.some((c) => c.path === "/api/v1/admin/cms/pages/" && c.method === "POST")).toBe(true);
    });

    // Cambiar al Aviso interno exclusivo y cargar versión histórica v1 en el editor
    fireEvent.click(screen.getByRole("button", { name: /Aviso interno exclusivo/i }));
    const loadHistoryBtn = await screen.findByRole("button", { name: /Cargar versión 1 en el editor/i });
    fireEvent.click(loadHistoryBtn);

    expect(await screen.findByLabelText(/Contenido del aviso interno/i)).toHaveValue(
      "Texto histórico inicial v1 listo para restaurar."
    );
  });
});
