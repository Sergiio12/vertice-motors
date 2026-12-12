import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { AppShell } from "../App";
import { clearApiMemoryCache } from "../api/client";

function renderApp(initialRoute = "/") {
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

const CAR_A = {
  public_id: "11111111-1111-1111-1111-111111111111",
  slug: "porsche-911-carrera-gts-2024",
  title: "Porsche 911 Carrera GTS Coupé PDK",
  category_slug: "coches",
  category_name: "Coches",
  brand_name: "Porsche",
  brand_slug: "porsche",
  model_name: "911 Carrera GTS",
  version_label: "3.0 Biturbo PDK",
  condition_label: "Reestreno",
  year: 2024,
  price_eur: 168900,
  monthly_from_eur: 1805,
  mileage_km: 9400,
  power_cv: 480,
  fuel_type: "gasolina",
  transmission: "automatico",
  province: "Madrid",
  city: "Madrid",
  location_label_es: "Madrid",
  commercial_tags: ["Único propietario"],
  equipment_preview: ["Frenos carbocerámicos"],
  dynamic_attributes: { carroceria: "Coupé", etiqueta_dgt: "C" },
  primary_image: "/media/vehicles/porsche-911-gt.jpg",
  gallery_preview_urls: ["/media/vehicles/porsche-911-gt.jpg"],
  image_count: 1,
  is_featured: true,
  status: "published",
  is_favorited: false,
  published_at: "2026-10-30T08:00:00Z",
};

const CAR_B = {
  ...CAR_A,
  public_id: "22222222-2222-2222-2222-222222222222",
  slug: "porsche-taycan-4s-2025",
  title: "Porsche Taycan 4S Performance Plus",
  model_name: "Taycan 4S",
  year: 2025,
  price_eur: 112900,
  mileage_km: 4100,
  power_cv: 544,
  fuel_type: "electrico",
  dynamic_attributes: { carroceria: "Berlina", etiqueta_dgt: "0 Emisiones" },
};

describe("Tier 22 — Refactorización: 2 Roles (Admin/User), Cinta XenForo, Navbar sin Favoritos, Comparador Modal y Personalización 100 %", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearApiMemoryCache();
  });

  it("elimina Favoritos del navbar, muestra la cinta negra tipo XenForo SOLO al administrador sin ningún botón ni enlace, y respeta textos vacíos eliminados", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(
            JSON.stringify({
              authenticated: true,
              mfaSatisfied: true,
              csrfToken: "csrf-t22",
              user: {
                public_id: "adm-1",
                email: "admin@verticemotors.local",
                full_name: "Elena Administradora",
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
                permissions: ["config.view_admin", "moderation.review_listings", "users.manage_accounts"],
                created_at: "2026-10-30T08:00:00Z",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/admin/status-ribbon/")) {
          return new Response(
            JSON.stringify({
              functional: {
                platform_mode: "Operativa",
                read_only: false,
                maintenance_active: false,
                published_listings: 12,
                draft_listings: 2,
                pending_requests: 3,
                active_users: 19,
                sanctioned_users: 1,
                open_reports: 0,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/config/public/")) {
          return new Response(
            JSON.stringify({
              version: 4,
              isPreview: false,
              sections: {
                visual_identity: {
                  brand_name: "VÉRTICE Motors",
                  brand_monogram: "VM",
                  brand_tagline: "",
                  logo_primary_url: "",
                  logo_alt_url: "",
                  favicon_url: "/favicon.svg",
                  theme_mode: "dark",
                  allow_user_theme_toggle: false,
                  bg_primary: "#050706",
                  bg_surface: "#090D0A",
                  bg_elevated: "#19231D",
                  brand_forest: "#103D2B",
                  brand_accent: "#35C879",
                  text_on_accent: "#050706",
                  text_primary: "#EDF3EF",
                  text_secondary: "#A3ADA6",
                  border_subtle: "#19231D",
                  status_success: "#35C879",
                  status_warning: "#E5B24A",
                  status_danger: "#E86A6A",
                  font_display: "Sora",
                  font_body: "Manrope",
                  font_mono: "IBM Plex Mono",
                  radius_profile: "pill",
                  button_style: "pill",
                  shadow_style: "soft",
                  container_width: "standard",
                  card_density: "balanced",
                  ui_labels: {
                    cta_explore: "Explorar catálogo",
                    cta_compare: "Comparador",
                  },
                },
                homepage: {
                  hero_title: "Showroom seleccionado",
                  hero_subtitle: "",
                  hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
                  hero_primary_cta_label: "Ver catálogo",
                  hero_primary_cta_href: "/catalogo",
                  hero_secondary_cta_label: "",
                  hero_secondary_cta_href: "/mi-cuenta",
                  show_quick_search: true,
                  featured_section_title: "",
                  featured_section_subtitle: "",
                  promo_banner_enabled: false,
                  promo_banner_title: "",
                  promo_banner_body: "",
                  promo_banner_cta_label: "",
                  promo_banner_cta_href: "/catalogo",
                  sections_order: ["hero", "featured_vehicles"],
                  sections_visibility: { hero: true, featured_vehicles: true, promo_banner: false },
                },
                content_pages: {
                  announcement_enabled: false,
                  announcement_text: "",
                  header_links: [
                    { label: "Catálogo", href: "/catalogo" },
                    { label: "Coches", href: "/catalogo?category=coches" },
                    { label: "Motos", href: "/catalogo?category=motos" },
                  ],
                  footer_links: [{ label: "Privacidad", href: "/p/privacidad" }],
                  corporate_info: {
                    legal_entity_placeholder: "",
                    contact_email: "info@verticemotors.es",
                    contact_phone: "+34 910 000 000",
                    headquarters_address: "Madrid",
                    business_hours: "L–V 09:30–20:00",
                  },
                },
                catalog_schema: {
                  allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
                  allowed_transmissions: [{ value: "automatico", label: "Automático" }],
                  commercial_tags: [],
                  sort_options: [{ value: "-published_at", label: "Más recientes" }],
                  default_sort: "-published_at",
                  default_page_size: 12,
                  show_sold_in_catalog: true,
                },
                forms_workflows: {
                  registration_require_phone: false,
                  allow_seller_self_registration: true,
                  listing_min_description_chars: 40,
                  listing_require_city: true,
                  listing_require_year: true,
                  contact_require_phone: false,
                  contact_max_message_chars: 1200,
                  contact_topics: ["Información general"],
                },
                modules_features: {
                  catalog_public: true,
                  favorites: true,
                  vehicle_comparison: true,
                  user_registration: true,
                  user_listing_publication: true,
                  prior_moderation: true,
                  featured_vehicles: true,
                },
                seo: {
                  site_title_template: "{page} | VÉRTICE",
                  default_meta_description: "",
                  og_image_url: "",
                  allow_public_indexing: true,
                  enable_vehicle_jsonld: true,
                  disallow_private_routes_indexing: true,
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
                },
                operational_public: {
                  maintenance_banner_active: false,
                  maintenance_message: "",
                  read_only_marketplace: false,
                  max_photos_per_listing: 10,
                  max_upload_size_mb: 6,
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 1, next: null, previous: null, results: [CAR_A] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/");

    const ribbon = await screen.findByTestId("xenforo-admin-status-ribbon");
    expect(ribbon).toBeInTheDocument();
    await waitFor(() => {
      expect(within(ribbon).getByTestId("admin-sq-pending-requests")).toHaveTextContent("3");
    });
    expect(ribbon.textContent).toContain("Anuncios por revisar");
    expect(ribbon.textContent).toContain("Tasaciones por revisar");

    // Cero detalles técnicos en el header negro
    for (const techWord of ["Django", "DRF", "SQLITE", "ECDH", "AES-256", "SHA-256", "Config v"]) {
      expect(ribbon.textContent).not.toContain(techWord);
    }

    // Información funcional desplazada a la izquierda y botón de Administrador independiente (caja roja transparente + texto blanco)
    expect(ribbon.classList.contains("vm-container")).toBe(false);
    const adminRibbonLink = within(ribbon).getByRole("link", { name: /Administración/i });
    expect(adminRibbonLink).toHaveAttribute("href", "/panel-admin");
    expect(adminRibbonLink.classList.contains("vm-admin-independent-btn")).toBe(true);
    expect(adminRibbonLink.classList.contains("vm-btn")).toBe(false);
    expect((adminRibbonLink as HTMLElement).style.marginLeft).toBe("auto");
    expect((adminRibbonLink as HTMLElement).style.backgroundColor).toContain("rgba(220, 38, 38");
    expect((adminRibbonLink as HTMLElement).style.color).toMatch(/^(#ffffff|rgb\(255,\s*255,\s*255\))$/i);

    // Navbar principal sin botón duplicado de Administración ni acceso directo a Favoritos
    const headerEl = container.querySelector("header")!;
    expect(within(headerEl).queryByText(/Favoritos/i)).toBeNull();
    expect(within(headerEl).queryByRole("link", { name: /Administración/i })).toBeNull();

    // Formas personalizadas aplicadas al documento
    expect(document.documentElement.getAttribute("data-radius")).toBe("pill");
    expect(document.documentElement.getAttribute("data-button-style")).toBe("pill");

    // Textos vacíos eliminados no aparecen con textos fallback forzados
    expect(screen.queryByText(/Ingeniería automovilística de alta gama/i)).toBeNull();

    await expectZeroAxeViolations(container);
  });

  it("permite comparar y añadir vehículos mediante modal y pop-up interactivo sin cambiar de pantalla", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, csrfToken: "csrf-t22" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/catalog/compare/")) {
          return new Response(
            JSON.stringify({
              region: "Madrid",
              count: 2,
              best_values: { lowest_price_eur: 112900, highest_power_cv: 544 },
              decision_summary_es: ["El Taycan 4S ofrece menor precio llave en mano y etiqueta CERO."],
              vehicles: [
                {
                  ...CAR_A,
                  on_the_road_Region_eur: 175711,
                  estimated_monthly_60m_20down_eur: 2540,
                  estimated_annual_running_eur: 2890,
                },
                {
                  ...CAR_B,
                  on_the_road_Region_eur: 117471,
                  estimated_monthly_60m_20down_eur: 1690,
                  estimated_annual_running_eur: 1420,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 2, next: null, previous: null, results: [CAR_A, CAR_B] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/catalogo");

    // Visitante/usuario NO ve la cinta superior del administrador
    expect(screen.queryByTestId("xenforo-admin-status-ribbon")).toBeNull();

    await screen.findByText(/Porsche 911 Carrera GTS/i);

    // Pulsamos Comparar en el primer vehículo y abrimos el modal sin salir del catálogo
    const compareButtons = screen.getAllByRole("button", { name: /Añadir .* al comparador/i });
    fireEvent.click(compareButtons[0]);

    const openModalBtn = await screen.findByRole("button", { name: /Abrir comparador/i });
    fireEvent.click(openModalBtn);

    const dialog = await screen.findByRole("dialog", { name: /Comparador/i });
    expect(dialog).toBeInTheDocument();

    // Abrimos el pop-up integrado "+ Añadir vehículo" dentro del propio modal
    const addPickerBtn = within(dialog).getByRole("button", { name: /Añadir vehículo/i });
    fireEvent.click(addPickerBtn);

    const addSecondBtn = await within(dialog).findByRole(
      "button",
      { name: /Taycan 4S/i },
      { timeout: 3000 }
    );
    fireEvent.click(addSecondBtn);

    await waitFor(() => {
      expect(within(dialog).getByText(/El Taycan 4S ofrece menor precio llave en mano/i)).toBeInTheDocument();
    });

    await expectZeroAxeViolations(container);
  });

  it("permite al rol usuario enviar solicitudes de publicación de coches o motocicletas sujetas a aprobación sin mostrar borradores", async () => {
    let createdBody: Record<string, unknown> | null = null;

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
              csrfToken: "csrf-t22-user",
              user: {
                public_id: "usr-1",
                email: "usuario@verticemotors.local",
                full_name: "Carlos Usuario",
                phone: "+34 600 999 888",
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
                permissions: ["marketplace.create_listings"],
                created_at: "2026-10-30T08:00:00Z",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/seller/listings/") && method === "POST") {
          createdBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
          return new Response(
            JSON.stringify({
              ...CAR_A,
              public_id: "33333333-3333-3333-3333-333333333333",
              category_slug: "motos",
              title: "Ducati Panigale V4 S (2024)",
              status: "pending_moderation",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/seller/listings/")) {
          return new Response(
            JSON.stringify({
              results: [
                { ...CAR_A, title: "Borrador interno oculto", status: "draft" },
                { ...CAR_B, title: "Porsche Taycan en revisión", status: "pending_moderation" },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({
              categories: [
                { id: 1, slug: "coches", name: "Coches" },
                { id: 2, slug: "motos", name: "Motos" },
              ],
              brands: [{ id: 1, slug: "ducati", name: "Ducati", country_origin: "Italia", category_slugs: ["motos"], is_active: true }],
              models: [],
              dynamicAttributes: [],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/mi-cuenta");

    // El usuario ve su solicitud en revisión pero JAMÁS un borrador ni la cinta XenForo
    // Tiempo de espera holgado: la suite completa ejecuta decenas de archivos en paralelo.
    expect(await screen.findByText(/Porsche Taycan en revisión/i, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText(/Borrador interno oculto/i)).toBeNull();
    expect(screen.queryByTestId("xenforo-admin-status-ribbon")).toBeNull();

    // Cambiamos a la pestaña de solicitar publicación y enviamos una motocicleta
    // `findBy*` con espera: entre la carga del panel y la llegada de la sesión puede haber
    // una repintado intermedio; consultar de inmediato provocaba fallos intermitentes bajo
    // la carga de toda la suite en paralelo.
    const publishTabBtn = await screen.findByRole(
      "tab",
      { name: /Solicitar publicación/i },
      { timeout: 5000 }
    );
    fireEvent.click(publishTabBtn);

    fireEvent.change(await screen.findByLabelText(/Tipo de vehículo/i, {}, { timeout: 5000 }), {
      target: { value: "motos" },
    });
    fireEvent.change(await screen.findByLabelText(/^Modelo$/i, {}, { timeout: 5000 }), {
      target: { value: "Panigale V4 S" },
    });
    fireEvent.change(await screen.findByLabelText(/Descripción detallada/i, {}, { timeout: 5000 }), {
      target: {
        value: "Motocicleta en estado impecable con historial de mantenimiento completo en servicio oficial.",
      },
    });

    fireEvent.click(
      await screen.findByRole(
        "button",
        { name: /Enviar solicitud al administrador/i },
        { timeout: 5000 }
      )
    );

    expect(
      await screen.findByText(
        /El administrador la revisará y aprobará antes de su publicación/i,
        {},
        { timeout: 5000 }
      )
    ).toBeInTheDocument();
    // El cuerpo de la petición se rellena cuando se resuelve el envío: se espera a que llegue
    // en lugar de leerlo de inmediato (bajo carga el mensaje de éxito puede pintarse antes).
    await waitFor(
      () => {
        expect((createdBody as Record<string, unknown> | null)?.category_slug).toBe("motos");
        expect((createdBody as Record<string, unknown> | null)?.model_name).toBe("Panigale V4 S");
      },
      { timeout: 5000 }
    );

    await expectZeroAxeViolations(container);
  });

  it("elimina el banner verde superior y renderiza Header y Footer simétricos de alta precisión sin colisiones de ruta activa", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me/")) {
          return new Response(JSON.stringify({ authenticated: false, user: null }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/config/public/")) {
          return new Response(
            JSON.stringify({
              version: 4,
              isPreview: false,
              sections: {
                visual_identity: {
                  brand_name: "VÉRTICE Motors",
                  brand_monogram: "VM",
                  brand_tagline: "Ingeniería automovilística de alta gama",
                  logo_primary_url: "",
                  logo_alt_url: "",
                  favicon_url: "/favicon.svg",
                  theme_mode: "dark",
                  allow_user_theme_toggle: false,
                  bg_primary: "#050706",
                  bg_surface: "#090D0A",
                  bg_elevated: "#19231D",
                  brand_forest: "#103D2B",
                  brand_accent: "#35C879",
                  text_on_accent: "#050706",
                  text_primary: "#EDF3EF",
                  text_secondary: "#A3ADA6",
                  border_subtle: "#19231D",
                  status_success: "#35C879",
                  status_warning: "#E5B24A",
                  status_danger: "#E86A6A",
                  font_display: "Sora",
                  font_body: "Plus Jakarta Sans",
                  font_mono: "JetBrains Mono",
                  radius_profile: "precision",
                  card_density: "balanced",
                  ui_labels: { cta_compare: "Comparador" },
                },
                homepage: {
                  hero_title: "Showroom",
                  hero_subtitle: "",
                  hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
                  hero_primary_cta_label: "Catálogo",
                  hero_primary_cta_href: "/catalogo",
                  hero_secondary_cta_label: "",
                  hero_secondary_cta_href: "/mi-cuenta",
                  show_quick_search: true,
                  promo_banner_enabled: false,
                  promo_banner_title: "",
                  promo_banner_body: "",
                  promo_banner_cta_label: "",
                  promo_banner_cta_href: "/catalogo",
                  sections_order: ["hero"],
                  sections_visibility: { hero: true, featured_vehicles: false, promo_banner: false },
                },
                content_pages: {
                  // Aunque viniera activado en una configuración heredada, jamás se muestra el banner verde superior
                  announcement_enabled: true,
                  announcement_text: "Showroom digital en España · Atención especializada de lunes a sábado de 09:30 a 20:00",
                  header_links: [
                    { label: "Catálogo", href: "/catalogo" },
                    { label: "Coches", href: "/catalogo?category=coches" },
                    { label: "Motos", href: "/catalogo?category=motos" },
                    { label: "Sobre VÉRTICE", href: "/p/sobre-nosotros" },
                  ],
                  footer_links: [
                    { label: "Aviso Legal del Operador", href: "/p/aviso-legal-operador" },
                    { label: "Política de Privacidad", href: "/p/privacidad" },
                  ],
                  corporate_info: {
                    legal_entity_placeholder: "Operador Comercial VÉRTICE Motors",
                    contact_email: "clientes@verticemotors.es",
                    contact_phone: "+34 910 608 420",
                    headquarters_address: "Madrid · Cáceres",
                    business_hours: "Lunes a Viernes 09:30–20:00",
                  },
                },
                catalog_schema: {
                  allowed_fuel_types: [{ value: "gasolina", label: "Gasolina" }],
                  allowed_transmissions: [{ value: "automatico", label: "Automático" }],
                  commercial_tags: [],
                  sort_options: [{ value: "-published_at", label: "Más recientes" }],
                  default_sort: "-published_at",
                  default_page_size: 12,
                  show_sold_in_catalog: true,
                },
                forms_workflows: {
                  registration_require_phone: false,
                  allow_seller_self_registration: true,
                  listing_min_description_chars: 40,
                  listing_require_city: true,
                  listing_require_year: true,
                  contact_require_phone: false,
                  contact_max_message_chars: 1200,
                  contact_topics: ["Información"],
                },
                modules_features: {
                  catalog_public: true,
                  favorites: true,
                  vehicle_comparison: true,
                  user_registration: true,
                  user_listing_publication: true,
                  prior_moderation: true,
                  featured_vehicles: true,
                },
                seo: {
                  site_title_template: "{page} | VÉRTICE",
                  default_meta_description: "",
                  og_image_url: "",
                  allow_public_indexing: true,
                  enable_vehicle_jsonld: true,
                  disallow_private_routes_indexing: true,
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
                },
                operational_public: {
                  maintenance_banner_active: false,
                  maintenance_message: "",
                  read_only_marketplace: false,
                  max_photos_per_listing: 10,
                  max_upload_size_mb: 6,
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/metadata/")) {
          return new Response(
            JSON.stringify({ categories: [], brands: [], models: [], dynamicAttributes: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/api/v1/catalog/listings/")) {
          return new Response(
            JSON.stringify({ count: 1, next: null, previous: null, results: [CAR_A] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(JSON.stringify({ results: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      })
    );

    const { container } = renderApp("/catalogo?category=coches");

    expect(await screen.findByRole("heading", { name: /Catálogo de vehículos/i })).toBeInTheDocument();

    // 1. El banner verde "Showroom digital en España..." ha desaparecido por completo
    expect(screen.queryByText(/Showroom digital en España/i)).toBeNull();

    // 2. Header simétrico con dock central y estado activo exclusivo para la ruta con query exacta
    const header = container.querySelector("header.vm-luxury-header");
    expect(header).not.toBeNull();
    expect(header?.querySelector(".vm-nav-dock")).not.toBeNull();
    const cochesLink = header?.querySelector('a[href="/catalogo?category=coches"]');
    const catalogoLink = header?.querySelector('a[href="/catalogo"]');
    const motosLink = header?.querySelector('a[href="/catalogo?category=motos"]');
    expect(cochesLink).toHaveAttribute("aria-current", "page");
    expect(catalogoLink).not.toHaveAttribute("aria-current");
    expect(motosLink).not.toHaveAttribute("aria-current");

    // 3. Footer minimalista inspirado en webs corporativas (únicamente contacto directo, enlaces legales y copyright)
    const footer = container.querySelector("footer.vm-minimal-footer");
    expect(footer).not.toBeNull();
    expect(footer?.querySelector(".vm-footer-crown")).toBeNull();
    expect(footer?.querySelector(".vm-footer-bay")).toBeNull();
    expect(footer?.querySelector('a[href="tel:+34910608420"]')).not.toBeNull();
    expect(footer?.querySelector('a[href="mailto:clientes@verticemotors.es"]')).not.toBeNull();
    const legalNav = within(footer as HTMLElement).getByRole("navigation", { name: /Información legal/i });
    expect(within(legalNav).getByRole("link", { name: /Aviso Legal/i })).toBeInTheDocument();
    expect(within(legalNav).getByRole("link", { name: /Política de Privacidad/i })).toBeInTheDocument();
    expect(within(footer as HTMLElement).queryByRole("link", { name: /^Coches$/i })).toBeNull();
    expect(within(footer as HTMLElement).queryByRole("link", { name: /^Motos$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /Volver arriba/i })).toBeInTheDocument();

    await expectZeroAxeViolations(container);
  });
});
