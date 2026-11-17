import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/client";
import type { CatalogMetadata, PublicConfigPayload } from "../types/domain";
import { ensureOptionalFonts } from "../utils/optionalFonts";

const FALLBACK_PUBLIC_CONFIG: PublicConfigPayload = {
  version: 1,
  isPreview: false,
  sections: {
    visual_identity: {
      brand_name: "VÉRTICE Motors",
      brand_monogram: "VM",
      brand_tagline: "Ingeniería automovilística de alta gama con trazabilidad íntegra",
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
      ui_labels: {
        cta_explore: "Explorar catálogo",
        cta_sell: "Publicar vehículo",
        cta_contact_seller: "Solicitar información al vendedor",
        search_placeholder: "Ej. 911 GTS, Taycan, AMG, Madrid",
        empty_catalog_title: "No hay vehículos que coincidan con estos criterios",
        empty_catalog_action: "Restablecer filtros",
      },
    },
    homepage: {
      hero_title: "Coches de altas prestaciones y motocicletas con historial transparente",
      hero_subtitle:
        "Especificaciones contrastadas, precios llave en mano y contacto directo con propietarios y especialistas seleccionados en toda España.",
      hero_image_url: "/media/vehicles/porsche-911-gt.jpg",
      hero_primary_cta_label: "Ver inventario disponible",
      hero_primary_cta_href: "/catalogo",
      hero_secondary_cta_label: "Publicar mi vehículo",
      hero_secondary_cta_href: "/mi-cuenta",
      show_quick_search: true,
      promo_banner_enabled: true,
      promo_banner_title: "Programa Selección VÉRTICE",
      promo_banner_body: "Publicación guiada con revisión fotográfica y comparador llave en mano integrado.",
      promo_banner_cta_label: "Explorar catálogo completo",
      promo_banner_cta_href: "/catalogo",
      sections_order: [
        "hero",
        "featured_vehicles",
        "categories_showcase",
        "value_pillars",
        "promo_banner",
        "faq_section",
      ],
      sections_visibility: {
        hero: true,
        featured_vehicles: true,
        categories_showcase: true,
        value_pillars: true,
        promo_banner: true,
        faq_section: true,
      },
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
      footer_links: [
        { label: "Sobre VÉRTICE Motors", href: "/p/sobre-nosotros" },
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
      allowed_fuel_types: [
        { value: "gasolina", label: "Gasolina" },
        { value: "diesel", label: "Diésel" },
        { value: "hibrido", label: "Híbrido (HEV/PHEV)" },
        { value: "electrico", label: "100% Eléctrico" },
      ],
      allowed_transmissions: [
        { value: "automatico", label: "Automático / Secuencial" },
        { value: "manual", label: "Manual" },
      ],
      commercial_tags: ["Único propietario", "IVA deducible", "Historial verificado", "Entrega inmediata"],
      sort_options: [
        { value: "-published_at", label: "Más recientes" },
        { value: "price_asc", label: "Precio: menor a mayor" },
        { value: "price_desc", label: "Precio: mayor a menor" },
        { value: "mileage_asc", label: "Menor kilometraje" },
        { value: "year_desc", label: "Año más reciente" },
        { value: "power_desc", label: "Mayor potencia (CV)" },
      ],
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
      contact_topics: [
        "Solicitud de información general",
        "Concertar visita o prueba",
        "Consulta sobre estado mecánico / historial",
      ],
    },
    modules_features: {
      catalog_public: true,
      advanced_search: true,
      favorites: true,
      vehicle_comparison: true,
      user_registration: true,
      user_listing_publication: true,
      prior_moderation: true,
      seller_contact: true,
      featured_vehicles: true,
      notifications_center: true,
      saved_search_alerts: true,
      transfer_cost_calculator: true,
      financing_simulator: true,
      appointment_booking: true,
      abuse_reporting: true,
      promotional_banners: true,
    },
    seo: {
      site_title_template: "{page} | VÉRTICE Motors",
      default_meta_description: "Compra y venta profesional de coches y motos en España.",
      og_image_url: "/media/vehicles/porsche-911-gt.jpg",
      allow_public_indexing: true,
      enable_vehicle_jsonld: true,
      disallow_private_routes_indexing: true,
    },
    regional: {
      default_locale: "es-ES",
      supported_locales: ["es-ES", "en-GB", "pt-PT"],
      currency_code: "EUR",
      currency_symbol: "€",
      supported_currencies: ["EUR", "GBP", "USD"],
      distance_unit: "km",
      power_unit: "CV",
      date_format: "DD/MM/YYYY",
      timezone_display: "Europe/Madrid",
      default_phone_prefix: "+34",
      market_country: "ES",
      dgt_transfer_fee_eur: 55,
      reference_tin_pct: 6.45,
      opening_fee_pct: 1.5,
      max_financing_months: 96,
      transfer_tax_rates_by_region: {
        Madrid: 4.0,
        Andalucía: 4.0,
        Cataluña: 5.0,
        "Comunidad Valenciana": 6.0,
        Extremadura: 6.0,
        Galicia: 8.0,
        "País Vasco": 4.0,
        "Castilla y León": 5.0,
        Canarias: 5.5,
        "Otras comunidades": 5.0,
      },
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

interface PlatformContextValue {
  config: PublicConfigPayload;
  metadata: CatalogMetadata;
  previewMode: boolean;
  userThemeOverride: "dark" | "light" | null;
  setUserThemeOverride: (mode: "dark" | "light" | null) => void;
  enablePreviewMode: (enabled: boolean) => Promise<void>;
  refreshPublicConfig: (preview?: boolean) => Promise<void>;
  refreshCatalogMetadata: () => Promise<void>;
  isFeatureEnabled: (flag: string) => boolean;
  formatPrice: (amountEur: number) => string;
  formatMileage: (km: number) => string;
  uiLabel: (key: string, fallback: string) => string;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

const THEME_SESSION_KEY = "vm_theme_override";

function loadInitialThemeOverride(): "dark" | "light" | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = window.sessionStorage.getItem(THEME_SESSION_KEY);
    return saved === "light" || saved === "dark" ? saved : null;
  } catch {
    return null;
  }
}

export const PlatformProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PublicConfigPayload>(FALLBACK_PUBLIC_CONFIG);
  const [previewMode, setPreviewMode] = useState(false);
  const [userThemeOverride, setUserThemeOverrideState] = useState<"dark" | "light" | null>(
    loadInitialThemeOverride
  );

  const setUserThemeOverride = useCallback((mode: "dark" | "light" | null) => {
    setUserThemeOverrideState(mode);
    try {
      if (mode === "light" || mode === "dark") {
        window.sessionStorage.setItem(THEME_SESSION_KEY, mode);
      } else {
        window.sessionStorage.removeItem(THEME_SESSION_KEY);
      }
    } catch {
      // Ignorado en contextos restringidos
    }
  }, []);
  const [metadata, setMetadata] = useState<CatalogMetadata>({
    categories: [],
    brands: [],
    models: [],
    dynamicAttributes: [],
  });

  const applyPublicConfigPayload = useCallback((data?: Partial<PublicConfigPayload> | null) => {
    if (data && data.sections && data.sections.visual_identity) {
      setConfig({
        version: data.version ?? 1,
        isPreview: Boolean(data.isPreview),
        sections: {
          ...FALLBACK_PUBLIC_CONFIG.sections,
          ...data.sections,
        },
      });
      setPreviewMode(Boolean(data.isPreview));
      return true;
    }
    return false;
  }, []);

  const applyCatalogMetadataPayload = useCallback((data?: Partial<CatalogMetadata> | null) => {
    if (!data) return false;
    const hasShape =
      Array.isArray(data.categories) ||
      Array.isArray(data.brands) ||
      Array.isArray(data.models) ||
      Array.isArray(data.dynamicAttributes);
    if (!hasShape) return false;
    setMetadata({
      categories: Array.isArray(data.categories) ? data.categories : [],
      brands: Array.isArray(data.brands) ? data.brands : [],
      models: Array.isArray(data.models) ? data.models : [],
      dynamicAttributes: Array.isArray(data.dynamicAttributes) ? data.dynamicAttributes : [],
    });
    return true;
  }, []);

  const refreshPublicConfig = useCallback(
    async (preview = false) => {
      try {
        const url = preview ? "/api/v1/config/public/?preview=1" : "/api/v1/config/public/";
        const data = await apiRequest<Partial<PublicConfigPayload>>(url, { bypassCache: preview });
        applyPublicConfigPayload(data);
      } catch {
        if (preview) {
          setPreviewMode(false);
        }
      }
    },
    [applyPublicConfigPayload]
  );

  const refreshCatalogMetadata = useCallback(async () => {
    try {
      const data = await apiRequest<Partial<CatalogMetadata>>("/api/v1/catalog/metadata/");
      applyCatalogMetadataPayload(data);
    } catch {
      // Mantiene metadatos previos en caso de fallo transitorio
    }
  }, [applyCatalogMetadataPayload]);

  // Arranque en una sola petición: configuración de plataforma + metadatos del catálogo.
  // Si el backend antiguo (o un mock parcial) no incluye los metadatos, se completan por separado.
  const bootstrapPlatform = useCallback(async () => {
    let configApplied = false;
    let metadataApplied = false;
    try {
      const data = await apiRequest<
        Partial<PublicConfigPayload> & { catalog_metadata?: Partial<CatalogMetadata> }
      >("/api/v1/config/public/?include_catalog_metadata=1");
      configApplied = applyPublicConfigPayload(data);
      metadataApplied = applyCatalogMetadataPayload(data?.catalog_metadata);
    } catch {
      // Se resuelve con las peticiones individuales de respaldo
    }
    if (!configApplied) await refreshPublicConfig(false);
    if (!metadataApplied) await refreshCatalogMetadata();
  }, [applyPublicConfigPayload, applyCatalogMetadataPayload, refreshPublicConfig, refreshCatalogMetadata]);

  useEffect(() => {
    void bootstrapPlatform();
  }, [bootstrapPlatform]);

  const enablePreviewMode = useCallback(
    async (enabled: boolean) => {
      await refreshPublicConfig(enabled);
    },
    [refreshPublicConfig]
  );

  // Las familias tipográficas alternativas (Outfit, DM Sans, Plus Jakarta Sans, Inter,
  // JetBrains Mono) solo se descargan cuando la configuración activa las elige.
  useEffect(() => {
    const vis = config.sections.visual_identity;
    ensureOptionalFonts([vis.font_display, vis.font_body, vis.font_mono]);
  }, [config]);

  // Propagación reactiva de tokens visuales al DOM
  useEffect(() => {
    const vis = config.sections.visual_identity;
    const effectiveTheme = userThemeOverride ?? vis.theme_mode ?? "dark";
    const root = document.documentElement;
    root.setAttribute("data-theme", effectiveTheme);
    root.setAttribute("data-radius", vis.radius_profile || "precision");
    root.setAttribute("data-button-style", vis.button_style || "solid");
    root.setAttribute("data-border-style", vis.border_style || "subtle");
    root.setAttribute("data-shadow-style", vis.shadow_style || "soft");
    root.setAttribute("data-container", vis.container_width || "standard");

    root.style.setProperty("--vm-font-display", `"${vis.font_display}", "Manrope", system-ui, sans-serif`);
    root.style.setProperty("--vm-font-body", `"${vis.font_body}", system-ui, sans-serif`);
    root.style.setProperty("--vm-font-mono", `"${vis.font_mono}", ui-monospace, monospace`);

    if (effectiveTheme === vis.theme_mode) {
      root.style.setProperty("--vm-bg-primary", vis.bg_primary);
      root.style.setProperty("--vm-bg-surface", vis.bg_surface);
      root.style.setProperty("--vm-bg-elevated", vis.bg_elevated);
      root.style.setProperty("--vm-brand-forest", vis.brand_forest);
      root.style.setProperty("--vm-brand-accent", vis.brand_accent);
      root.style.setProperty("--vm-accent-ink", vis.brand_accent);
      root.style.setProperty("--vm-text-on-accent", vis.text_on_accent);
      root.style.setProperty("--vm-text-primary", vis.text_primary);
      root.style.setProperty("--vm-text-secondary", vis.text_secondary);
      root.style.setProperty("--vm-border-subtle", vis.border_subtle);
      if (vis.status_success) root.style.setProperty("--vm-status-success", vis.status_success);
      if (vis.status_warning) root.style.setProperty("--vm-status-warning", vis.status_warning);
      if (vis.status_danger) root.style.setProperty("--vm-status-danger", vis.status_danger);
    } else {
      // Limpia estilos inline para que la hoja [data-theme="light"|"dark"] gobierne con contraste verificado
      for (const prop of [
        "--vm-bg-primary",
        "--vm-bg-surface",
        "--vm-bg-elevated",
        "--vm-brand-forest",
        "--vm-brand-accent",
        "--vm-accent-ink",
        "--vm-text-on-accent",
        "--vm-text-primary",
        "--vm-text-secondary",
        "--vm-border-subtle",
      ]) {
        root.style.removeProperty(prop);
      }
    }
  }, [config, userThemeOverride]);

  const isFeatureEnabled = useCallback(
    (flag: string) => Boolean(config.sections.modules_features?.[flag]),
    [config]
  );

  const formatPrice = useCallback(
    (amountEur: number) => {
      const reg = config.sections.regional;
      try {
        return new Intl.NumberFormat(reg.default_locale || "es-ES", {
          style: "currency",
          currency: reg.currency_code || "EUR",
          maximumFractionDigits: 0,
          useGrouping: "always" as unknown as boolean,
        }).format(amountEur);
      } catch {
        return `${amountEur.toLocaleString("es-ES")} €`;
      }
    },
    [config]
  );

  const formatMileage = useCallback(
    (km: number) => {
      const reg = config.sections.regional;
      const num = new Intl.NumberFormat(reg.default_locale || "es-ES", {
        useGrouping: "always" as unknown as boolean,
      }).format(km);
      return `${num} ${reg.distance_unit || "km"}`;
    },
    [config]
  );

  const uiLabel = useCallback(
    (key: string, fallback: string) => {
      const labels = config.sections.visual_identity.ui_labels;
      if (labels && Object.prototype.hasOwnProperty.call(labels, key)) {
        return String(labels[key] ?? "");
      }
      return fallback;
    },
    [config]
  );

  const value = useMemo(
    () => ({
      config,
      metadata,
      previewMode,
      userThemeOverride,
      setUserThemeOverride,
      enablePreviewMode,
      refreshPublicConfig,
      refreshCatalogMetadata,
      isFeatureEnabled,
      formatPrice,
      formatMileage,
      uiLabel,
    }),
    [
      config,
      metadata,
      previewMode,
      userThemeOverride,
      enablePreviewMode,
      refreshPublicConfig,
      refreshCatalogMetadata,
      isFeatureEnabled,
      formatPrice,
      formatMileage,
      uiLabel,
    ]
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
};

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) throw new Error("usePlatform debe usarse dentro de PlatformProvider");
  return ctx;
}
