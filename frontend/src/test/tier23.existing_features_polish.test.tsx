import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { resetCryptoChannelForTests } from "../api/client";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";

function renderWithProviders(initialRoute = "/") {
  return render(
    <MemoryRouter initialEntries={[initialRoute]}>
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

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

describe("Tier 23 — Mejora integral de funcionalidades existentes (Catálogo, Ficha, Cuenta y Acceso)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetCryptoChannelForTests();
    vi.restoreAllMocks();
  });

  it("filtra marcas por categoría en Catálogo, muestra chips de filtros activos y distintivo DGT + cuota en tarjetas sin violaciones WCAG", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t23" }), { status: 200 });
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [
                { id: 1, slug: "coches", name: "Coches", singular_name: "Coche", description: "", is_active: true, display_order: 1 },
                { id: 2, slug: "motos", name: "Motos", singular_name: "Moto", description: "", is_active: true, display_order: 2 },
              ],
              brands: [
                { id: 1, slug: "porsche", name: "Porsche", country_origin: "Alemania", category_slugs: ["coches"], is_active: true },
                { id: 2, slug: "ducati", name: "Ducati", country_origin: "Italia", category_slugs: ["motos"], is_active: true },
              ],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({
              count: 1,
              total_pages: 1,
              current_page: 1,
              page_size: 12,
              next: null,
              previous: null,
              results: [
                {
                  public_id: "11111111-2222-3333-4444-555555555555",
                  slug: "ducati-panigale-v4-s",
                  title: "Ducati Panigale V4 S Carbon",
                  category_slug: "motos",
                  category_name: "Motos",
                  brand_name: "Ducati",
                  brand_slug: "ducati",
                  model_name: "Panigale V4 S",
                  year: 2025,
                  price_eur: 31900,
                  monthly_from_eur: 395,
                  mileage_km: 2100,
                  power_cv: 216,
                  fuel_type: "gasolina",
                  transmission: "manual",
                  province: "Madrid",
                  city: "Las Rozas",
                  commercial_tags: ["Único propietario"],
                  dynamic_attributes: {},
                  environmental_badge: {
                    code: "C",
                    label: "Etiqueta C Verde",
                    zbe_summary: "Acceso permitido en ZBE.",
                  },
                  primary_image: "/media/vehicles/ducati-panigale.jpg",
                  is_featured: true,
                  status: "published",
                  is_favorited: false,
                  published_at: "2026-10-29T10:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/catalogo?category=motos&max_price=35000");

    expect(await screen.findByRole("heading", { level: 2, name: /Ducati Panigale V4 S Carbon/i })).toBeInTheDocument();

    // En categoría Motos solo se ofrecen marcas de motos (Ducati sí, Porsche no)
    const brandSelect = screen.getByLabelText("Marca") as HTMLSelectElement;
    const optionValues = Array.from(brandSelect.options).map((o) => o.value);
    expect(optionValues).toContain("ducati");
    expect(optionValues).not.toContain("porsche");

    // Chips interactivos de filtros activos visibles incluso al ocultar el panel de filtros
    fireEvent.click(screen.getByRole("button", { name: /Ocultar filtros/i }));
    const activeChipsRegion = screen.getByRole("region", { name: /Filtros activos/i });
    expect(within(activeChipsRegion).getByRole("button", { name: /Quitar filtro Categoría: Motos/i })).toBeInTheDocument();
    expect(within(activeChipsRegion).getByRole("button", { name: /Quitar filtro Precio máx\./i })).toBeInTheDocument();

    // Distintivo DGT y cuota mensual desde servidor visibles en la tarjeta
    expect(screen.getByText(/DGT C/i)).toBeInTheDocument();
    expect(screen.getByText(/Desde 395/i)).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });

  it("formatea equipamiento y etiquetas en la ficha, permite solicitar cita con huecos del servidor y exige confirmación antes de eliminar como admin", async () => {
    let deleteCalled = false;
    let appointmentPayload: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-adm-23",
              user: {
                public_id: "adm-23",
                email: "admin@verticemotors.es",
                full_name: "Carlos Mendoza",
                phone: "+34 600 111 222",
                city: "Madrid",
                seller_type: "professional",
                company_name: "VÉRTICE",
                role_slug: "admin",
                role_name: "Administrador",
                account_status: "active",
                email_verified: true,
                mfa_enabled: true,
                requires_mfa: true,
                marketing_opt_in: false,
                permissions: ["moderation.review_listings", "config.view_admin"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/admin/status-ribbon/")) {
          return new Response(
            JSON.stringify({
              functional: {
                platform_mode: "Operativa",
                read_only: false,
                maintenance_active: false,
                published_listings: 10,
                draft_listings: 1,
                pending_requests: 0,
                active_users: 5,
                sanctioned_users: 0,
                open_reports: 0,
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/available-slots/")) {
          return new Response(
            JSON.stringify({
              slots: [{ datetime_local: "2026-11-03T11:00", label_es: "Martes 03/11 · 11:00" }],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/appointments/") && method === "POST") {
          appointmentPayload = JSON.parse(String(init?.body ?? "{}"));
          return new Response(JSON.stringify({ public_id: "appt-23", status: "pending" }), { status: 201 });
        }
        if (url.includes("/similar/")) {
          return new Response(JSON.stringify({ results: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/seller/listings/veh-911-id/") && method === "DELETE") {
          deleteCalled = true;
          return new Response(null, { status: 204 });
        }
        if (url.includes("/api/v1/catalog/listings/porsche-911-gts/")) {
          return new Response(
            JSON.stringify({
              public_id: "veh-911-id",
              slug: "porsche-911-gts",
              title: "Porsche 911 Carrera GTS Coupé",
              category_slug: "coches",
              category_name: "Coches",
              brand_name: "Porsche",
              brand_slug: "porsche",
              model_name: "911 Carrera GTS",
              year: 2024,
              price_eur: 168900,
              mileage_km: 9400,
              power_cv: 480,
              fuel_type: "gasolina",
              transmission: "automatico",
              color: "Gris Ágata",
              province: "Madrid",
              city: "Madrid",
              commercial_tags: ["Único propietario"],
              dynamic_attributes: {
                carroceria: "Coupé",
                equipamiento: ["Paquete Sport Chrono", "Frenos cerámicos PCCB"],
              },
              primary_image: "/media/vehicles/porsche-911-gt.jpg",
              images: [
                { id: 1, image_url: "/media/vehicles/porsche-911-gt.jpg", alt_text: "Frontal", width: 1200, height: 800, display_order: 1 },
                { id: 2, image_url: "/media/vehicles/taycan-performance.jpg", alt_text: "Lateral", width: 1200, height: 800, display_order: 2 },
              ],
              price_history: [{ previous_price_eur: 172900, new_price_eur: 168900, created_at: "2026-10-25T10:00:00Z" }],
              is_featured: true,
              status: "published",
              is_favorited: false,
              description: "Unidad nacional con libro oficial completo.",
              published_at: "2026-10-20T10:00:00Z",
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
        });
      })
    );

    const { container } = renderWithProviders("/vehiculo/porsche-911-gts");

    expect(await screen.findByRole("heading", { level: 1, name: /Porsche 911 Carrera GTS Coupé/i })).toBeInTheDocument();

    // Etiqueta legible con acento y equipamiento separado limpiamente
    expect(screen.getByText("Carrocería")).toBeInTheDocument();
    expect(screen.getByText("Paquete Sport Chrono")).toBeInTheDocument();
    expect(screen.getByText("Frenos cerámicos PCCB")).toBeInTheDocument();

    // Confirmación en dos pasos antes de eliminar como administrador
    fireEvent.click(screen.getByRole("button", { name: /^Eliminar$/i }));
    expect(deleteCalled).toBe(false);
    expect(screen.getByRole("button", { name: /Confirmar eliminación/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));
    expect(deleteCalled).toBe(false);

    // Reserva de cita con selección en 1 clic de tramo libre del servidor
    fireEvent.click(screen.getByRole("button", { name: /Solicitar cita/i }));
    const slotBtn = await screen.findByRole("button", { name: /Martes 03\/11 · 11:00/i });
    fireEvent.click(slotBtn);
    fireEvent.click(screen.getByRole("button", { name: /Confirmar solicitud de cita/i }));

    await waitFor(() => {
      expect(appointmentPayload).not.toBeNull();
    });

    await expectZeroAxeViolations(container);
  });

  it("muestra sesiones reales desde res.sessions permitiendo revocarlas, y gestiona bandeja de consultas y citas en Mi cuenta", async () => {
    let revokedToken = "";
    let cancelledAppt = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: false,
              csrfToken: "csrf-u-23",
              user: {
                public_id: "usr-23",
                email: "marta@verticemotors.es",
                full_name: "Marta Domínguez",
                phone: "+34 600 123 456",
                city: "Cáceres",
                seller_type: "private",
                company_name: "",
                role_slug: "user",
                role_name: "Usuario",
                account_status: "active",
                email_verified: true,
                mfa_enabled: false,
                requires_mfa: false,
                marketing_opt_in: false,
                permissions: ["marketplace.favorite"],
                created_at: "2026-10-01T10:00:00Z",
              },
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/auth/sessions/tok-ipad-02/revoke/") && method === "POST") {
          revokedToken = "tok-ipad-02";
          return new Response(JSON.stringify({ revoked: true, loggedOutCurrent: false }), { status: 200 });
        }
        if (url.includes("/api/v1/auth/sessions/")) {
          return new Response(
            JSON.stringify({
              sessions: [
                {
                  session_token: "tok-cur-01",
                  user_agent: "Mozilla/5.0 Chrome",
                  device_summary_es: "Chrome en Windows",
                  created_at: "2026-10-30T10:00:00Z",
                  last_seen_at: "2026-10-30T12:00:00Z",
                  is_current: true,
                },
                {
                  session_token: "tok-ipad-02",
                  user_agent: "Mozilla/5.0 Safari iPad",
                  device_summary_es: "Safari en iPad",
                  created_at: "2026-10-29T09:00:00Z",
                  last_seen_at: "2026-10-29T18:00:00Z",
                  is_current: false,
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/inquiries/mine/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  id: 701,
                  listing_title: "Porsche Taycan 4S",
                  listing_slug: "porsche-taycan-4s",
                  sender_name: "Marta Domínguez",
                  sender_email: "marta@verticemotors.es",
                  sender_phone: "+34 600 123 456",
                  topic: "Estado batería",
                  message: "¿Tiene certificado SOH reciente?",
                  reply_message: "Sí, 96 % certificado en servicio oficial.",
                  replied_at: "2026-10-29T16:00:00Z",
                  status: "answered",
                  status_label: "Respondida por el vendedor",
                  created_at: "2026-10-29T12:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.includes("/api/v1/appointments/mine/appt-77/cancel/") && method === "POST") {
          cancelledAppt = true;
          return new Response(JSON.stringify({ public_id: "appt-77", status: "cancelled" }), { status: 200 });
        }
        if (url.includes("/api/v1/appointments/mine/")) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  public_id: "appt-77",
                  listing_title: "Porsche Taycan 4S",
                  listing_slug: "porsche-taycan-4s",
                  appointment_kind: "visita_presencial",
                  scheduled_for: "2026-11-04T17:30:00Z",
                  requester_name: "Marta Domínguez",
                  requester_email: "marta@verticemotors.es",
                  requester_phone: "+34 600 123 456",
                  notes: "",
                  seller_response: "Confirmada en exposición.",
                  status: cancelledAppt ? "cancelled" : "confirmed",
                  created_at: "2026-10-29T12:00:00Z",
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      })
    );

    const { container } = renderWithProviders("/mi-cuenta?tab=inquiries");

    // Bandeja de consultas y citas accesible desde ?tab=inquiries
    expect(await screen.findByText(/96 % certificado en servicio oficial/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cancelar cita/i }));
    await waitFor(() => {
      expect(cancelledAppt).toBe(true);
    });

    // En Perfil y seguridad se listan las sesiones de res.sessions y se puede revocar otra sesión activa
    fireEvent.click(screen.getByRole("tab", { name: /Perfil y seguridad/i }));
    expect(await screen.findByText(/Safari en iPad/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cerrar sesión en Safari en iPad/i }));
    await waitFor(() => {
      expect(revokedToken).toBe("tok-ipad-02");
    });

    await expectZeroAxeViolations(container);
  });
});
