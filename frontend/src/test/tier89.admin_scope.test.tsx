import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../App";
import * as apiClient from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { PUBLIC_CONFIG_DEFAULTS } from "../utils/publicConfigCache";

const simpleConfig = {
  ...PUBLIC_CONFIG_DEFAULTS,
  sections: {
    ...PUBLIC_CONFIG_DEFAULTS.sections,
    modules_features: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.modules_features,
      simple_mode: true,
      require_login: true,
    },
  },
};

const adminUser = {
  public_id: "admin-test-1",
  email: "admin@test.local",
  full_name: "Admin de Prueba",
  phone: "",
  city: "",
  seller_type: "private",
  company_name: "",
  role_slug: "admin",
  role_name: "Administrador",
  account_status: "active",
  email_verified: true,
  mfa_enabled: false,
  requires_mfa: false,
  marketing_opt_in: false,
  permissions: [
    "moderation.review_listings",
    "users.view_directory",
    "users.manage_accounts",
    "users.manage_roles",
    "config.view_admin",
    "cms.manage_content",
    "catalog.manage_schema",
    "legal_internal.view_developer_liability_notice",
  ],
  created_at: "2026-12-01T10:00:00Z",
};

function renderPanel(entry = "/panel-admin") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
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

describe("Tier 89 — alcance reducido del panel administrativo", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path) => {
      if (path.startsWith("/api/v1/config/public/")) return simpleConfig as never;
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaSatisfied: true, user: adminUser } as never;
      }
      if (path.startsWith("/api/v1/admin/operations/communications/")) {
        return { summary: {}, inquiries: [], appointments: [] } as never;
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return { results: [], counts: {} } as never;
      }
      throw new Error("Ruta no mockeada: " + path);
    });
  });

  it("solo muestra Consultas y Cuentas, y redirige pestañas antiguas a Consultas", async () => {
    renderPanel("/panel-admin?tab=config");

    expect(await screen.findByRole("heading", { name: "Consultas y solicitudes" })).toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Módulos de administración" });
    expect(within(nav).getByRole("button", { name: /Consultas/ })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Cuentas" })).toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: /Vehículos/ })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: "Ajustes" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: "Contenido" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: "Catálogo" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("button", { name: "Seguridad" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Configuración/i })).not.toBeInTheDocument();
  });

  it("muestra las solicitudes de publicación y permite aprobarlas desde Consultas", async () => {
    vi.restoreAllMocks();
    const spy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path, options) => {
      if (path.startsWith("/api/v1/config/public/")) return simpleConfig as never;
      if (path.startsWith("/api/v1/auth/me/")) {
        return { authenticated: true, mfaSatisfied: true, user: adminUser } as never;
      }
      if (path.startsWith("/api/v1/admin/operations/communications/")) {
        return { summary: {}, inquiries: [], appointments: [] } as never;
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return {
          results: [
            {
              public_id: "pub-1",
              title: "Porsche 911 Solicitud",
              brand_name: "Porsche",
              model_name: "911",
              year: 2022,
              price_eur: 125000,
              mileage_km: 18000,
              city: "Madrid",
              province: "Madrid",
              description: "Vehículo en perfecto estado.",
              status: "pending_moderation",
              status_label: "Pendiente de revisión",
              seller: { display_name: "Lucía Compradora" },
            },
          ],
          counts: { pending_moderation: 1 },
        } as never;
      }
      if (path === "/api/v1/admin/moderation/listings/pub-1/decision/" && options?.method === "POST") {
        return { status: "published" } as never;
      }
      throw new Error("Ruta no mockeada: " + path);
    });

    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: /Solicitudes de publicación/i }));
    expect(await screen.findByText("Porsche 911 Solicitud")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Publicar/i }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/admin/moderation/listings/pub-1/decision/",
        expect.objectContaining({
          method: "POST",
          body: expect.objectContaining({ action: "approve" }),
        })
      )
    );
  });
});
