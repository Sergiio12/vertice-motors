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
  public_id: "usr-admin-17",
  email: "admin@verticemotors.es",
  full_name: "Elena Vázquez",
  phone: "",
  city: "Cáceres",
  seller_type: "private" as const,
  company_name: "",
  dealer_verified: false,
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
    "config.publish",
    "moderation.review_listings",
    "catalog.manage_schema",
    "cms.manage_content",
    "users.view_directory",
    "users.manage_accounts",
    "users.manage_roles",
    "audit.view_logs",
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

describe("Tier 17 — Administración 100 % funcional sin exposición técnica", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renderiza el centro de ajustes funcionales (incluyendo ITP regional y privacidad) sin JSON, permisos crudos ni claves internas", async () => {
    mockedApiRequest.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 2, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaPending: false, user: ADMIN_USER };
      }
      if (path.startsWith("/api/v1/admin/config/diff/")) {
        return {
          changes: [
            {
              section: "visual_identity",
              field: "brand_tagline",
              before: "Lema anterior",
              after: "Nuevo lema comercial",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/config/")) {
        return {
          publishedVersion: 2,
          hasUnpublishedChanges: true,
          updatedAt: "2026-10-29T10:00:00Z",
          sectionsMeta: [
            {
              key: "visual_identity",
              order: 1,
              title: "Identidad visual",
              permission: "config.edit_visual",
              public: true,
              requiresReauth: false,
            },
            {
              key: "catalog_vehicles",
              order: 4,
              title: "Reglas del catálogo",
              permission: "config.edit_catalog_rules",
              public: true,
              requiresReauth: false,
            },
            {
              key: "regional",
              order: 10,
              title: "Impuestos y financiación",
              permission: "config.edit_operational",
              public: true,
              requiresReauth: false,
            },
            {
              key: "integrations",
              order: 12,
              title: "Privacidad de visitas",
              permission: "config.edit_operational",
              public: false,
              requiresReauth: false,
            },
          ],
          published: {
            visual_identity: { brand_name: "VÉRTICE Motors", radius_profile: "precision" },
            catalog_vehicles: {
              listings_per_page: 12,
              fuel_types: [{ value: "gasolina", label: "Gasolina" }],
            },
            regional: {
              reference_tin_pct: 6.45,
              transfer_tax_rates_by_region: { Extremadura: 6.0, Madrid: 4.0 },
            },
            integrations: {
              analytics_consent_required: true,
              analytics_enabled: false,
            },
          },
          draft: {
            visual_identity: { brand_name: "VÉRTICE Motors", radius_profile: "precision" },
            catalog_vehicles: {
              listings_per_page: 12,
              fuel_types: [{ value: "gasolina", label: "Gasolina" }],
            },
            regional: {
              reference_tin_pct: 6.45,
              transfer_tax_rates_by_region: { Extremadura: 6.0, Madrid: 4.0 },
            },
            integrations: {
              analytics_consent_required: true,
              analytics_enabled: false,
            },
          },
          versions: [
            {
              version_number: 2,
              change_summary: "Ajuste de identidad comercial",
              published_by_identifier: "Elena Vázquez",
              created_at: "2026-10-29T09:30:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/audit-logs/")) {
        return {
          results: [
            {
              id: 10,
              actor_identifier: "admin@verticemotors.es",
              actor_role: "admin",
              actor_role_label: "Administrador",
              domain: "config",
              domain_label: "Ajustes de la tienda",
              action: "publish",
              action_label: "Publicación de cambios",
              outcome: "success",
              outcome_label: "Completado",
              summary: "Publicación de ajustes comerciales.",
              created_at: "2026-10-29T09:30:00Z",
            },
          ],
        };
      }
      return {};
    });

    const { container } = renderAdminAt("/panel-admin?tab=config");

    expect(await screen.findByText(/Identidad visual/i, { selector: "h2" })).toBeInTheDocument();

    // Cero exposición de códigos de permiso internos ni etiquetas en inglés '(precision)'
    expect(screen.queryByText(/Permiso requerido/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/config\.edit_visual/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\(precision\)/i)).not.toBeInTheDocument();

    // Al abrir comparación de cambios, muestra etiquetas en español y nunca claves con puntos ni JSON
    fireEvent.click(screen.getByRole("button", { name: /Ver cambios pendientes|Comparar cambios/i }));
    expect((await screen.findAllByText(/Lema comercial/i)).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/visual_identity\.brand_tagline/i)).not.toBeInTheDocument();

    // En Reglas del catálogo, oculta 'Identificador interno'
    fireEvent.click(screen.getByRole("button", { name: /Reglas del catálogo/i }));
    expect(await screen.findByDisplayValue("Gasolina")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Identificador interno/i)).not.toBeInTheDocument();

    // En Impuestos y financiación, renderiza campos numéricos por comunidad autónoma (cero textarea JSON)
    fireEvent.click(screen.getByRole("button", { name: /Impuestos y financiación/i }));
    expect(await screen.findByLabelText(/Extremadura/i)).toBeInTheDocument();
    expect(container.querySelectorAll("textarea").length).toBe(0);

    // En Privacidad de visitas, todos los controles están en español claro
    fireEvent.click(screen.getByRole("button", { name: /Privacidad de visitas/i }));
    expect(await screen.findByText(/Solicitar consentimiento de privacidad/i)).toBeInTheDocument();
    expect(screen.queryByText(/Analytics consent required/i)).not.toBeInTheDocument();

    // El registro de actividad reciente muestra descripciones funcionales en español
    expect(screen.getByText(/Publicación de cambios/i)).toBeInTheDocument();
    expect(screen.queryByText(/config\.publish/i)).not.toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("permite crear características y marcas sin pedir slugs internos y oculta claves técnicas en usuarios y páginas", async () => {
    const postPayloads: Array<{ path: string; body: unknown }> = [];

    mockedApiRequest.mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
      if (opts?.method === "POST") {
        postPayloads.push({ path, body: opts.body });
        return { id: 99, slug: "alpine", key: "autonomia_homologada" };
      }
      if (path.startsWith("/api/v1/config/public/")) {
        return { version: 1, isPreview: false, sections: {} };
      }
      if (path.startsWith("/api/v1/catalog/metadata/")) {
        return {
          categories: [{ id: 1, slug: "coches", name: "Coches", singular_name: "Coche", description: "" }],
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"] }],
          models: [],
          dynamicAttributes: [
            {
              id: 1,
              category_slug: "coches",
              category_name: "Coches",
              key: "carroceria",
              label: "Carrocería",
              field_type: "select",
              field_type_label: "Lista de opciones",
              unit: "",
              options: ["Coupé", "SUV"],
              is_required: true,
              is_filterable: true,
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaPending: false, user: ADMIN_USER };
      }
      if (path.startsWith("/api/v1/admin/users/")) {
        return { results: [ADMIN_USER] };
      }
      if (path.startsWith("/api/v1/admin/roles/")) {
        return {
          roles: [
            {
              slug: "buyer",
              name: "Usuario Comprador",
              description: "Explora vehículos, guarda favoritos y contacta vendedores.",
              hierarchy_level: 10,
              is_system: true,
              requires_mfa: false,
              permissions: [],
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/cms/pages/")) {
        return {
          results: [
            {
              id: 1,
              slug: "certificacion",
              title: "Estándar de Certificación VÉRTICE",
              summary: "Revisión documental",
              body_markdown: "Contenido",
              meta_title: "",
              meta_description: "",
              is_published: true,
              is_indexable: true,
              updated_at: "2026-10-29T10:00:00Z",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/cms/faqs/")) {
        return { results: [] };
      }
      return {};
    });

    const { container } = renderAdminAt("/panel-admin?tab=schema");

    expect(await screen.findByText(/Añadir característica a las fichas/i)).toBeInTheDocument();
    // Cero campo 'Clave interna (slug)' ni menciones a 'migración' ni 'coches.carroceria'
    expect(screen.queryByLabelText(/Clave interna/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sin migración/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/coches\.carroceria/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Lista de opciones/i).length).toBeGreaterThanOrEqual(2);

    fireEvent.change(screen.getByLabelText(/Nombre de la característica/i), {
      target: { value: "Autonomía homologada" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Guardar característica/i }));

    await waitFor(() => {
      expect(postPayloads.some((p) => p.path === "/api/v1/admin/catalog/attributes/")).toBe(true);
    });
    const sentAttr = postPayloads.find((p) => p.path === "/api/v1/admin/catalog/attributes/")?.body as Record<
      string,
      unknown
    >;
    expect(sentAttr.label).toBe("Autonomía homologada");
    expect("key" in sentAttr).toBe(false);

    // Navegar a Cuentas de usuarios y verificar ausencia de slugs 'buyer' o 'Nivel 10'
    fireEvent.click(screen.getByRole("button", { name: /Cuentas de usuarios/i }));
    expect(await screen.findByText(/Usuario Comprador/i)).toBeInTheDocument();
    expect(screen.queryByText(/Nivel 10/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^buyer$/i)).not.toBeInTheDocument();

    // Navegar a Páginas informativas y ayuda y verificar ausencia de '/p/certificacion' como código crudo
    fireEvent.click(screen.getByRole("button", { name: /Páginas informativas/i }));
    expect(await screen.findByText(/Estándar de Certificación VÉRTICE/i)).toBeInTheDocument();
    expect(screen.queryByText(/\/p\/certificacion/i)).not.toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });
});
