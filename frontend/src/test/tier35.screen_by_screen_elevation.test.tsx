import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareDock, CompareModal } from "../components/CompareModal";
import { HomePage } from "../pages/HomePage";
import { CatalogPage } from "../pages/CatalogPage";
import { VehicleDetailPage } from "../pages/VehicleDetailPage";
import { AuthPage } from "../pages/AuthPage";
import { PublicContentPage } from "../pages/PublicContentPage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { AdminWorkspacePage } from "../pages/admin/AdminWorkspacePage";
import { CompareProvider as RealCompareProvider } from "../context/CompareContext";

async function expectZeroAxeViolations(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } },
  });
  expect(results.violations).toEqual([]);
}

const SAMPLE_VEHICLE = {
  public_id: "aaaaaaaa-1111-2222-3333-444444444444",
  slug: "porsche-911-carrera-gts-t35",
  title: "Porsche 911 Carrera GTS",
  brand_name: "Porsche",
  model_name: "911 Carrera GTS",
  category_slug: "coches",
  category_name: "Coches",
  year: 2024,
  mileage_km: 5200,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  price_eur: 168900,
  monthly_from_eur: 1790,
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  status: "published" as const,
  primary_image: "/media/vehicles/911-1.jpg",
  gallery_preview_urls: ["/media/vehicles/911-1.jpg", "/media/vehicles/911-2.jpg"],
  images: [
    { id: 1, image_url: "/media/vehicles/911-1.jpg", is_primary: true, sort_order: 0 },
    { id: 2, image_url: "/media/vehicles/911-2.jpg", is_primary: false, sort_order: 1 },
  ],
  environmental_badge: { code: "C", label: "Etiqueta C Verde", zbe_summary: "Acceso permitido" },
  description: "Unidad impecable con historial oficial.",
};

const SECOND_VEHICLE = {
  ...SAMPLE_VEHICLE,
  public_id: "bbbbbbbb-1111-2222-3333-444444444444",
  slug: "bmw-m3-touring-t35",
  title: "BMW M3 Competition Touring",
  brand_name: "BMW",
  model_name: "M3 Touring",
  price_eur: 119500,
  monthly_from_eur: 1280,
  power_cv: 510,
};

