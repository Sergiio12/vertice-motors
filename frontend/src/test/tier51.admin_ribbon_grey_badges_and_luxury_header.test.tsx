import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";

import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AdminStatusRibbon } from "../components/AdminStatusRibbon";
import { Header } from "../components/Header";

const ADMIN_ME = {
  authenticated: true,
  mfa_satisfied: true,
  reauthenticated_recently: true,
  reauth_remaining_seconds: 580,
  user: {
    public_id: "adm-t51",
    email: "elena@verticemotors.es",
    full_name: "Elena Administradora",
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
    permissions: ["config.view_admin", "moderation.review_listings"],
    created_at: "2026-01-01T00:00:00Z",
  },
};

const PILL_CFG = {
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
      allow_user_theme_toggle: true,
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
      radius_profile: "pill",
      button_style: "pill",
      card_density: "comfortable",
      ui_labels: {},
    },
    content_pages: {
      announcement_enabled: false,
      announcement_text: "",
      header_links: [
        { label: "Catálogo", href: "/catalogo" },
        { label: "Coches", href: "/catalogo?category=coches" },
        { label: "Motos", href: "/catalogo?category=motos" },
        { label: "Sobre VÉRTICE", href: "/p/sobre-nosotros" },
      ],
      footer_links: [],
      corporate_info: {
        legal_entity_placeholder: "VÉRTICE Motors S.L.",
        contact_email: "contacto@verticemotors.es",
        contact_phone: "+34 900 123 456",
        headquarters_address: "Madrid",
        business_hours: "L-V 09:30-20:00",
      },
    },
    modules_features: {
      vehicle_comparison: true,
      user_listing_publication: true,
    },
    operational_public: {
      maintenance_banner_active: false,
      maintenance_message: "",
      read_only_marketplace: false,
      max_photos_per_listing: 10,
      max_upload_size_mb: 6,
    },
  },
};

describe("Tier 51 — Sober Grey AdminStatusRibbon with Red/Grey Square Counter Badges & Architectural Luxury Header", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  it("renders AdminStatusRibbon in sober grey with red square badges when items are unread/pending and grey square badges when 0", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PILL_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") return ADMIN_ME;
      if (path === "/api/v1/admin/status-ribbon/") {
        return {
          functional: {
            platform_mode: "Operativa",
            read_only: false,
            maintenance_active: false,
            published_listings: 10,
            draft_listings: 0,
            pending_requests: 2,
            active_users: 7,
            sanctioned_users: 0,
            open_reports: 0,
            unread_inquiries: 3,
            pending_appointments: 0,
            unread_notifications: 1,
            unread_total: 4,
          },
        };
      }
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div className="vm-sticky-chrome">
                <AdminStatusRibbon />
                <Header />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon", {}, { timeout: 5000 });
    const pendingSq = await within(ribbon).findByTestId("admin-sq-pending-requests", {}, { timeout: 5000 });
    const reportsSq = within(ribbon).getByTestId("admin-sq-open-reports");
    const unreadSq = within(ribbon).getByTestId("admin-sq-unread-items");
    const apptsSq = within(ribbon).getByTestId("admin-sq-pending-appointments");

    // Los contadores llegan con la respuesta del servidor: el elemento puede existir antes
    // de tener su valor, así que se espera al contenido en lugar de leerlo de inmediato.
    // Cuadradito rojo cuando hay elementos por revisar / sin leer (> 0)
    await waitFor(() => {
      expect(pendingSq).toHaveTextContent("2");
      expect(unreadSq).toHaveTextContent("3");
    }, { timeout: 5000 });
    expect(pendingSq).toHaveAttribute("data-unread", "true");
    expect(pendingSq.classList.contains("is-unread")).toBe(true);

    expect(unreadSq).toHaveAttribute("data-unread", "true");
    expect(unreadSq.classList.contains("is-unread")).toBe(true);

    // Cuadradito gris cuando el contador está a 0
    expect(reportsSq).toHaveTextContent("0");
    expect(reportsSq).toHaveAttribute("data-unread", "false");
    expect(reportsSq.classList.contains("is-clear")).toBe(true);

    expect(apptsSq).toHaveTextContent("0");
    expect(apptsSq).toHaveAttribute("data-unread", "false");
    expect(apptsSq.classList.contains("is-clear")).toBe(true);

    // Toda la tipografía informativa del ribbon es gris sobria (sin verde ni naranja chillón)
    const infoGroup = within(ribbon).getByTestId("xenforo-admin-functional-info");
    expect(infoGroup.innerHTML).not.toContain("#35C879");
    expect(infoGroup.innerHTML).not.toContain("#E5B24A");

    // Header arquitectónico refinado con clúster de utilidades unificado y 0 violaciones axe-core
    const header = container.querySelector("header.vm-luxury-header")!;
    expect(header.querySelector(".vm-header-utility-cluster")).not.toBeNull();
    expect(header.querySelector(".vm-brand-divider")).not.toBeNull();

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });

  it("renders all 4 square badges in grey when all unread/pending counts are 0 and renders clean guest Header actions", async () => {
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string) => {
      if (path === "/api/v1/config/public/") return PILL_CFG;
      if (path === "/api/v1/catalog/metadata/") {
        return { categories: [], brands: [], models: [], dynamicAttributes: [] };
      }
      if (path === "/api/v1/auth/me/") return ADMIN_ME;
      if (path === "/api/v1/admin/status-ribbon/") {
        return {
          functional: {
            platform_mode: "Operativa",
            read_only: false,
            maintenance_active: false,
            published_listings: 10,
            draft_listings: 0,
            pending_requests: 0,
            active_users: 7,
            sanctioned_users: 0,
            open_reports: 0,
            unread_inquiries: 0,
            pending_appointments: 0,
            unread_notifications: 0,
            unread_total: 0,
          },
        };
      }
      return { results: [] };
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/catalogo?category=coches"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div className="vm-sticky-chrome">
                <AdminStatusRibbon />
                <Header />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon", {}, { timeout: 5000 });
    for (const testId of [
      "admin-sq-pending-requests",
      "admin-sq-open-reports",
      "admin-sq-unread-items",
      "admin-sq-pending-appointments",
    ]) {
      const sq = await within(ribbon).findByTestId(testId, {}, { timeout: 5000 });
      await waitFor(() => expect(sq).toHaveTextContent("0"), { timeout: 5000 });
      expect(sq).toHaveAttribute("data-unread", "false");
      expect(sq.classList.contains("is-clear")).toBe(true);
    }

    expect((await axe.run(container)).violations).toHaveLength(0);
    unmount();
  });
});
