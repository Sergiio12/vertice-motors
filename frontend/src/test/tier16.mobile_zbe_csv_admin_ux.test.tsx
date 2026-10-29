import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import * as apiClient from "../api/client";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const mockedApiRequest = vi.mocked(apiClient.apiRequest);

const BASE_CONFIG = {
  version: 1,
  sections: {
    branding: {
      brand_name: "VÉRTICE Motors",
      tagline: "Ingeniería verificada",
      contact_phone: "+34 910 608 420",
      contact_email: "clientes@verticemotors.es",
      headquarters_address: "Madrid · Cáceres",
    },
    theme: {
      default_mode: "dark",
      allow_user_mode_toggle: true,
      bg_primary: "#090D0B",
      bg_surface: "#101713",
      bg_elevated: "#16201A",
      brand_forest: "#1B3B2B",
      brand_lime: "#B8F23A",
      text_primary: "#F3F6F4",
      text_secondary: "#A5B3AA",
    },
    feature_flags: {
      favorites: true,
      vehicle_comparison: true,
      financing_simulator: true,
      transfer_calculator: true,
      appointment_booking: true,
      safe_purchase_dossier: true,
      inspection_guide: true,
      notifications_center: true,
      saved_search_alerts: true,
    },
    catalog_schema: { default_sort: "-created_at", page_size: 12 },
    forms_workflows: {
      inquiry_topics: ["Solicitud de información general", "Reserva de unidad"],
      allow_appointment_requests: true,
      allow_abuse_reports: true,
    },
    regional: {
      currency_code: "EUR",
      locale: "es-ES",
      distance_unit: "km",
      power_unit: "CV",
      default_region: "Madrid",
    },
    seo: { enable_vehicle_jsonld: true, default_title_suffix: "VÉRTICE Motors" },
    ui_copy: {},
    footer_navigation: { legal_note: "VÉRTICE Motors" },
  },
};

