import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { PlatformProvider } from "../context/PlatformContext";
import { ComparePage } from "../pages/ComparePage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import { PublicContentPage } from "../pages/PublicContentPage";
import type { VehicleListing } from "../types/domain";

vi.mock("../api/client", async () => {
  const actual = await vi.importActual<typeof import("../api/client")>("../api/client");
  return {
    ...actual,
    apiRequest: vi.fn(),
  };
});

const mockedApiRequest = vi.mocked(apiClient.apiRequest);

const ADMIN_USER = {
  public_id: "usr-admin-t48",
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

const VEH_A: VehicleListing = {
  public_id: "veh-t48-a",
  slug: "porsche-911-gts-t48",
  title: "Porsche 911 GTS",
  category_slug: "coches",
  category_name: "Coches",
  brand_slug: "porsche",
  brand_name: "Porsche",
  model_name: "911",
  year: 2024,
  mileage_km: 7200,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  price_eur: 164000,
  monthly_from_eur: 1850,
  province: "Madrid",
  city: "Madrid",
  color: "Negro",
  status: "published",
  is_featured: true,
  is_favorited: false,
  published_at: "2026-10-25T10:00:00Z",
  commercial_tags: [],
  dynamic_attributes: {},
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  environmental_badge: { code: "C", label: "Etiqueta C", zbe_summary: "Acceso ZBE" },
};

const VEH_B: VehicleListing = {
  ...VEH_A,
  public_id: "veh-t48-b",
  slug: "porsche-macan-ev-t48",
  title: "Porsche Macan Electric",
  model_name: "Macan",
  year: 2025,
  mileage_km: 3100,
  power_cv: 408,
  fuel_type: "electrico",
  price_eur: 89500,
  monthly_from_eur: 990,
  environmental_badge: { code: "0", label: "Etiqueta 0", zbe_summary: "Libre acceso ZBE" },
};

describe("Tier 48 — Shareable Compare Deep-Link, Admin Reports Risk Triage, Users Governance Telemetry & CMS Link Copy", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    mockedApiRequest.mockReset();

    mockedApiRequest.mockImplementation(async (path: string, options?: { method?: string; body?: unknown }) => {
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

      if (path.startsWith("/api/v1/config/public") || path === "/api/v1/platform/bootstrap/") {
        return {
          version: 1,
          isPreview: false,
          sections: {
            visual_identity: {
              brand_name: "VÉRTICE Motors",
              brand_monogram: "VM",
              brand_tagline: "Compra y venta selecta",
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
              hero_secondary_cta_label: "Publicar",
              hero_secondary_cta_href: "/mi-cuenta",
              show_quick_search: true,
              featured_section_title: "Destacados",
              featured_section_subtitle: "",
              categories_section_title: "Segmentos",
              cars_card_title: "Coches",
              cars_card_description: "Turismos",
              motos_card_title: "Motos",
              motos_card_description: "Motocicletas",
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero"],
              sections_visibility: { hero: true },
            },
            content_pages: {
              announcement_enabled: false,
              announcement_text: "",
              header_links: [{ label: "Catálogo", href: "/catalogo" }],
              footer_links: [{ label: "Aviso Legal", href: "/pagina/aviso-legal-operador" }],
              corporate_info: {
                legal_entity_placeholder: "VÉRTICE Motors S.L.",
                contact_email: "contacto@verticemotors.es",
                contact_phone: "+34 910 608 420",
                headquarters_address: "Madrid",
                business_hours: "L-V 09:30-20:00",
              },
            },
            catalog_schema: {
              default_sort: "-published_at",
              sort_options: [{ value: "-published_at", label: "Más recientes" }],
              allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            regional: { transfer_tax_rates_by_region: { Madrid: 4.0, Andalucía: 4.0 } },
            forms_workflows: {
              contact_topics: ["Información general"],
              contact_require_phone: false,
              contact_max_message_chars: 1200,
              listing_min_description_chars: 40,
            },
            feature_toggles: {
              featured_vehicles: true,
              financing_simulator: true,
              transfer_cost_calculator: true,
              vehicle_comparison: true,
              favorites: true,
              seller_contact: true,
              appointments: true,
              user_listing_publication: true,
              saved_search_alerts: true,
            },
          },
        };
      }

      if (path === "/api/v1/catalog/compare/" && method === "POST") {
        return {
          vehicles: [VEH_A, VEH_B],
          remaining_slots: 1,
          share_relative_url:
            "/comparar?slugs=porsche-911-gts-t48,porsche-macan-ev-t48&region=Madrid&km=25000&years=3&priority=performance",
          profile: { region: "Madrid", annual_km: 25000, horizon_years: 3 },
          highlights: {
            priority_profile: "performance",
            priority_label_es: "Prestaciones y potencia",
            recommended_winner_public_id: VEH_A.public_id,
            recommended_winner_title: VEH_A.title,
            recommended_reason_es: "Mayor potencia específica y arquitectura deportiva.",
            best_price_public_id: VEH_B.public_id,
            highest_power_public_id: VEH_A.public_id,
            plain_text_comparison_es: "COMPARATIVA VÉRTICE MOTORS\nPorsche 911 GTS vs Porsche Macan Electric",
            comparison_filename: "comparativa-t48.txt",
          },
        };
      }

      if (path.startsWith("/api/v1/admin/moderation/reports/")) {
        return {
          summary: {
            total_count: 2,
            open_count: 1,
            high_priority_open_count: 1,
            resolved_count: 1,
            quarantined_listings_count: 1,
            auto_quarantine_threshold: 3,
          },
          results: [
            {
              public_id: "rep-t48-01",
              listing_title: "Porsche 911 GTS",
              listing_slug: VEH_A.slug,
              listing_status: "pending_moderation",
              listing_status_label: "Pendiente de moderación",
              reporter_identifier: "cliente@ejemplo.es",
              reason: "suplantacion",
              reason_label: "Suplantación o fotografías ajenas",
              severity_tier: "high",
              severity_label_es: "Prioridad alta",
              open_reports_on_listing: 2,
              details: "Se observan fotografías de otra exposición.",
              status: "open",
              status_label: "Pendiente",
              resolution_notes: "",
              created_at: "2026-11-01T10:00:00Z",
            },
            {
              public_id: "rep-t48-02",
              listing_title: "Porsche Macan Electric",
              listing_slug: VEH_B.slug,
              listing_status: "published",
              listing_status_label: "Publicado",
              reporter_identifier: "visitante@ejemplo.es",
              reason: "datos_incorrectos",
              reason_label: "Ficha técnica incorrecta",
              severity_tier: "standard",
              severity_label_es: "Revisión estándar",
              open_reports_on_listing: 0,
              details: "Potencia ya revisada.",
              status: "dismissed",
              status_label: "Desestimado",
              resolution_notes: "Verificado correcto.",
              created_at: "2026-10-30T10:00:00Z",
            },
          ],
        };
      }

      if (path.startsWith("/api/v1/admin/users/")) {
        return {
          summary: {
            total_accounts: 3,
            admin_count: 1,
            user_count: 2,
            suspended_count: 1,
            mfa_enabled_count: 2,
            mfa_adoption_pct: 67,
            active_sessions_count: 4,
          },
          availablePermissions: [],
          results: [
            {
              ...ADMIN_USER,
              active_sessions_count: 2,
              published_listings_count: 0,
            },
            {
              public_id: "usr-seller-t48",
              email: "vendedor@verticemotors.es",
              full_name: "Marcos Anunciante",
              phone: "",
              city: "Madrid",
              seller_type: "private",
              company_name: "",
              role_slug: "user",
              role_name: "Usuario",
              account_status: "active",
              email_verified: true,
              mfa_enabled: true,
              requires_mfa: false,
              marketing_opt_in: false,
              permissions: [],
              active_sessions_count: 2,
              published_listings_count: 3,
              created_at: "2026-10-12T10:00:00Z",
            },
          ],
        };
      }

      if (path === "/api/v1/cms/pages/sobre-nosotros/") {
        return {
          slug: "sobre-nosotros",
          title: "Sobre VÉRTICE Motors",
          summary: "Especialistas en compraventa transparente de coches y motocicletas.",
          body_markdown: "## Filosofía\n\nTransparencia total.\n\n## Revisión\n\nCálculo en servidor.",
          reading_time_label_es: "Lectura de 1 min",
          content_blocks: [
            { type: "heading", text: "Filosofía" },
            { type: "paragraph", text: "Transparencia total en cada operación." },
            { type: "heading", text: "Revisión" },
            { type: "paragraph", text: "Cálculo 100 % en servidor verificado." },
          ],
          is_published: true,
          updated_at: "2026-11-01T10:00:00Z",
        };
      }

      return { results: [], counts: {} };
    });
  });

  it("hydrates ComparePage directly from ?slugs=... deep-link in a clean session and provides 1-tap Share Link with 0 axe violations", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(
      <React.StrictMode>
        <MemoryRouter
          initialEntries={[
            "/comparar?slugs=porsche-911-gts-t48,porsche-macan-ev-t48&region=Madrid&km=25000&years=3&priority=performance",
          ]}
        >
          <PlatformProvider>
            <AuthProvider>
              <CompareProvider>
                <Routes>
                  <Route path="/comparar" element={<ComparePage />} />
                </Routes>
              </CompareProvider>
            </AuthProvider>
          </PlatformProvider>
        </MemoryRouter>
      </React.StrictMode>
    );

    expect(await screen.findByTestId("vm-compare-winner-banner")).toBeInTheDocument();
    expect(screen.getAllByText(/Porsche Macan/i).length).toBeGreaterThanOrEqual(1);

    const shareBtn = screen.getByTestId("vm-compare-share-link-btn");
    await user.click(shareBtn);
    expect(await screen.findByText(/Enlace copiado/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders server-computed antifraud triage strip and live text filter in /panel-admin?tab=reports with 0 axe violations", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=reports"]}>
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

    const triage = await screen.findByTestId("vm-admin-reports-triage-strip");
    expect(within(triage).getAllByText(/Prioridad alta/i).length).toBeGreaterThanOrEqual(1);

    const filterInput = screen.getByLabelText(/Filtrar avisos e incidencias/i);
    await user.type(filterInput, "fotografías de otra");
    expect(screen.getByText(/Se observan fotografías de otra exposición/i)).toBeInTheDocument();
    expect(screen.queryByText(/Potencia ya revisada/i)).not.toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders server-computed governance telemetry strip and per-user session/listing badges in /panel-admin?tab=users with 0 axe violations", async () => {
    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=users"]}>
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

    const govStrip = await screen.findByTestId("vm-admin-users-governance-strip");
    expect(within(govStrip).getByText(/67 %/)).toBeInTheDocument();
    expect(screen.getByText(/3 publicados/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("provides 1-tap official link copy on PublicContentPage (/pagina/:slug) with 0 axe violations", async () => {
    const user = userEvent.setup();
    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/pagina/sobre-nosotros"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/pagina/:slug" element={<PublicContentPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const copyBtn = await screen.findByTestId("vm-cms-copy-link-btn");
    await user.click(copyBtn);
    expect(await screen.findByText(/Enlace copiado/i)).toBeInTheDocument();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });
});
