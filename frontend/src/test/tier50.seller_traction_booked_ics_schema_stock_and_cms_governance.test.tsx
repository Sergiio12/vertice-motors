import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";

import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import type { VehicleListing } from "../types/domain";

const ALL_ADMIN_PERMS = [
  "moderation.review_listings",
  "config.view_admin",
  "catalog.manage_schema",
  "cms.manage_content",
  "users.view_directory",
  "users.manage_accounts",
  "users.manage_roles",
  "legal_internal.view_developer_liability_notice",
];

const VEH_WITH_TRACTION: VehicleListing = {
  public_id: "veh-t50-01",
  slug: "porsche-911-gts-t50",
  title: "Porsche 911 Carrera GTS T50",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "911 GTS",
  year: 2024,
  price_eur: 162900,
  monthly_from_eur: 1980,
  mileage_km: 6100,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  province: "Madrid",
  city: "Madrid",
  color: "Negro",
  description: "Unidad nacional con libro sellado.",
  commercial_tags: [],
  dynamic_attributes: { carroceria: "Coupe" },
  environmental_badge: { code: "C", label: "DGT C", zbe_summary: "Acceso ZBE." },
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  images: [
    {
      id: 1,
      image_url: "/media/vehicles/porsche-911-gt.jpg",
      alt_text: "Frontal",
      display_order: 0,
      width: 1200,
      height: 800,
    },
  ],
  seller_traction: {
    favorites_count: 3,
    inquiries_count: 2,
    unanswered_inquiries_count: 1,
    appointments_count: 1,
    days_on_market: 6,
  },
  is_featured: true,
  status: "published",
  status_label: "Publicado",
  allowed_actions: ["pause", "mark_sold", "withdraw"],
  is_favorited: false,
  published_at: "2026-10-28T10:00:00Z",
};

const VEH_PENDING_QUIET: VehicleListing = {
  ...VEH_WITH_TRACTION,
  public_id: "veh-t50-02",
  slug: "bmw-r1300gs-t50",
  title: "BMW R 1300 GS Trophy T50",
  category_slug: "motos",
  category_name: "Motos",
  brand_name: "BMW",
  brand_slug: "bmw",
  model_name: "R 1300 GS",
  price_eur: 23900,
  status: "pending_moderation",
  status_label: "Pendiente de moderación",
  seller_traction: {
    favorites_count: 0,
    inquiries_count: 0,
    unanswered_inquiries_count: 0,
    appointments_count: 0,
    days_on_market: null,
  },
};

const PUBLIC_CFG = {
  version: 1,
  isPreview: false,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_monogram: "VM",
      brand_tagline: "Compraventa transparente",
      logo_primary_url: "",
      logo_alt_url: "",
      favicon_url: "",
      theme_mode: "dark",
      allow_user_theme_toggle: false,
      bg_primary: "#050706",
      bg_surface: "#090D0A",
      bg_elevated: "#0F1612",
      brand_forest: "#103D2B",
      brand_accent: "#35C879",
      text_on_accent: "#04110A",
      text_primary: "#EDF3EF",
      text_secondary: "#A3ADA6",
      border_subtle: "#19231D",
      status_success: "#35C879",
      status_warning: "#EAB308",
      status_danger: "#EF4444",
      font_display: "Outfit",
      font_body: "Manrope",
      font_mono: "IBM Plex Mono",
      radius_profile: "precision",
      card_density: "comfortable",
      ui_labels: {},
    },
    homepage: {
      hero_title: "Vehículos seleccionados",
      hero_subtitle: "Cálculo en servidor.",
      hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
      hero_primary_cta_label: "Catálogo",
      hero_primary_cta_href: "/catalogo",
      hero_secondary_cta_label: "Ayuda",
      hero_secondary_cta_href: "/ayuda",
      sections_order: ["featured_vehicles"],
      value_pillars: [],
    },
    navigation_footer: {
      header_links: [{ label: "Catálogo", href: "/catalogo" }],
      footer_columns: [],
      contact_phone: "+34 900 123 456",
      contact_email: "contacto@verticemotors.es",
      address_line: "Madrid",
      opening_hours: "L-V 09:30-20:00",
      copyright_notice: "© 2026 VÉRTICE Motors",
      social_links: [],
    },
    modules_features: {
      financing_simulator: true,
      transfer_cost_calculator: true,
      vehicle_comparison: true,
      favorites: true,
      saved_search_alerts: true,
      appointment_booking: true,
      seller_contact: true,
      user_listing_publication: true,
      abuse_reporting: true,
      notifications_center: true,
    },
    catalog_schema: {
      default_page_size: 12,
      default_sort: "-published_at",
      max_images_per_listing: 10,
      show_sold_in_catalog: true,
    },
    regional: {
      country_code: "ES",
      currency_code: "EUR",
      distance_unit: "km",
      transfer_tax_rates_by_region: { Madrid: 4.0 },
    },
    users_permissions: {
      allow_public_registration: true,
      require_email_verification_to_publish: false,
      require_admin_moderation_before_publish: true,
      auto_quarantine_reports_threshold: 3,
    },
    legal_privacy: {
      operator_legal_name: "VÉRTICE Motors S.L.",
      operator_tax_id: "B00000000",
      privacy_contact_email: "privacidad@verticemotors.es",
      cookie_banner_enabled: false,
      cookie_banner_text: "",
    },
  },
};