describe("TDD Tier 16 — Orden Móvil Semántico, Comprobador ZBE 100 % Backend y Exportación CSV Cifrada", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:vertice-csv");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vertice-csv");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    }
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  it("sitúa h1 antes que h2 para móvil y calcula movilidad ZBE + ahorro anual 100 % en servidor con 0 violaciones WCAG", async () => {
    mockedApiRequest.mockImplementation(async (url: string, opts?: { method?: string }) => {
      if (url.startsWith("/api/v1/config/public/")) return BASE_CONFIG;
      if (url.startsWith("/api/v1/catalog/metadata/")) {
        return {
          categories: [{ slug: "coches", name: "Coches" }],
          brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
          dynamicAttributes: [],
          AutonomousRegions: ["Madrid", "Extremadura", "Cataluña"],
        };
      }
      if (url === "/api/v1/auth/me/") return { authenticated: false, user: null };
      if (url === "/api/v1/catalog/listings/porsche-taycan-zbe/") {
        return {
          public_id: "11111111-1111-1111-1111-111111111111",
          slug: "porsche-taycan-zbe",
          title: "Porsche Taycan 4S Batería Performance Plus",
          category_slug: "coches",
          category_name: "Coches",
          brand_slug: "porsche",
          brand_name: "Porsche",
          model_name: "Taycan 4S",
          year: 2025,
          price_eur: 109500,
          monthly_from_eur: 1170,
          mileage_km: 6200,
          power_cv: 598,
          fuel_type: "electrico",
          transmission: "automatico",
          color: "Blanco",
          province: "Madrid",
          city: "Madrid",
          description: "Unidad 100 % eléctrica verificada con historial oficial completo.",
          status: "published",
          is_featured: true,
          primary_image: "https://images.example.com/taycan.jpg",
          images: [{ id: 1, image_url: "https://images.example.com/taycan.jpg", alt_text: "Porsche Taycan", width: 1200, height: 800, display_order: 1 }],
          commercial_tags: ["Certificado VÉRTICE"],
          dynamic_attributes: {},
          environmental_badge: {
            code: "0",
            label: "DGT CERO Emisiones",
            zbe_summary: "Circulación libre en Zonas de Bajas Emisiones.",
          },
          seller: {
            display_name: "Vértice Selección Madrid",
            seller_type: "dealer",
            dealer_verified: true,
            dealer_slug: "vertice-madrid",
          },
        };
      }
      if (url.endsWith("/similar/")) return { results: [] };
      if (url.endsWith("/inspection-guide/")) return { title_es: "Guía", summary_es: "Resumen", inspection_points: [], suggested_questions_es: [] };
      if (url.endsWith("/quote/")) {
        return {
          price_eur: 109500,
          financing: {
            down_payment_pct: 20,
            down_payment_eur: 21900,
            principal_eur: 87600,
            months: 60,
            tin_pct: 6.45,
            tae_pct: 7.32,
            opening_fee_pct: 1.5,
            opening_fee_eur: 1314,
            monthly_installment_eur: 1712,
            total_interest_eur: 15120,
            total_cost_of_credit_eur: 16434,
            total_owed_eur: 104034,
          },
          transfer: {
            region: "Madrid",
            sale_mode: "dealer",
            itp_rate_pct: 0,
            itp_eur: 0,
            dgt_fee_eur: 55,
            agency_fee_eur: 0,
            vat_included: true,
            total_transfer_cost_eur: 55,
            total_acquisition_eur: 109555,
            tax_note: "IVA incluido en el precio.",
          },
        };
      }
      if (url === "/api/v1/catalog/listings/porsche-taycan-zbe/zbe-mobility-check/" && opts?.method === "POST") {
        return {
          city: "Madrid",
          badge_code: "0",
          badge_label_es: "DGT CERO Emisiones",
          access_status: "libre_total",
          verdict_title_es: "Acceso libre total en Madrid y parquímetro gratuito",
          explanation_es: "Con distintivo DGT CERO Emisiones puedes entrar y aparcar sin restricciones en Madrid.",
          ser_parking_discount_pct: 100,
          ivtm_tax_discount_pct: 75,
          parks_on_street: true,
          estimated_annual_urban_saving_eur: 651,
        };
      }
      return {};
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-taycan-zbe"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const h1 = await screen.findByRole("heading", { level: 1, name: /Porsche Taycan 4S Batería Performance Plus/i });
    const specsH2 = screen.getByRole("heading", { level: 2, name: /Especificaciones técnicas/i });

    // El título y precio deben preceder a Especificaciones técnicas en el flujo DOM para móvil y lectores de pantalla
    expect(h1.compareDocumentPosition(specsH2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const zbeBtn = screen.getByRole("button", { name: /Comprobar ZBE y ahorro en mi ciudad/i });
    fireEvent.click(zbeBtn);

    await waitFor(() => {
      expect(screen.getByText(/Acceso libre total en Madrid y parquímetro gratuito/i)).toBeInTheDocument();
      expect(screen.getByText(/651\s*€\/año/i)).toBeInTheDocument();
    });

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });

  it("descarga CSV de vendedor por canal cifrado apiRequest y evita etiquetas duplicadas como Puertas (puertas)", async () => {
    mockedApiRequest.mockImplementation(async (url: string) => {
      if (url.startsWith("/api/v1/config/public/")) return BASE_CONFIG;
      if (url.startsWith("/api/v1/catalog/metadata/")) {
        return {
          categories: [{ slug: "coches", name: "Coches" }],
          brands: [{ slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
          dynamicAttributes: [
            {
              id: 1,
              category_slug: "coches",
              key: "puertas",
              label: "Puertas",
              field_type: "number",
              unit: "puertas",
              options: [],
              is_required: false,
              is_filterable: false,
            },
          ],
          AutonomousRegions: ["Madrid", "Extremadura"],
        };
      }
      if (url === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          user: {
            public_id: "sel-1",
            email: "vendedor.demo@verticemotors.local",
            full_name: "Javier Ortega",
            role_slug: "seller",
            role_name: "Vendedor",
            seller_type: "dealer",
            dealer_verified: true,
            mfa_enabled: false,
            account_status: "active",
            permissions: ["marketplace.create_listings"],
          },
        };
      }
      if (url === "/api/v1/seller/listings/export-csv/?enc_csv=1") {
        return {
          filename: "inventario_vertice_motors.csv",
          rows_count: 2,
          csv_content: "category_slug,brand_slug,model_name\ncoches,porsche,911\n",
        };
      }
      if (url.startsWith("/api/v1/auth/sessions/")) return { sessions: [] };
      return { results: [] };
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=listings"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/mi-cuenta" element={<AccountPortalPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const exportBtn = await screen.findByRole("button", { name: /Exportar CSV/i });
    fireEvent.click(exportBtn);

    await waitFor(() => {
      expect(mockedApiRequest).toHaveBeenCalledWith("/api/v1/seller/listings/export-csv/?enc_csv=1");
    });

    fireEvent.click(screen.getByRole("button", { name: /Nuevo anuncio/i }));
    expect(await screen.findByLabelText(/^Puertas$/i)).toBeInTheDocument();
    expect(screen.queryByText(/Puertas\s*\(puertas\)/i)).not.toBeInTheDocument();

    const axeRes = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
    expect(axeRes.violations).toEqual([]);
  });
});