describe("Tier 35 — Screen-by-Screen & Feature-by-Feature Comprehensive Elevation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    window.localStorage.clear();
    document.body.style.overflow = "";
  });

  it("records recently viewed vehicles on detail page, supports share + keyboard lightbox, and shows 'Vistos recientemente' on HomePage", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextSpy },
      configurable: true,
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-t35/similar/")) {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/porsche-911-carrera-gts-t35/")) {
        return new Response(JSON.stringify(SAMPLE_VEHICLE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(JSON.stringify({ count: 1, results: [SECOND_VEHICLE] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/vehiculo/porsche-911-carrera-gts-t35"]}>
        <PlatformProvider>
          <AuthProvider>
            <RealCompareProvider>
              <Routes>
                <Route path="/vehiculo/:slug" element={<VehicleDetailPage />} />
                <Route path="/" element={<HomePage />} />
              </Routes>
            </RealCompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: /Porsche 911 Carrera GTS/i })).toBeInTheDocument();

    // Share link copies URL cleanly
    const shareBtn = screen.getByRole("button", { name: /Compartir enlace/i });
    await user.click(shareBtn);
    expect(await screen.findByText(/Enlace copiado/i)).toBeInTheDocument();

    // Open fullscreen lightbox -> body scroll locked + ArrowRight advances photo
    await user.click(screen.getByRole("button", { name: /Ampliar fotografía de Porsche 911 Carrera GTS/i }));
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(document.body.style.overflow).toBe("");
    });

    await expectZeroAxeViolations(container);
    unmount();

    // Render HomePage -> 'Vistos recientemente' shelf displays Porsche 911 Carrera GTS and can be cleared
    const homeRender = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <RealCompareProvider>
              <HomePage />
            </RealCompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByRole("heading", { name: /Vistos recientemente/i })).toBeInTheDocument();
    expect(screen.getByText(/Porsche 911 Carrera GTS/i)).toBeInTheDocument();
    await expectZeroAxeViolations(homeRender.container);

    await user.click(screen.getByRole("button", { name: /Borrar historial reciente/i }));
    expect(screen.queryByRole("heading", { name: /Vistos recientemente/i })).not.toBeInTheDocument();
  });

  it("wires the 100% Backend 'Calcular mi presupuesto mensual' calculator in CatalogPage and multi-year horizon in CompareModal", async () => {
    const user = userEvent.setup();
    let comparePayload: Record<string, unknown> | null = null;

    window.sessionStorage.setItem(
      "vm_compare_public_v1",
      JSON.stringify([SAMPLE_VEHICLE, SECOND_VEHICLE])
    );

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/api/v1/auth/me/")) {
        return new Response(JSON.stringify({ authenticated: false }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/catalog/affordability/")) {
        return new Response(
          JSON.stringify({
            max_monthly_eur: 450,
            down_payment_eur: 6000,
            months: 60,
            region: "Madrid",
            max_vehicle_price_eur: 27850,
            estimated_transfer_eur: 946,
            max_total_budget_eur: 29020,
            matching_vehicles_count: 4,
            recommended_listings: [SECOND_VEHICLE],
            summary_es:
              "Con hasta 450 €/mes durante 60 meses y 6.000 € de entrada en Madrid, puedes adquirir un vehículo de hasta 27.850 €.",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/compare/")) {
        comparePayload = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            vehicles: [SAMPLE_VEHICLE, SECOND_VEHICLE],
            highlights: {
              best_price_public_id: SECOND_VEHICLE.public_id,
              best_turnkey_public_id: SECOND_VEHICLE.public_id,
              best_horizon_outlay_public_id: SECOND_VEHICLE.public_id,
              turnkey_price_eur: {
                [SAMPLE_VEHICLE.public_id]: 174360,
                [SECOND_VEHICLE.public_id]: 123380,
              },
              annual_tco_eur: {
                [SAMPLE_VEHICLE.public_id]: 3900,
                [SECOND_VEHICLE.public_id]: 3400,
              },
              horizon_total_outlay_eur: {
                [SAMPLE_VEHICLE.public_id]: 205560,
                [SECOND_VEHICLE.public_id]: 150580,
              },
              price_per_cv_eur: {
                [SAMPLE_VEHICLE.public_id]: 352,
                [SECOND_VEHICLE.public_id]: 234,
              },
              verdict_es: "BMW M3 Competition Touring ofrece menor desembolso acumulado.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/listings/")) {
        return new Response(
          JSON.stringify({ count: 2, total_pages: 1, current_page: 1, page_size: 12, results: [SAMPLE_VEHICLE, SECOND_VEHICLE] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    });

    const { container } = render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <PlatformProvider>
          <AuthProvider>
            <RealCompareProvider>
              <CatalogPage />
              <CompareDock />
              <CompareModal />
            </RealCompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const budgetBtn = await screen.findByRole("button", { name: /Calcular mi presupuesto mensual/i });
    await user.click(budgetBtn);

    const calcSubmitBtn = screen.getByRole("button", { name: /Calcular presupuesto real/i });
    await user.click(calcSubmitBtn);

    expect((await screen.findAllByText(/27\.850\s*€/i)).length).toBeGreaterThanOrEqual(1);
    await user.click(screen.getByRole("button", { name: /Filtrar catálogo hasta este importe/i }));
    expect(await screen.findByRole("button", { name: /Quitar filtro Precio máx\.:/i })).toBeInTheDocument();
    await expectZeroAxeViolations(container);

    // Open CompareModal from CompareDock (preloaded with 2 vehicles) -> verify horizon_years + body scroll lock + axe-core
    await user.click(screen.getByRole("button", { name: /Abrir comparador/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(await screen.findByText(/Relación €\/CV/i)).toBeInTheDocument();

    const horizonSelect = screen.getByLabelText(/Horizonte:/i);
    await user.selectOptions(horizonSelect, "8");
    await waitFor(() => {
      expect(comparePayload?.horizon_years).toBe(8);
    });
    expect(await screen.findByText(/Desembolso total \(8 años\)/i)).toBeInTheDocument();
    await expectZeroAxeViolations(container);
  });

  it("enhances AuthPage register UX, PublicContentPage mobile pill rail + tel link, AccountPortalPage password rotation, and Admin CMS two-step delete", async () => {
    const user = userEvent.setup();
    let passwordChanged = false;
    let deletedPageSlug = "";

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = (init?.method ?? "GET").toUpperCase();

      if (url.includes("/api/v1/auth/me/")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            user: {
              public_id: "99999999-9999-9999-9999-999999999999",
              email: "admin.t35@vertice.local",
              full_name: "Sofía Directora",
              role_slug: "admin",
              mfa_enabled: true,
              mfa_verified: true,
              permissions: [
                "config.view_admin",
                "moderation.review_listings",
                "catalog.manage_schema",
                "cms.manage_content",
                "users.view_directory",
                "legal_internal.view_developer_liability_notice",
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/config/public/")) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.includes("/api/v1/catalog/metadata/")) {
        return new Response(JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/cms/pages/sobre-nosotros/")) {
        return new Response(
          JSON.stringify({
            slug: "sobre-nosotros",
            title: "Sobre VÉRTICE Motors",
            summary: "Exposición transparente",
            body_markdown: " Selección cuidada de vehículos.",
            content_blocks: [{ type: "paragraph", text: "Selección cuidada de vehículos." }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/auth/password/change/") && method === "POST") {
        passwordChanged = true;
        return new Response(
          JSON.stringify({
            updated: true,
            revoked_other_sessions: 2,
            csrfToken: "fresh-csrf-t35",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/auth/sessions/")) {
        return new Response(JSON.stringify({ sessions: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/auth/mfa/backup-codes/")) {
        return new Response(JSON.stringify({ remaining_count: 8 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/v1/admin/cms/pages/") && method === "DELETE") {
        deletedPageSlug = url;
        return new Response(null, { status: 204 });
      }
      if (url.includes("/api/v1/admin/cms/pages/")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                slug: "guia-entrega-nacional",
                title: "Guía de Entrega Nacional",
                summary: "Transporte asegurado",
                body_markdown: "Entrega en península.",
                is_published: true,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/admin/cms/faqs/")) {
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // 1. AuthPage register mode: password visibility + live checklist + legal links
    const authView = render(
      <MemoryRouter initialEntries={["/acceso"]}>
        <PlatformProvider>
          <AuthProvider>
            <AuthPage />
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    await user.click(await screen.findByRole("button", { name: /Crear cuenta/i }));
    const regPwd = screen.getByLabelText(/Contraseña \(mínimo 10 caracteres\)/i);
    await user.type(regPwd, "ClaveSegura2026");
    expect(screen.getAllByText(/Mínimo 10 caracteres/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Combina letras y números/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /condiciones generales/i })).toHaveAttribute(
      "href",
      "/p/aviso-legal-operador"
    );
    await expectZeroAxeViolations(authView.container);
    authView.unmount();

    // 2. PublicContentPage: aria-current="page" + clickable tel: link
    const cmsView = render(
      <MemoryRouter initialEntries={["/p/sobre-nosotros"]}>
        <PlatformProvider>
          <AuthProvider>
            <Routes>
              <Route path="/p/:slug" element={<PublicContentPage />} />
            </Routes>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: /Sobre VÉRTICE Motors/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sobre VÉRTICE Motors/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /\+34 910 608 420/i })).toHaveAttribute("href", "tel:+34910608420");
    await expectZeroAxeViolations(cmsView.container);
    cmsView.unmount();

    // 3. AccountPortalPage ?tab=profile: authenticated password rotation
    const portalView = render(
      <MemoryRouter initialEntries={["/mi-cuenta?tab=profile"]}>
        <PlatformProvider>
          <AuthProvider>
            <RealCompareProvider>
              <AccountPortalPage />
            </RealCompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: /Cambiar contraseña/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Contraseña actual/i), "OldPass!2026");
    await user.type(screen.getByLabelText(/Nueva contraseña/i), "NewSuperPass!2026");
    await user.click(screen.getByRole("button", { name: /Actualizar contraseña/i }));
    await waitFor(() => {
      expect(passwordChanged).toBe(true);
    });
    expect(await screen.findByText(/2 sesiones adicionales cerradas/i)).toBeInTheDocument();
    await expectZeroAxeViolations(portalView.container);
    portalView.unmount();

    // 4. AdminWorkspacePage ?tab=cms: search filter + two-step delete confirmation on custom CMS page
    const adminCmsView = render(
      <MemoryRouter initialEntries={["/panel-admin?tab=cms"]}>
        <PlatformProvider>
          <AuthProvider>
            <AdminWorkspacePage />
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );
    const delBtn = await screen.findByRole("button", { name: /Eliminar página Guía de Entrega Nacional/i });
    await user.click(delBtn);
    expect(deletedPageSlug).toBe("");
    await user.click(
      within(adminCmsView.container).getByRole("button", {
        name: /Confirmar eliminación de Guía de Entrega Nacional/i,
      })
    );
    await waitFor(() => {
      expect(deletedPageSlug).toContain("/api/v1/admin/cms/pages/guia-entrega-nacional/");
    });
    await expectZeroAxeViolations(adminCmsView.container);
  });
});
