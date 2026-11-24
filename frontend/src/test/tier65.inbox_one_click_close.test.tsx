import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import * as apiClient from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AdminAnalyticsTab } from "../pages/admin/AdminAnalyticsTab";

const PUBLIC_CONFIG = {
  version: 1,
  sections: { visual_identity: { brand_name: "VÉRTICE Motors", brand_tagline: "Alta gama verificada" } },
};

const METADATA = {
  categories: [{ id: 1, slug: "coches", name: "Coches" }],
  brands: [{ id: 1, slug: "porsche", name: "Porsche", category_slugs: ["coches"] }],
  models: [],
  dynamicAttributes: [],
};

const OVERVIEW = {
  inventory: {
    total: 4,
    published: 4,
    pendingModeration: 0,
    sold: 0,
    avgPublishedPriceEur: 92000,
    publishedPortfolioValueEur: 368000,
    byCategory: [],
  },
  inquiries: { total: 4, new: 3, answered: 1, responseRatePct: 25, activeSavedSearchAlerts: 1 },
  appointments: { total: 3, pending: 2, confirmed: 1 },
  community: { activeBuyers: 1, activeSellers: 1, openAbuseReports: 0, resolvedAbuseReports: 0 },
  recentActivity: [],
};

const inquiryRow = (id: number, status: string) => ({
  id,
  listing_title: "Porsche Macan GTS",
  listing_slug: "porsche-macan-gts-t65",
  sender_name: `Interesado ${id}`,
  topic: "Disponibilidad",
  status,
  status_label: status === "new" ? "Pendiente de respuesta" : "Respondida",
  created_at: "2026-11-04T10:00:00Z",
});

const appointmentRow = (n: number, status: string) => ({
  public_id: `ap000000-0000-4000-8000-00000000000${n}`,
  listing_title: "BMW X5 xDrive40d",
  listing_slug: "bmw-x5-xdrive40d-t65",
  requester_name: `Visitante ${n}`,
  appointment_kind_label: "Visita presencial",
  scheduled_for: "2026-11-06T10:00:00Z",
  status,
  status_label: status === "pending" ? "Pendiente de confirmar" : "Confirmada",
  created_at: "2026-11-04T10:00:00Z",
});

function buildInbox(answeredAll = false, confirmedAll = false) {
  return {
    inquiries: [
      inquiryRow(1, answeredAll ? "answered" : "new"),
      inquiryRow(2, answeredAll ? "answered" : "new"),
      inquiryRow(3, answeredAll ? "answered" : "new"),
      inquiryRow(4, "answered"),
    ],
    appointments: [appointmentRow(1, confirmedAll ? "confirmed" : "pending"), appointmentRow(2, confirmedAll ? "confirmed" : "pending")],
  };
}

function renderAdmin(inbox = "inquiries") {
  return render(
    <MemoryRouter initialEntries={[`/panel-admin?tab=analytics&inbox=${inbox}`]}>
      <PlatformProvider>
        <AuthProvider>
          <CompareProvider>
            <AdminAnalyticsTab />
          </CompareProvider>
        </AuthProvider>
      </PlatformProvider>
    </MemoryRouter>
  );
}

function mockApi(handlers: {
  calledPaths: string[];
  bulkBodies: unknown[];
  inboxState: { answeredAll: boolean; confirmedAll: boolean };
}) {
  vi.spyOn(apiClient, "apiRequest").mockImplementation(async (path: string, options?: unknown) => {
    handlers.calledPaths.push(path);
    if (path === "/api/v1/config/public/?include_catalog_metadata=1") {
      return { ...PUBLIC_CONFIG, catalog_metadata: METADATA } as never;
    }
    if (path === "/api/v1/auth/me/") {
      return {
        authenticated: true,
        user: {
          public_id: "adm-t65",
          email: "admin@verticemotors.es",
          full_name: "Ana Administradora",
          role_slug: "admin",
          role_name: "Administrador",
          account_status: "active",
          email_verified: true,
          mfa_enabled: true,
          requires_mfa: true,
          permissions: ["moderation.review_listings", "config.view_admin"],
        },
      } as never;
    }
    if (path.startsWith("/api/v1/admin/analytics/overview/")) {
      return {
        ...OVERVIEW,
        communications: buildInbox(handlers.inboxState.answeredAll, handlers.inboxState.confirmedAll),
      } as never;
    }
    if (path === "/api/v1/admin/operations/inquiries/bulk-answer/") {
      handlers.bulkBodies.push((options as { body?: unknown } | undefined)?.body ?? {});
      handlers.inboxState.answeredAll = true;
      return { answered_count: 3, pending_remaining: 0 } as never;
    }
    if (path === "/api/v1/admin/operations/appointments/bulk-confirm/") {
      handlers.bulkBodies.push((options as { body?: unknown } | undefined)?.body ?? {});
      handlers.inboxState.confirmedAll = true;
      return { confirmed_count: 2, pending_remaining: 0 } as never;
    }
    return { results: [] } as never;
  });
}

describe("Tier 65 — Cierre de la bandeja comercial en 1 clic", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    apiClient.clearApiMemoryCache();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("answers every pending inquiry with a single bulk request and refreshes the inbox", async () => {
    const state = { calledPaths: [] as string[], bulkBodies: [] as unknown[], inboxState: { answeredAll: false, confirmedAll: false } };
    mockApi(state);
    renderAdmin("inquiries");

    const button = await screen.findByTestId("btn-bulk-answer-inquiries");
    expect(button).toHaveTextContent("Atender toda la bandeja (3)");

    await userEvent.click(button);

    await waitFor(() => {
      expect(state.bulkBodies).toEqual([{}]);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("btn-bulk-answer-inquiries")).not.toBeInTheDocument();
    });
    expect(state.calledPaths.filter((p) => p === "/api/v1/admin/operations/inquiries/bulk-answer/")).toHaveLength(1);
    // Nunca se hace un PATCH por consulta.
    expect(state.calledPaths.some((p) => /\/admin\/operations\/inquiries\/\d+\//.test(p))).toBe(false);
  });

  it("confirms every pending appointment in one click and notifies the requester server-side", async () => {
    const state = { calledPaths: [] as string[], bulkBodies: [] as unknown[], inboxState: { answeredAll: false, confirmedAll: false } };
    mockApi(state);
    renderAdmin("appointments");

    const button = await screen.findByTestId("btn-bulk-confirm-appointments");
    expect(button).toHaveTextContent("Confirmar toda la agenda (2)");

    await userEvent.click(button);

    await waitFor(() => {
      expect(state.bulkBodies).toEqual([{}]);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("btn-bulk-confirm-appointments")).not.toBeInTheDocument();
    });
    expect(state.calledPaths.filter((p) => p === "/api/v1/admin/operations/appointments/bulk-confirm/")).toHaveLength(1);
    expect(state.calledPaths.some((p) => /\/admin\/operations\/appointments\/[0-9a-f-]{8,}\//.test(p))).toBe(false);
  });

  it("hides both bulk actions when the inbox has nothing pending", async () => {
    const state = {
      calledPaths: [] as string[],
      bulkBodies: [] as unknown[],
      inboxState: { answeredAll: true, confirmedAll: true },
    };
    mockApi(state);
    renderAdmin("inquiries");

    expect(await screen.findByText(/Bandeja comercial de consultas y citas/i)).toBeInTheDocument();
    expect(screen.queryByTestId("btn-bulk-answer-inquiries")).not.toBeInTheDocument();
    expect(screen.queryByTestId("btn-bulk-confirm-appointments")).not.toBeInTheDocument();
    expect(state.bulkBodies).toHaveLength(0);
  });
});
