import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import axe from "axe-core";
import { PlatformProvider } from "../context/PlatformContext";
import { AuthProvider } from "../context/AuthContext";
import { CompareProvider } from "../context/CompareContext";
import { HomePage } from "../pages/HomePage";
import { AccountPortalPage } from "../pages/AccountPortalPage";
import { FinancingSimulator } from "../components/FinancingSimulator";
import { TransferCostCalculator } from "../components/TransferCostCalculator";

function installMockFetch(authenticated = false) {
  const capturedBodies: { url: string; body: Record<string, unknown> }[] = [];

  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || "GET").toUpperCase();

    if (method === "POST" && typeof init?.body === "string") {
      try {
        capturedBodies.push({ url, body: JSON.parse(init.body) });
      } catch {
        // Ignorar cuerpos cifrados o vacíos
      }
    }

    if (url.includes("/api/v1/config/public/")) {
      return new Response(
        JSON.stringify({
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
              hero_title: "Vehículos seleccionados con criterio técnico",
              hero_subtitle: "Cálculo fiscal y financiero en tiempo real.",
              hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
              hero_primary_cta_label: "Explorar catálogo",
              hero_primary_cta_href: "/catalogo",
              hero_secondary_cta_label: "Solicitar publicación",
              hero_secondary_cta_href: "/mi-cuenta",
              show_quick_search: true,
              featured_section_title: "Selección destacada",
              featured_section_subtitle: "Unidades listas para entrega.",
              promo_banner_enabled: false,
              promo_banner_title: "",
              promo_banner_body: "",
              promo_banner_cta_label: "",
              promo_banner_cta_href: "",
              sections_order: ["hero", "categories_showcase", "value_pillars"],
              sections_visibility: {
                hero: true,
                featured_vehicles: false,
                categories_showcase: true,
                value_pillars: true,
                promo_banner: false,
                faq_section: false,
              },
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
              allowed_fuel_types: [
                { value: "gasolina", label: "Gasolina" },
                { value: "electrico", label: "Eléctrico" },
              ],
              allowed_transmissions: [{ value: "automatico", label: "Automático" }],
            },
            regional: {
              transfer_tax_rates_by_region: {
                Madrid: 4.0,
                Extremadura: 6.0,
                Galicia: 8.0,
              },
            },
            forms_workflows: {
              contact_topics: ["Información general"],
              contact_require_phone: false,
              contact_max_message_chars: 1200,
              listing_min_description_chars: 40,
            },
            feature_toggles: {
              financing_simulator: true,
              transfer_cost_calculator: true,
              vehicle_comparison: true,
              favorites: true,
              seller_contact: true,
              appointments: true,
              user_listing_publication: true,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/auth/me/")) {
      return new Response(
        JSON.stringify(
          authenticated
            ? {
                authenticated: true,
                user: {
                  id: 19,
                  email: "carlos@verticemotors.es",
                  full_name: "Carlos Vendedor",
                  role_slug: "user",
                  city: "Madrid",
                  phone: "+34 600 999 888",
                  mfa_enabled: false,
                  permissions: [],
                },
              }
            : { authenticated: false, user: null }
        ),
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
          brands: [{ id: 1, slug: "porsche", name: "Porsche", country_origin: "DE", category_slugs: ["coches"], is_active: true }],
          models: [{ id: 1, slug: "taycan", name: "Taycan", brand_slug: "porsche", category_slug: "coches", default_body_style: "Berlina" }],
          dynamicAttributes: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/api/v1/catalog/valuation-estimate/") && method === "POST") {
      return new Response(
        JSON.stringify({
          min_recommended_eur: 71200,
          ideal_recommended_eur: 75800,
          max_recommended_eur: 79400,
          suggested_title: "Porsche Taycan Performance Eléctrico",
          explanation_es: "Horquilla ajustada para motorización 100 % eléctrica y bajo kilometraje.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/quote/") && method === "POST") {
      const reqBody = typeof init?.body === "string" ? JSON.parse(init.body) : {};
      const reg = reqBody.region || "Madrid";
      const rate = reg === "Galicia" ? 8.0 : reg === "Extremadura" ? 6.0 : 4.0;
      const itp = Math.round(50000 * 0.8 * (rate / 100));
      return new Response(
        JSON.stringify({
          regions_available: ["Madrid", "Extremadura", "Galicia"],
          terms_available_months: [36, 60, 84],
          terms_labeled: [
            { months: 36, label_es: "36 meses (3 años)" },
            { months: 60, label_es: "60 meses (5 años)" },
            { months: 84, label_es: "84 meses (7 años)" },
          ],
          transfer: {
            price_eur: 50000,
            region: reg,
            sale_mode: "private",
            itp_rate_pct: rate,
            estimated_tax_base_eur: 40000,
            itp_tax_eur: itp,
            dgt_fee_eur: 55,
            total_acquisition_eur: 50000 + itp + 55,
          },
          financing: {
            price_eur: 50000,
            down_payment_pct: 20,
            down_payment_eur: 10000,
            principal_eur: 40000,
            months: 60,
            tin_pct: 6.45,
            tae_pct: 7.21,
            opening_fee_pct: 1.5,
            opening_fee_eur: 600,
            monthly_installment_eur: 782,
            total_interest_eur: 6920,
            total_owed_eur: 46920,
            composition_shares_pct: {
              down_payment_share_pct: 17.4,
              principal_share_pct: 69.5,
              interest_and_fees_share_pct: 13.1,
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("/regional-transfer-matrix/")) {
      return new Response(
        JSON.stringify({
          sale_mode: "private",
          lowest_region: "Madrid",
          highest_region: "Galicia",
          max_regional_saving_eur: 1600,
          regions: [
            {
              region: "Madrid",
              itp_rate_pct: 4.0,
              itp_tax_eur: 1600,
              dgt_fee_eur: 55,
              total_acquisition_eur: 51655,
              saving_vs_highest_eur: 1600,
              is_lowest_tax: true,
            },
            {
              region: "Extremadura",
              itp_rate_pct: 6.0,
              itp_tax_eur: 2400,
              dgt_fee_eur: 55,
              total_acquisition_eur: 52455,
              saving_vs_highest_eur: 800,
              is_lowest_tax: false,
            },
            {
              region: "Galicia",
              itp_rate_pct: 8.0,
              itp_tax_eur: 3200,
              dgt_fee_eur: 55,
              total_acquisition_eur: 53255,
              saving_vs_highest_eur: 0,
              is_lowest_tax: false,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ results: [], unread_count: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });

  return capturedBodies;
}

describe("Tier 41 — Server Regional Tax Matrix, Financing Composition Bar & Fuel-Aware Home Valuation", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("renders server-computed Financing Composition Bar and interactive Regional Tax Matrix with 1-tap region switching", async () => {
    installMockFetch(false);
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <div>
                <FinancingSimulator slug="bmw-m340i-t41" priceEur={50000} />
                <TransferCostCalculator slug="bmw-m340i-t41" priceEur={50000} defaultRegion="Madrid" />
              </div>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    const compBar = await screen.findByTestId("vm-financing-composition-bar");
    expect(within(compBar).getByText(/17,4\s*%|17\.4\s*%/i)).toBeInTheDocument();

    const matrixBtn = screen.getByRole("button", { name: /Comparar impuesto por Comunidad Autónoma/i });
    await user.click(matrixBtn);

    const matrixPanel = await screen.findByTestId("vm-regional-matrix-panel");
    expect(within(matrixPanel).getByText(/53\.255\s*€/i)).toBeInTheDocument();

    // Tap "Aplicar Extremadura" inside the matrix and verify #calc-region switches cleanly
    await user.click(within(matrixPanel).getByRole("button", { name: /Aplicar Extremadura/i }));
    const regionSelect = screen.getByLabelText(/Comunidad autónoma del comprador/i) as HTMLSelectElement;
    expect(regionSelect.value).toBe("Extremadura");

    expect((await axe.run(container)).violations).toHaveLength(0);
  });

  it("supports fuel-aware Home Valuation Studio with visual market gauge and prefills fuel into /mi-cuenta?tab=publish", async () => {
    const captured = installMockFetch(true);
    const user = userEvent.setup();

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <PlatformProvider>
          <AuthProvider>
            <CompareProvider>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/mi-cuenta" element={<AccountPortalPage />} />
              </Routes>
            </CompareProvider>
          </AuthProvider>
        </PlatformProvider>
      </MemoryRouter>
    );

    expect(await screen.findByTestId("vm-home-trust-strip")).toBeInTheDocument();

    const fuelSelect = screen.getByLabelText(/Combustible a tasar/i);
    await user.selectOptions(fuelSelect, "electrico");
    await user.click(screen.getByRole("button", { name: /Calcular tasación orientativa/i }));

    expect(await screen.findByTestId("vm-home-valuation-gauge")).toBeInTheDocument();
    const valCall = captured.find((c) => c.url.includes("/api/v1/catalog/valuation-estimate/"));
    expect(valCall?.body.fuel_type).toBe("electrico");

    expect((await axe.run(container)).violations).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: /Solicitar publicación con estos datos/i }));
    const pubFuel = (await screen.findByLabelText(/^Combustible$/i)) as HTMLSelectElement;
    expect(pubFuel.value).toBe("electrico");
  });
});
