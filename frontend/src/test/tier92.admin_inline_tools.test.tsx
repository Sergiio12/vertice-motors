import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "../App";
import * as apiClient from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { PUBLIC_CONFIG_DEFAULTS } from "../utils/publicConfigCache";
import type { VehicleListing } from "../types/domain";

const config = {
  ...PUBLIC_CONFIG_DEFAULTS,
  sections: {
    ...PUBLIC_CONFIG_DEFAULTS.sections,
    modules_features: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.modules_features,
      simple_mode: true,
      require_login: true,
      catalog_public: true,
      seller_contact: true,
    },
    catalog_schema: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.catalog_schema,
      allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
      allowed_transmissions: [{ value: "automatico", label: "Automático" }],
    },
  },
};

const adminUser = {
  public_id: "admin-inline-1",
  email: "admin@test.local",
  full_name: "Sofía Admin",
  role_slug: "admin",
  role_name: "Administrador",
  account_status: "active",
  email_verified: true,
  mfa_enabled: false,
  requires_mfa: false,
  permissions: ["moderation.review_listings", "users.view_directory", "marketplace.create_listings"],
};

const vehicle = {
  public_id: "veh-admin-1",
  slug: "porsche-911-admin",
  title: "Porsche 911 Carrera",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "911 Carrera",
  year: 2022,
  price_eur: 120000,
  mileage_km: 18000,
  power_cv: 385,
  fuel_type: "gasolina",
  transmission: "automatico",
  province: "Madrid",
  city: "Madrid",
  description: "Vehículo en perfecto estado.",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: [],
  images: [],
  is_featured: false,
  status: "published",
  is_favorited: false,
  published_at: "2026-12-01T10:00:00Z",
} as VehicleListing;

function mockApi() {
  return vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path, options) => {
    if (path.startsWith("/api/v1/config/public/")) return config as never;
    if (path.startsWith("/api/v1/catalog/metadata/")) {
      return { categories: [], brands: [], models: [], dynamicAttributes: [] } as never;
    }
    if (path.startsWith("/api/v1/auth/me/")) {
      return { authenticated: true, mfaSatisfied: true, user: adminUser } as never;
    }
    if (path === "/api/v1/admin/status-ribbon/") {
      return {
        functional: {
          platform_mode: "Operativa",
          read_only: false,
          maintenance_active: false,
          published_listings: 8,
          draft_listings: 0,
          pending_requests: 2,
          active_users: 10,
          sanctioned_users: 1,
          open_reports: 0,
          unread_inquiries: 3,
          pending_inquiries: 4,
          pending_appointments: 0,
          unread_total: 3,
        },
      } as never;
    }
    if (path.startsWith("/api/v1/catalog/listings/?")) {
      return { count: 1, total_pages: 1, results: [vehicle] } as never;
    }
    if (path === "/api/v1/catalog/listings/porsche-911-admin/") return vehicle as never;
    if (
      path === "/api/v1/admin/moderation/listings/veh-admin-1/feature/" &&
      options?.method === "PATCH"
    ) {
      return { public_id: vehicle.public_id, is_featured: true } as never;
    }
    if (
      path === "/api/v1/seller/listings/veh-admin-1/transition/" &&
      options?.method === "POST"
    ) {
      return { ...vehicle, status: "paused" } as never;
    }
    if (path === "/api/v1/seller/listings/" && options?.method === "POST") {
      return { public_id: "new-admin-listing", title: "Porsche 911" } as never;
    }
    throw new Error("Ruta no mockeada: " + path);
  });
}

function renderApp(entry: string) {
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

describe("Tier 92 — herramientas de administración integradas", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
  });

  it("muestra la cabecera administrativa con contadores y acceso rojo al panel", async () => {
    mockApi();
    renderApp("/catalogo");

    const ribbon = await screen.findByTestId(
      "xenforo-admin-status-ribbon",
      {},
      { timeout: 5000 }
    );
    expect(within(ribbon).getByText("Solicitudes pendientes")).toBeInTheDocument();
    expect(within(ribbon).getByText("Consultas pendientes")).toBeInTheDocument();
    await waitFor(
      () => {
        expect(within(ribbon).getByTestId("admin-sq-pending-requests")).toHaveTextContent("2");
        expect(within(ribbon).getByTestId("admin-sq-pending-inquiries")).toHaveTextContent("4");
        expect(within(ribbon).getByTestId("admin-sq-sanctioned-users")).toHaveTextContent("1");
      },
      { timeout: 5000 }
    );

    const panelLink = within(ribbon).getByRole("link", { name: /Panel de administración/ });
    expect(panelLink).toHaveAttribute("href", "/panel-admin");
    expect(panelLink.style.backgroundColor).toContain("220");

    expect(screen.queryByRole("link", { name: "Panel" })).not.toBeInTheDocument();

    const header = document.querySelector(".vm-simple-header");
    const sticky = document.querySelector(".vm-sticky-chrome");
    expect(header).not.toBeNull();
    expect(sticky).not.toBeNull();
    expect(sticky!.contains(ribbon)).toBe(true);
    expect(sticky!.contains(header!)).toBe(true);
    expect(
      ribbon.compareDocumentPosition(header!) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("oculta la consulta en el catálogo y ofrece gestionar y destacar", async () => {
    const spy = mockApi();
    renderApp("/catalogo");

    expect(await screen.findByRole("heading", { name: "Porsche 911 Carrera" })).toBeInTheDocument();
    expect(screen.queryByText("Solicitar información")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gestionar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Publicar vehículo" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Destacar Porsche 911 Carrera/i }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/admin/moderation/listings/veh-admin-1/feature/",
        expect.objectContaining({ method: "PATCH", body: { is_featured: true } })
      )
    );
  });

  it("gestiona el vehículo desde su ficha sin pasar por el panel", async () => {
    const spy = mockApi();
    renderApp("/vehiculo/porsche-911-admin");

    expect(await screen.findByRole("heading", { name: "Gestión del vehículo" })).toBeInTheDocument();
    expect(screen.queryByText("Solicitar información")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Destacar$/ }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/admin/moderation/listings/veh-admin-1/feature/",
        expect.objectContaining({ method: "PATCH" })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /Pausar/ }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/seller/listings/veh-admin-1/transition/",
        expect.objectContaining({ method: "POST", body: { action: "pause" } })
      )
    );

    fireEvent.click(screen.getByRole("button", { name: /Editar ficha/ }));
    expect(await screen.findByRole("dialog", { name: "Editar vehículo" })).toBeInTheDocument();
  });

  it("oculta Mis consultas al administrador y le permite publicar directamente", async () => {
    mockApi();
    renderApp("/mi-cuenta");

    expect(await screen.findByRole("heading", { name: "Mi cuenta" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Mis consultas/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Publicar vehículo/ })).toBeInTheDocument();
    expect(screen.getByText(/se publicará directamente/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publicar vehículo" })).toBeInTheDocument();
  });
});
