import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "../App";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { AdminInquiriesTab } from "../pages/admin/AdminInquiriesTab";
import { PUBLIC_CONFIG_DEFAULTS } from "../utils/publicConfigCache";
import * as apiClient from "../api/client";
import type { VehicleListing } from "../types/domain";

const simpleConfig = {
  ...PUBLIC_CONFIG_DEFAULTS,
  sections: {
    ...PUBLIC_CONFIG_DEFAULTS.sections,
    modules_features: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.modules_features,
      simple_mode: true,
      require_login: false,
      catalog_public: true,
      seller_contact: true,
    },
  },
};

const vehicle = {
  public_id: "veh-simple-1",
  slug: "porsche-911-simple",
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

function mockApi(config: typeof simpleConfig = simpleConfig) {
  return vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
    if (path.startsWith("/api/v1/config/public/")) return config as never;
    if (path.startsWith("/api/v1/catalog/metadata/")) {
      return {
        categories: [
          { slug: "coches", name: "Coches" },
          { slug: "motos", name: "Motos" },
        ],
        brands: [{ slug: "porsche", name: "Porsche" }],
        models: [],
        dynamicAttributes: [],
      } as never;
    }
    if (path.startsWith("/api/v1/auth/me/")) {
      return { authenticated: false } as never;
    }
    if (path.startsWith("/api/v1/catalog/listings/")) {
      return { count: 1, next: null, results: [vehicle] } as never;
    }
    throw new Error("Ruta no mockeada: " + path);
  });
}

function renderSimple(entry: string) {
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

describe("Tier 82 — Modo simple de compraventa", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    apiClient.clearApiMemoryCache();
  });

  it("muestra una portada mínima y un catálogo con filtros compactos escondidos", async () => {
    mockApi();

    const { unmount } = renderSimple("/");
    expect(await screen.findByText("Encuentra tu próximo vehículo.")).toBeInTheDocument();
    expect(screen.queryByText(/Comparador/i)).not.toBeInTheDocument();
    unmount();

    renderSimple("/catalogo");
    expect(await screen.findByRole("heading", { name: "Catálogo" })).toBeInTheDocument();
    expect(await screen.findByText("1 vehículo disponible")).toBeInTheDocument();
    expect(screen.queryByLabelText("Categoría")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Filtros/i }));
    expect(screen.getByLabelText("Categoría")).toBeInTheDocument();
    expect(screen.getByLabelText("Marca")).toBeInTheDocument();
    expect(screen.getByLabelText("Precio máximo (€)")).toBeInTheDocument();
  });

  it("exige iniciar sesión y ofrece registro cuando require_login está activo", async () => {
    const gatedConfig = {
      ...simpleConfig,
      sections: {
        ...simpleConfig.sections,
        modules_features: {
          ...simpleConfig.sections.modules_features,
          require_login: true,
        },
      },
    };
    mockApi(gatedConfig);

    renderSimple("/catalogo");

    expect(await screen.findByRole("heading", { name: "Accede a tu cuenta" })).toBeInTheDocument();
    expect(screen.getByText(/Inicia sesión para consultar el catálogo/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Crear una cuenta/i }));
    expect(await screen.findByLabelText("Nombre completo")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText(/Contraseña/i)).toBeInTheDocument();
  });

  it("facilita al administrador la bandeja de consultas con los datos de contacto", async () => {
    const spy = vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path.startsWith("/api/v1/admin/operations/communications/")) {
        return {
          summary: { total_count: 1, new_count: 1, pending_count: 1, answered_count: 0 },
          inquiries: [
            {
              id: 7,
              listing_title: "Porsche 911 Carrera",
              listing_slug: "porsche-911-simple",
              listing_public_id: "veh-simple-1",
              listing_status: "published",
              sender_name: "Ana Pérez",
              sender_email: "ana@example.com",
              sender_phone: "600123123",
              topic: "Solicitud de información",
              message: "¿Sigue disponible?",
              reply_message: "",
              status: "new",
              status_label: "Enviada — pendiente de respuesta",
              admin_status_label: "Nueva",
              created_at: "2026-12-01T10:00:00Z",
            },
          ],
          appointments: [],
        } as never;
      }
      if (path === "/api/v1/admin/operations/inquiries/7/") {
        return { status: "answered", status_label: "Respondida" } as never;
      }
      if (path.startsWith("/api/v1/admin/moderation/listings/")) {
        return { results: [], counts: {} } as never;
      }
      throw new Error("Ruta no mockeada: " + path);
    });

    render(
      <MemoryRouter>
        <PlatformProvider>
          <AdminInquiriesTab />
        </PlatformProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("ana@example.com")).toBeInTheDocument();
    expect(screen.getByText("600123123")).toBeInTheDocument();
    expect(screen.getByText("¿Sigue disponible?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Marcar atendida/i }));
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith(
        "/api/v1/admin/operations/inquiries/7/",
        expect.objectContaining({ method: "PATCH", body: { status: "answered" } })
      )
    );
  });
});
