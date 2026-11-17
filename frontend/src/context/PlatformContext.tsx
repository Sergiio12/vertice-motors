import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../api/client";
import type { CatalogMetadata, PublicConfigPayload } from "../types/domain";
import { ensureOptionalFonts } from "../utils/optionalFonts";
import {
  PUBLIC_CONFIG_DEFAULTS,
  cachePublicConfig,
  isSamePublicConfig,
  readCachedPublicConfig,
} from "../utils/publicConfigCache";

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
  const [config, setConfig] = useState<PublicConfigPayload>(
    () => readCachedPublicConfig() ?? PUBLIC_CONFIG_DEFAULTS
  );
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
      const next: PublicConfigPayload = {
        version: data.version ?? 1,
        isPreview: Boolean(data.isPreview),
        sections: {
          ...PUBLIC_CONFIG_DEFAULTS.sections,
          ...data.sections,
        },
      };
      if (next.isPreview) {
        setConfig(next);
      } else {
        // Solo la configuración publicada se guarda para el siguiente arranque.
        cachePublicConfig(next);
        setConfig((prev) => (isSamePublicConfig(prev, next) ? prev : next));
      }
      setPreviewMode(next.isPreview);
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