describe("Tier 50 — Seller Listing Traction & Fleet Filter, Instant Booked Appointment .ics Pass, Brand Stock Telemetry & CMS Governance", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => "blob:vertice-ics");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vertice-ics");
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }
  });

  it("renders per-listing buyer traction and filters seller requests in /mi-cuenta?tab=requests with 0 axe violations", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          user: {
            public_id: "usr-seller-t50",
            email: "lucia@verticemotors.es",
            full_name: "Lucía Vendedora",
            phone: "",
            city: "Madrid",
            seller_type: "private",
            company_name: "",
            role_slug: "user",
            role_name: "Usuario",
            account_status: "active",
            email_verified: true,
            mfa_enabled: false,
            requires_mfa: false,
            marketing_opt_in: false,
            permissions: ["marketplace.create_listings"],
            created_at: "2025-05-10T10:00:00Z",
          },
        };
      }
      if (path === "/api/v1/seller/dashboard-summary/") {
        return {
          published_count: 1,
          pending_moderation_count: 1,
          draft_count: 0,
          sold_count: 0,
          total_portfolio_eur: 186800,
          favorites_received_count: 3,
          unanswered_inquiries_count: 1,
          pending_appointments_count: 0,
          action_tips_es: ["Tienes 1 consulta sin responder."],
        };
      }
      if (path === "/api/v1/seller/listings/") {
        return { results: [VEH_WITH_TRACTION, VEH_PENDING_QUIET] };
      }
      return { results: [], unread_count: 0 };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=requests"]}>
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

    const tractionStrips = await screen.findAllByTestId("vm-seller-listing-traction");
    expect(tractionStrips[0]).toHaveTextContent(/3 en guardados/i);
    expect(tractionStrips[0]).toHaveTextContent(/6 días publicado/i);

    const filterRail = screen.getByTestId("vm-seller-requests-filter-rail");
    await user.click(
      screen.getByRole("button", { name: /Con consultas nuevas/i })
    );
    expect(filterRail).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Porsche 911 Carrera GTS T50/i)).toBeInTheDocument();
      expect(screen.queryByText(/BMW R 1300 GS Trophy T50/i)).not.toBeInTheDocument();
    });

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders instant reference code and 1-tap .ics calendar pass right after booking an appointment on VehicleDetailPage with 0 axe violations", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null };
      if (path.startsWith("/api/v1/catalog/listings/porsche-911-gts-t50/similar/")) return { results: [] };
      if (path === "/api/v1/catalog/listings/porsche-911-gts-t50/available-slots/") {
        return {
          slots: [
            { datetime_local: "2026-11-06T11:00", label_es: "Viernes 11:00" },
          ],
        };
      }
      if (path === "/api/v1/catalog/listings/porsche-911-gts-t50/appointments/" && opts?.method === "POST") {
        return {
          public_id: "appt-t50-01",
          reference_code: "VM-CITA-A1B2C3",
          ics_filename: "cita-vertice-porsche-911-gts-t50.ics",
          ics_content: "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nSUMMARY:Porsche 911 GTS\r\nEND:VCALENDAR\r\n",
          status: "pending",
        };
      }
      if (path === "/api/v1/catalog/listings/porsche-911-gts-t50/") return VEH_WITH_TRACTION;
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-gts-t50"]}>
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

    const apptTabBtn = await screen.findByRole("button", { name: /Solicitar cita/i });
    await user.click(apptTabBtn);

    const nameInputs = await screen.findAllByLabelText(/^Nombre$/i);
    await user.clear(nameInputs[0]);
    await user.type(nameInputs[0], "Marcos Visitante");

    const emailInputs = screen.getAllByLabelText(/^Correo electrónico$/i);
    await user.clear(emailInputs[0]);
    await user.type(emailInputs[0], "marcos@ejemplo.es");

    const slotBtn = await screen.findByRole("button", { name: /Viernes 11:00/i });
    await user.click(slotBtn);

    const submitApptBtn = screen.getByRole("button", { name: /Confirmar solicitud de cita/i });
    await user.click(submitApptBtn);

    const passBox = await screen.findByTestId("vm-booked-appointment-pass");
    expect(passBox).toHaveTextContent(/VM-CITA-A1B2C3/);

    const icsBtn = screen.getByTestId("vm-download-booked-ics-btn");
    await user.click(icsBtn);
    expect(URL.createObjectURL).toHaveBeenCalled();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders schema summary strip and live published stock per brand in /panel-admin?tab=schema with 0 axe violations", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return {
          categories: [{ id: 1, slug: "coches", name: "Coches" }],
          brands: [
            { id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true, published_listings_count: 4 },
            { id: 2, slug: "ducati", name: "Ducati", country_origin: "Italia", category_slugs: ["motos"], is_active: true, published_listings_count: 0 },
          ],
          dynamicAttributes: [
            { id: 10, key: "carroceria", label: "Carrocería", category_slug: "coches", category_name: "Coches", field_type: "select", is_filterable: true, is_required: true, options: ["SUV", "Coupe"] },
          ],
        };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          reauthenticated_recently: true,
          reauth_remaining_seconds: 560,
          user: {
            public_id: "adm-t50",
            email: "admin@verticemotors.es",
            full_name: "Admin T50",
            phone: "",
            city: "Madrid",
            seller_type: "professional",
            company_name: "VÉRTICE Motors",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            marketing_opt_in: false,
            permissions: ALL_ADMIN_PERMS,
            created_at: "2026-01-01T00:00:00Z",
          },
        };
      }
      return { results: [], counts: {} };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=schema"]}>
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

    const schemaStrip = await screen.findByTestId("vm-admin-schema-summary-strip");
    expect(schemaStrip).toHaveTextContent(/Marcas con stock/i);
    expect(screen.getByText(/4 publicados/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders CMS editorial governance strip and direct public view link in /panel-admin?tab=cms with 0 axe violations", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PUBLIC_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [{ id: 1, slug: "coches", name: "Coches" }], brands: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") {
        return {
          authenticated: true,
          mfa_satisfied: true,
          reauthenticated_recently: true,
          reauth_remaining_seconds: 560,
          user: {
            public_id: "adm-t50",
            email: "admin@verticemotors.es",
            full_name: "Admin T50",
            phone: "",
            city: "Madrid",
            seller_type: "professional",
            company_name: "VÉRTICE Motors",
            role_slug: "admin",
            role_name: "Administrador",
            account_status: "active",
            email_verified: true,
            mfa_enabled: true,
            requires_mfa: true,
            marketing_opt_in: false,
            permissions: ALL_ADMIN_PERMS,
            created_at: "2026-01-01T00:00:00Z",
          },
        };
      }
      if (path === "/api/v1/admin/cms/pages/") {
        return {
          summary: {
            total_pages: 4,
            published_pages_count: 3,
            hidden_pages_count: 1,
            protected_legal_count: 3,
            visible_faqs_count: 5,
          },
          results: [
            {
              slug: "sobre-nosotros",
              title: "Sobre VÉRTICE Motors",
              summary: "Filosofía comercial.",
              body_markdown: "## Transparencia\n\nTexto editorial.",
              is_published: true,
              updated_at: "2026-11-01T10:00:00Z",
            },
          ],
        };
      }
      if (path === "/api/v1/admin/cms/faqs/") {
        return { results: [] };
      }
      return { results: [], counts: {} };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=cms"]}>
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

    const cmsStrip = await screen.findByTestId("vm-admin-cms-governance-strip");
    expect(cmsStrip).toHaveTextContent(/Páginas publicadas/i);
    expect(cmsStrip).toHaveTextContent(/FAQs visibles/i);
    expect(screen.getByRole("link", { name: /Abrir vista pública/i })).toHaveAttribute(
      "href",
      "/p/sobre-nosotros"
    );

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });
});
