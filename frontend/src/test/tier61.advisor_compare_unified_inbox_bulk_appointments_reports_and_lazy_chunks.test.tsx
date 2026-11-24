import { Suspense, lazy } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider, useCompare } from "../context/CompareContext";
import { CatalogPage } from "../pages/CatalogPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";

const CompareModal = lazy(() =>
  import("../components/CompareModal").then((m) => ({ default: m.CompareModal }))
);

function CompareModalMount() {
  const { isModalOpen } = useCompare();
  if (!isModalOpen) return null;
  return (
    <Suspense fallback={null}>
      <CompareModal />
    </Suspense>
  );
}

const BASE_PUBLIC_CONFIG = {
  version: 1,
  sections: {
    branding_identity: { brand_name: "VÉRTICE Motors" },
    visual_theme: {},
    layout_navigation: { navbar_links: [], footer_links: [] },
    home_landing: { show_featured_vehicles: true, show_faq: true, hero_slides: [] },
    catalog_schema: { show_sold_in_catalog: true, default_sort: "featured" },
    modules_features: {
      catalog_public: true,
      advanced_search: true,
      favorites: true,
      saved_search_alerts: true,
      notifications_center: true,
      financing_simulator: true,
      transfer_cost_calculator: true,
      appointment_booking: true,
      vehicle_comparison: true,
      user_listing_publication: true,
    },
    forms_workflows: { contact_topics: ["Disponibilidad y visita"] },
    users_permissions: { auto_quarantine_reports_threshold: 3 },
    operational: { read_only_marketplace: false },
    ui_labels: {},
  },
};

const BASE_METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [
    { id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] },
    { id: 2, slug: "bmw", name: "BMW", category_slugs: ["coches"] },
  ],
  models: [{ id: 1, slug: "taycan", name: "Taycan", brand_slug: "porsche", category_slug: "coches", is_active: true }],
  dynamicAttributes: [],
};

