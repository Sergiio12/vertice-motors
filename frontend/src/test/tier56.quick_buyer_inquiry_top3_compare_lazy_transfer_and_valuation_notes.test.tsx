import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { CatalogPage } from "../pages/CatalogPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const apiMock = vi.fn();

vi.mock("../api/client", () => ({
  apiRequest: (...args: unknown[]) => apiMock(...args),
  clearApiMemoryCache: vi.fn(),
  setCsrfToken: vi.fn(),
  revokeActiveCryptoChannel: vi.fn(),
  ApiRequestError: class ApiRequestError extends Error {
    status: number;
    code: string;
    details: Record<string, unknown>;
    constructor(status: number, code: string, message: string, details = {}) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

const BASE_PUBLIC_CONFIG = {
  version: 1,
  published_at: "2026-11-09T10:00:00Z",
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_tagline: "Compra y venta de automóviles y motocicletas",
      default_theme: "dark",
      allow_user_theme_toggle: true,
      accent_color: "#2EE59D",
      bg_primary: "#090B0E",
      bg_surface: "#11151B",
      text_primary: "#F4F6F8",
      text_secondary: "#A4AEBA",
      border_radius_preset: "md",
      button_style_preset: "solid",
      font_heading: "Outfit",
      font_body: "Manrope",
      font_mono: "IBM Plex Mono",
    },
    modules_features: {
      catalog_public: true,
      favorites: true,
      vehicle_comparison: true,
      saved_search_alerts: true,
      notifications_center: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      viewing_appointments: true,
      seller_contact: true,
      abuse_reporting: true,
      user_listing_publication: true,
      prior_moderation: true,
      advanced_search: true,
    },
    catalog_schema: {
      default_page_size: 12,
      default_sort: "-published_at",
      show_sold_in_catalog: true,
      max_photos_per_listing: 12,
      allowed_fuel_types: [
        { value: "gasolina", label: "Gasolina" },
        { value: "electrico", label: "Eléctrico" },
      ],
      allowed_transmissions: [
        { value: "automatico", label: "Automático" },
        { value: "manual", label: "Manual" },
      ],
      commercial_tags: [],
      sort_options: [{ value: "-published_at", label: "Más recientes" }],
    },
    forms_workflows: {
      registration_require_phone: false,
      allow_seller_self_registration: true,
      listing_min_description_chars: 40,
      listing_require_city: true,
      listing_require_year: true,
      contact_require_phone: false,
      contact_max_message_chars: 1200,
      contact_topics: [
        "Información general",
        "Disponibilidad y visita",
        "Historial de mantenimiento",
        "Vehículo a cambio",
      ],
    },
    regional: {
      default_locale: "es-ES",
      supported_locales: ["es-ES"],
      currency_code: "EUR",
      currency_symbol: "€",
      supported_currencies: ["EUR"],
      distance_unit: "km",
      power_unit: "CV",
      date_format: "DD/MM/YYYY",
      timezone_display: "Europe/Madrid",
      default_phone_prefix: "+34",
      market_country: "ES",
      transfer_tax_rates_by_region: { Madrid: 4 },
    },
    content_pages: {
      header_links: [{ label: "Catálogo", href: "/catalogo" }],
      footer_legal_links: [{ label: "Privacidad", href: "/p/privacidad" }],
      contact_email: "contacto@verticemotors.es",
      contact_phone: "+34 910 000 000",
      contact_address: "Madrid",
      business_hours: "L-V 09:00-20:00",
      copyright_notice: "© 2026 VÉRTICE Motors",
      ui_labels: {},
    },
    users_permissions: {},
    operational_public: {
      read_only_marketplace: false,
      maintenance_banner_active: false,
      maintenance_message: "",
    },
  },
};

const BASE_METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches", is_active: true }],
  brands: [
    {
      id: 1,
      slug: "porsche",
      name: "Porsche",
      country_origin: "Alemania",
      category_slugs: ["coches"],
      is_active: true,
      published_listings_count: 2,
    },
  ],
  models: [],
  dynamicAttributes: [],
};

const CompareObserver: React.FC = () => {
  const { compared, isModalOpen } = useCompare();
  return (
    <div data-testid="compare-observer">
      {compared.length}:{String(isModalOpen)}
    </div>
  );
};

describe("Tier 56 — 1-Tap Buyer Inquiry Templates, Top-3 Catalog Compare & Admin Valuation Appraisal Templates", () => {
  beforeEach(() => {
    apiMock.mockReset();
    window.sessionStorage.clear();
  });

  it("populates courteous vehicle-specific buyer inquiry in 1 tap on VehicleDetailPage with 0 axe violations", async () => {
    const user = userEvent.setup();
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") return { authenticated: false };
      if (path === "/api/v1/catalog/listings/porsche-911-t56/") {
        return {
          public_id: "veh-56-1",
          slug: "porsche-911-t56",
          title: "Porsche 911 Carrera GTS",
          category_slug: "coches",
          category_name: "Coches",
          brand_name: "Porsche",
          brand_slug: "porsche",
          model_name: "911 Carrera GTS",
          year: 2024,
          price_eur: 145000,
          monthly_from_eur: 1690,
          mileage_km: 6400,
          power_cv: 480,
          fuel_type: "gasolina",
          transmission: "automatico",
          province: "Madrid",
          city: "Madrid",
          description: "Unidad nacional con libro oficial completo.",
          commercial_tags: [],
          dynamic_attributes: {},
          primary_image: "/media/vehicles/porsche-911-gt.jpg",
          images: [],
          price_history: [],
          status: "published",
          seller: {
            display_name: "Carlos V.",
            seller_type: "private",
            city: "Madrid",
            member_since_year: 2024,
            published_listings_count: 1,
            sold_listings_count: 0,
            response_rate_pct: 100,
            response_badge_es: "Respuesta ágil verificada",
          },
        };
      }
      if (path.includes("/financing-scenarios/")) {
        return { scenarios: [] };
      }
      if (path.includes("/quote/")) {
        return {
          financing: {
            monthly_installment_eur: 1690,
            down_payment_eur: 29000,
            financed_principal_eur: 116000,
            opening_fee_eur: 1740,
            total_interest_eur: 14200,
            total_cost_eur: 160940,
            tae_approx_pct: 6.45,
          },
        };
      }
      return { results: [] };
    });

    const detailRender = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-t56"]}>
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

    const quickAvailBtn = await screen.findByTestId("btn-quick-msg-availability");
    await user.click(quickAvailBtn);

    const msgBox = screen.getByLabelText(/Mensaje/i) as HTMLTextAreaElement;
    expect(msgBox.value).toMatch(/Porsche 911 Carrera GTS/i);
    expect(msgBox.value).toMatch(/disponible/i);
    expect((await axe.run(detailRender.container)).violations).toHaveLength(0);
    detailRender.unmount();
  });

  it("loads top visible catalog results into comparator in 1 click and applies 1-tap valuation note templates in AdminWorkspacePage", async () => {
    const user = userEvent.setup();
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA;
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfaSatisfied: true,
          csrfToken: "csrf-adm-56",
          sudoUntilTs: Math.floor(Date.now() / 1000) + 600,
          user: {
            public_id: "adm-56",
            email: "admin@verticemotors.es",
            full_name: "Elena Admin",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            permissions: ["moderation.review_listings", "config.view_admin"],
          },
        };
      }
      if (path.startsWith("/api/v1/catalog/listings/")) {
        return {
          count: 2,
          results: [
            {
              public_id: "cat-56-1",
              slug: "porsche-911-cat-1",
              title: "Porsche 911 GTS",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 GTS",
              year: 2024,
              price_eur: 145000,
              monthly_from_eur: 1690,
              mileage_km: 6000,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: [],
              dynamic_attributes: {},
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              status: "published",
            },
            {
              public_id: "cat-56-2",
              slug: "porsche-taycan-cat-2",
              title: "Porsche Taycan 4S",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "Taycan 4S",
              year: 2024,
              price_eur: 112000,
              monthly_from_eur: 1290,
              mileage_km: 8200,
              power_cv: 544,
              fuel_type: "electrico",
              transmission: "automatico",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: [],
              dynamic_attributes: {},
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              status: "published",
            },
          ],
        };
      }
      if (path.startsWith("/api/v1/admin/valuations/")) {
        return {
          summary: { pending_count: 1, reviewed_count: 0, total_count: 1 },
          results: [
            {
              public_id: "val-56-1",
              reference_code: "TAS-5601",
              status: "pending",
              status_label_es: "Pendiente",
              category_slug: "coches",
              brand_slug: "porsche",
              brand_name: "Porsche",
              model_name: "Macan GTS",
              year: 2023,
              mileage_km: 14000,
              power_cv: 440,
              fuel_type: "gasolina",
              transmission: "automatico",
              requester_name: "Laura Propietaria",
              requester_email: "laura@ejemplo.es",
              estimated_min_eur: 78000,
              estimated_ideal_eur: 83000,
              estimated_max_eur: 87000,
              created_at: "2026-11-09T10:00:00Z",
            },
          ],
        };
      }
      return { results: [] };
    });

    const catRender = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <CompareObserver />
              <Routes>
                <Route path="/catalogo" element={<CatalogPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const compareTopBtn = await screen.findByTestId("btn-compare-top-results");
    await user.click(compareTopBtn);
    await waitFor(() => {
      expect(screen.getByTestId("compare-observer").textContent).toBe("2:true");
    });
    expect((await axe.run(catRender.container)).violations).toHaveLength(0);
    catRender.unmount();

    const adminValRender = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=valuations"]}>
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

    const optNoteBtn = await screen.findByTestId("btn-val-note-optimal");
    await user.click(optNoteBtn);
    const noteInput = screen.getByLabelText(/Observaciones de tasación|Notas de tasación|Observaciones para el propietario/i) as HTMLInputElement;
    expect(noteInput.value).toMatch(/mercado/i);
    expect((await axe.run(adminValRender.container)).violations).toHaveLength(0);
    adminValRender.unmount();
  });
});