describe("Tier 61 — Advisor 1-Click Compare, Unified Account Inbox, Batch Seller Appointments, Batch Admin Reports & Lazy Chunks", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("debounces #flt-monthly typing and opens CompareModal in 1 click from Advisor recommended vehicles", async () => {
    const user = userEvent.setup();
    const rec1 = {
      public_id: "veh-61-1",
      slug: "porsche-taycan-61",
      title: "Porsche Taycan 4S",
      category_slug: "coches",
      brand_slug: "porsche",
      brand_name: "Porsche",
      model_name: "Taycan 4S",
      year: 2024,
      mileage_km: 8500,
      power_cv: 571,
      fuel_type: "electrico",
      transmission: "automatico",
      city: "Madrid",
      province: "Madrid",
      price_eur: 94500,
      status: "published",
      match_score_pct: 96,
      match_reasons_es: ["Etiqueta CERO", "Ajustado a tu cuota"],
    };
    const rec2 = {
      public_id: "veh-61-2",
      slug: "bmw-i4-m50-61",
      title: "BMW i4 M50",
      category_slug: "coches",
      brand_slug: "bmw",
      brand_name: "BMW",
      model_name: "i4 M50",
      year: 2024,
      mileage_km: 11200,
      power_cv: 544,
      fuel_type: "electrico",
      transmission: "automatico",
      city: "Barcelona",
      province: "Barcelona",
      price_eur: 68900,
      status: "published",
      match_score_pct: 91,
      match_reasons_es: ["Etiqueta CERO", "Tracción integral"],
    };

    const listingUrls: string[] = [];
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
      if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
      if (path === "/api/v1/auth/me/") return { authenticated: false, user: null } as never;
      if (path.startsWith("/api/v1/catalog/listings/")) {
        listingUrls.push(path);
        return { count: 2, results: [rec1, rec2], facets: {} } as never;
      }
      if (path === "/api/v1/catalog/advisor/" && opts?.method === "POST") {
        return {
          advisor_summary_es: "Hemos encontrado 2 unidades eléctricas ajustadas a tu perfil.",
          results: [rec1, rec2],
        } as never;
      }
      if (path === "/api/v1/catalog/compare/" && opts?.method === "POST") {
        return {
          vehicles: [
            {
              ...rec1,
              turnkey_quote: { total_turnkey_eur: 94565, monthly_installment_eur: 980 },
              ownership_summary: { total_annual_cost_eur: 1620, total_horizon_outlay_eur: 102665 },
              fit_score_100: 95,
            },
            {
              ...rec2,
              turnkey_quote: { total_turnkey_eur: 68965, monthly_installment_eur: 715 },
              ownership_summary: { total_annual_cost_eur: 1490, total_horizon_outlay_eur: 76415 },
              fit_score_100: 90,
            },
          ],
          highlights: {
            recommended_winner_public_id: "veh-61-1",
            recommended_winner_title: "Porsche Taycan 4S",
            recommended_reason_es: "Mejor autonomía y potencia global.",
          },
        } as never;
      }
      return {} as never;
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/catalogo" element={<CatalogPage />} />
              </Routes>
              <CompareModalMount />
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const monthlyInput = await screen.findByLabelText(/Cuota máx\. \(€\/mes\)/i);
    const baselineCalls = listingUrls.length;
    fireEvent.change(monthlyInput, { target: { value: "5" } });
    fireEvent.change(monthlyInput, { target: { value: "55" } });
    fireEvent.change(monthlyInput, { target: { value: "550" } });

    await waitFor(() => {
      expect(listingUrls.some((u) => u.includes("max_monthly_eur=550"))).toBe(true);
    });
    const monthlyTypedCalls = listingUrls.slice(baselineCalls);
    expect(monthlyTypedCalls.some((u) => u.includes("max_monthly_eur=5&") || u.endsWith("max_monthly_eur=5"))).toBe(false);
    expect(monthlyTypedCalls.some((u) => u.includes("max_monthly_eur=55&") || u.endsWith("max_monthly_eur=55"))).toBe(false);

    await user.click(screen.getByRole("button", { name: /Asistente de recomendación/i }));
    await user.click(await screen.findByRole("button", { name: /Ver recomendaciones/i }));

    const compareAdvBtn = await screen.findByTestId("btn-compare-advisor-results");
    expect(compareAdvBtn).toHaveTextContent(/Comparar recomendadas \(2\)/i);
    await user.click(compareAdvBtn);

    expect(await screen.findByTestId("vm-compare-winner-banner")).toHaveTextContent(/Porsche Taycan 4S/i);
    expect((await axe.run(container)).violations).toHaveLength(0);
  });

  it("loads unified single-round-trip account inbox, batch-confirms seller appointments in 1 click, and lazy-loads Publish Studio", async () => {
    const user = userEvent.setup();
    let bulkConfirmed = false;
    const calledPaths: string[] = [];
    const ribbonEvents: number[] = [];
    const onRibbon = () => ribbonEvents.push(Date.now());
    window.addEventListener("vm:admin-ribbon-refresh", onRibbon);

    try {
      vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string }) => {
        calledPaths.push(path);
        if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
        if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
        if (path === "/api/v1/auth/me/") {
          return {
            authenticated: true,
            user: {
              public_id: "usr-61",
              email: "carlos@vendedor.es",
              full_name: "Carlos Vendedor",
              role_slug: "user",
              role_name: "Usuario",
              email_verified: true,
              permissions: [],
            },
          } as never;
        }
        if (path === "/api/v1/seller/appointments/bulk-confirm/" && opts?.method === "POST") {
          bulkConfirmed = true;
          return { confirmed_count: 2, results: [] } as never;
        }
        if (path === "/api/v1/account/communications-overview/") {
          return {
            unified: true,
            sent_inquiries: { summary: { total_count: 0, answered_count: 0, awaiting_reply_count: 0 }, results: [] },
            my_appointments: { summary: { total_count: 0, pending_count: 0, confirmed_count: 0, cancelled_count: 0 }, results: [] },
            received_inquiries: {
              summary: {
                total_count: 1,
                pending_count: 0,
                answered_count: 1,
                response_rate_pct: 100,
                avg_response_minutes: 12,
                status_label_es: "Bandeja al día · 100 % respondidas",
              },
              results: [],
            },
            received_appointments: {
              summary: {
                total_count: 2,
                pending_count: bulkConfirmed ? 0 : 2,
                confirmed_count: bulkConfirmed ? 2 : 0,
                cancelled_count: 0,
              },
              results: [
                {
                  public_id: "appt-61-1",
                  listing_title: "Porsche Taycan 4S",
                  listing_slug: "porsche-taycan-61",
                  appointment_kind: "visita_presencial",
                  scheduled_for: "2026-11-15T11:00:00Z",
                  requester_name: "Lucía Compradora",
                  requester_email: "lucia@cliente.es",
                  requester_phone: "+34600111222",
                  notes: "Interesada al contado.",
                  seller_response: "",
                  status: bulkConfirmed ? "confirmed" : "pending",
                  created_at: "2026-11-10T10:00:00Z",
                },
                {
                  public_id: "appt-61-2",
                  listing_title: "BMW i4 M50",
                  listing_slug: "bmw-i4-m50-61",
                  appointment_kind: "videollamada",
                  scheduled_for: "2026-11-16T17:30:00Z",
                  requester_name: "Raúl Interesado",
                  requester_email: "raul@cliente.es",
                  requester_phone: "+34600999888",
                  notes: "Videollamada de estado exterior.",
                  seller_response: "",
                  status: bulkConfirmed ? "confirmed" : "pending",
                  created_at: "2026-11-10T12:00:00Z",
                },
              ],
            },
            notifications: {
              unread_count: 1,
              results: [
                {
                  public_id: "ntf-61-1",
                  category: "appointment_status",
                  title: "Nueva cita solicitada",
                  body: "Lucía ha solicitado una visita presencial.",
                  is_read: false,
                  created_at: "2026-11-10T10:00:00Z",
                },
              ],
            },
          } as never;
        }
        return { results: [] } as never;
      });

      const { container } = render(
        <MemoryRouter initialEntries={["/mi-cuenta?tab=inquiries"]}>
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

      const bulkApptBtn = await screen.findByTestId("btn-seller-bulk-confirm-appointments");
      expect(bulkApptBtn).toHaveTextContent(/Confirmar pendientes \(2\)/i);
      // Must NOT have called the 4 legacy endpoints when unified endpoint succeeded
      expect(calledPaths.includes("/api/v1/inquiries/mine/")).toBe(false);
      expect(calledPaths.includes("/api/v1/seller/appointments/")).toBe(false);

      await user.click(bulkApptBtn);
      await waitFor(() => {
        expect(bulkConfirmed).toBe(true);
        expect(ribbonEvents.length).toBeGreaterThan(0);
      });
      expect(screen.queryByTestId("btn-seller-bulk-confirm-appointments")).not.toBeInTheDocument();
      expect((await axe.run(container)).violations).toHaveLength(0);

      // Switch to lazy Solicitar publicación tab
      await user.click(screen.getByRole("tab", { name: /Solicitar publicación/i }));
      expect(await screen.findByText(/Vista previa en vivo/i)).toBeInTheDocument();
      expect((await axe.run(container)).violations).toHaveLength(0);
    } finally {
      window.removeEventListener("vm:admin-ribbon-refresh", onRibbon);
    }
  });

  it("batch-resolves selected open abuse reports in 1 click on AdminReportsTab and lazy-renders AdminValuationsTab", async () => {
    const user = userEvent.setup();
    let bulkReportPayload: Record<string, unknown> | null = null;
    const ribbonEvents: number[] = [];
    const onRibbon = () => ribbonEvents.push(Date.now());
    window.addEventListener("vm:admin-ribbon-refresh", onRibbon);

    try {
      vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, opts?: { method?: string; body?: unknown }) => {
        if (path === "/api/v1/config/public/") return BASE_PUBLIC_CONFIG as never;
        if (path === "/api/v1/catalog/metadata/") return BASE_METADATA as never;
        if (path === "/api/v1/auth/me/") {
          return {
            authenticated: true,
            mfa_satisfied: true,
            user: {
              public_id: "adm-61",
              email: "admin61@verticemotors.es",
              full_name: "Elena Admin",
              role_slug: "admin",
              role_name: "Administrador",
              email_verified: true,
              mfa_enabled: true,
              requires_mfa: true,
              permissions: ["moderation.review_listings", "config.view_admin"],
            },
          } as never;
        }
        if (path === "/api/v1/admin/moderation/reports/bulk-resolve/" && opts?.method === "POST") {
          bulkReportPayload = opts.body as Record<string, unknown>;
          return { resolved_count: 2, affected_listings_count: 0, status: "dismissed" } as never;
        }
        if (path.startsWith("/api/v1/admin/moderation/reports/")) {
          return {
            summary: {
              total_count: 2,
              open_count: bulkReportPayload ? 0 : 2,
              high_priority_open_count: bulkReportPayload ? 0 : 1,
              resolved_count: bulkReportPayload ? 2 : 0,
              quarantined_listings_count: 0,
              auto_quarantine_threshold: 3,
            },
            results: bulkReportPayload
              ? []
              : [
                  {
                    public_id: "rep-61-1",
                    listing_title: "Porsche Taycan 4S",
                    listing_slug: "porsche-taycan-61",
                    listing_status: "published",
                    listing_open_reports_count: 1,
                    reason: "suplantacion",
                    reason_label: "Suplantación",
                    severity_level: "high",
                    severity_label_es: "Prioridad alta",
                    reporter_email: "lector1@correo.es",
                    details: "Aviso duplicado sin fundamento.",
                    status: "open",
                    status_label: "Pendiente de revisión",
                    resolution_notes: "",
                    created_at: "2026-11-10T09:00:00Z",
                    resolved_at: null,
                  },
                  {
                    public_id: "rep-61-2",
                    listing_title: "BMW i4 M50",
                    listing_slug: "bmw-i4-m50-61",
                    listing_status: "published",
                    listing_open_reports_count: 1,
                    reason: "datos_incorrectos",
                    reason_label: "Ficha técnica incorrecta",
                    severity_level: "normal",
                    severity_label_es: "Revisión ordinaria",
                    reporter_email: "lector2@correo.es",
                    details: "Duda sobre equipamiento de serie.",
                    status: "open",
                    status_label: "Pendiente de revisión",
                    resolution_notes: "",
                    created_at: "2026-11-10T09:30:00Z",
                    resolved_at: null,
                  },
                ],
          } as never;
        }
        if (path.startsWith("/api/v1/admin/valuations/")) {
          return {
            summary: { pending_count: 1, reviewed_count: 0, total_count: 1 },
            results: [
              {
                public_id: "val-61-1",
                reference_code: "VM-TAS-61001",
                category_slug: "coches",
                brand_name: "Porsche",
                model_name: "Taycan 4S",
                year: 2024,
                mileage_km: 9500,
                power_cv: 571,
                fuel_type: "electrico",
                transmission: "automatico",
                estimated_min_eur: 89000,
                estimated_ideal_eur: 94000,
                estimated_max_eur: 99000,
                requester_name: "Carlos Vendedor",
                requester_email: "carlos@vendedor.es",
                requester_phone: "+34600111222",
                notes: "",
                status: "pending",
                status_label_es: "Pendiente",
                admin_appraised_eur: null,
                admin_notes: "",
                created_at: "2026-11-10T10:00:00Z",
                reviewed_at: null,
              },
            ],
          } as never;
        }
        return { results: [] } as never;
      });

      const { container } = render(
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

      const selectOpenBtn = await screen.findByTestId("btn-select-open-reports");
      await user.click(selectOpenBtn);

      const bulkDismissBtn = await screen.findByTestId("btn-bulk-dismiss-reports");
      expect(bulkDismissBtn).toHaveTextContent(/Desestimar seleccionados \(2\)/i);
      await user.click(bulkDismissBtn);

      await waitFor(() => {
        expect(bulkReportPayload).toEqual(
          expect.objectContaining({
            public_ids: ["rep-61-1", "rep-61-2"],
            status: "dismissed",
          })
        );
        expect(ribbonEvents.length).toBeGreaterThan(0);
      });
      expect((await axe.run(container)).violations).toHaveLength(0);

      // Navigate to lazy-split Tasaciones tab
      const valuationsNavBtns = screen.getAllByRole("button", { name: /Tasaciones/i });
      await user.click(valuationsNavBtns[0]);
      expect(await screen.findByText(/VM-TAS-61001/i)).toBeInTheDocument();
      expect((await axe.run(container)).violations).toHaveLength(0);
    } finally {
      window.removeEventListener("vm:admin-ribbon-refresh", onRibbon);
    }
  });
});
