import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import * as apiClient from "../api/client";
import * as optionalFonts from "../utils/optionalFonts";
import { PlatformProvider, usePlatform } from "../context/PlatformContext";
import {
  PUBLIC_CONFIG_CACHE_KEY,
  PUBLIC_CONFIG_DEFAULTS,
  cachePublicConfig,
  clearCachedPublicConfig,
  isPublicConfigPayload,
  isSamePublicConfig,
  readCachedPublicConfig,
} from "../utils/publicConfigCache";
import type { PublicConfigPayload } from "../types/domain";

const publishedPayload: PublicConfigPayload = {
  version: 7,
  isPreview: false,
  sections: {
    ...PUBLIC_CONFIG_DEFAULTS.sections,
    visual_identity: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.visual_identity,
      brand_name: "VÉRTICE Selección",
      font_body: "Inter",
    },
    homepage: {
      ...PUBLIC_CONFIG_DEFAULTS.sections.homepage,
      hero_title: "Titular publicado en producción",
    },
  } as PublicConfigPayload["sections"],
};

function Probe() {
  const { config } = usePlatform();
  return (
    <div>
      <span data-testid="hero-title">{config.sections.homepage.hero_title}</span>
      <span data-testid="brand-name">{config.sections.visual_identity.brand_name}</span>
      <span data-testid="version">{config.version}</span>
    </div>
  );
}

describe("Tier 77 — Paridad del primer pintado con la configuración publicada", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    apiClient.clearApiMemoryCache();
  });

  it("arranca con los valores por defecto del backend, no con una copia divergente", () => {
    const vis = PUBLIC_CONFIG_DEFAULTS.sections.visual_identity;
    // Las familias del tema son las que ya vienen en el CSS crítico: si el arranque
    // pidiera otras, se descargarían fuentes extra y la página cambiaría de tipografía.
    expect(vis.font_display).toBe("Sora");
    expect(vis.font_body).toBe("Manrope");
    expect(vis.font_mono).toBe("IBM Plex Mono");
    expect(PUBLIC_CONFIG_DEFAULTS.sections.homepage.hero_title).toBe(
      "Coches y motocicletas seleccionados con historial transparente"
    );
    // El bloque de preguntas frecuentes no se muestra por defecto: pintarlo y
    // retirarlo después desplazaba toda la portada.
    expect(PUBLIC_CONFIG_DEFAULTS.sections.homepage.sections_visibility.faq_section).toBe(false);
    expect(PUBLIC_CONFIG_DEFAULTS.isPreview).toBe(false);
    expect(PUBLIC_CONFIG_DEFAULTS.version).toBe(1);
    expect(Object.keys(PUBLIC_CONFIG_DEFAULTS.sections).sort()).toEqual(
      [
        "catalog_schema",
        "content_pages",
        "forms_workflows",
        "homepage",
        "modules_features",
        "operational_public",
        "regional",
        "seo",
        "visual_identity",
      ].sort()
    );
  });

  it("no descarga tipografías opcionales cuando la configuración es la de fábrica", () => {
    const spy = vi
      .spyOn(optionalFonts, "ensureOptionalFonts")
      .mockImplementation(() => Promise.resolve());
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async () => new Promise(() => {}));

    render(
      <PlatformProvider>
        <Probe />
      </PlatformProvider>
    );

    const requested = spy.mock.calls.flatMap(([families]) => families ?? []);
    for (const family of requested) {
      expect(["Sora", "Manrope", "IBM Plex Mono", "", null, undefined]).toContain(family);
    }
    expect(requested.some((family) => ["Inter", "Outfit", "DM Sans", "Plus Jakarta Sans", "JetBrains Mono"].includes(family as string))).toBe(false);
  });

  it("pinta la última configuración publicada guardada antes de que responda la API", () => {
    expect(cachePublicConfig(publishedPayload)).toBe(true);
    vi.spyOn(apiClient, "apiRequest").mockImplementation(async () => new Promise(() => {}));

    render(
      <PlatformProvider>
        <Probe />
      </PlatformProvider>
    );

    expect(screen.getByTestId("hero-title")).toHaveTextContent("Titular publicado en producción");
    expect(screen.getByTestId("brand-name")).toHaveTextContent("VÉRTICE Selección");
    expect(screen.getByTestId("version")).toHaveTextContent("7");
  });

  it("descarta instantáneas manipuladas, de vista previa o con esquema antiguo", () => {
    localStorage.setItem(
      PUBLIC_CONFIG_CACHE_KEY,
      JSON.stringify({ schema: 1, savedAt: Date.now(), payload: { ...publishedPayload, isPreview: true } })
    );
    expect(readCachedPublicConfig()).toBeNull();

    localStorage.setItem(
      PUBLIC_CONFIG_CACHE_KEY,
      JSON.stringify({ schema: 1, savedAt: Date.now(), payload: { ...publishedPayload, sections: { visual_identity: {} } } })
    );
    expect(readCachedPublicConfig()).toBeNull();

    localStorage.setItem(
      PUBLIC_CONFIG_CACHE_KEY,
      JSON.stringify({ schema: 99, savedAt: Date.now(), payload: publishedPayload })
    );
    expect(readCachedPublicConfig()).toBeNull();

    localStorage.setItem(PUBLIC_CONFIG_CACHE_KEY, "{ no es json");
    expect(readCachedPublicConfig()).toBeNull();
    expect(isPublicConfigPayload(publishedPayload)).toBe(true);
  });

  it("no vuelve a pedir la configuración cuando la API devuelve el mismo contenido", async () => {
    vi.spyOn(apiClient, "apiRequest").mockResolvedValue(publishedPayload as never);

    render(
      <PlatformProvider>
        <Probe />
      </PlatformProvider>
    );

    await waitFor(() =>
      expect(screen.getByTestId("hero-title")).toHaveTextContent("Titular publicado en producción")
    );
    expect(readCachedPublicConfig()?.version).toBe(7);
    expect(isSamePublicConfig(publishedPayload, { ...publishedPayload })).toBe(true);
    expect(
      isSamePublicConfig(publishedPayload, {
        ...publishedPayload,
        sections: {
          ...publishedPayload.sections,
          homepage: { ...publishedPayload.sections.homepage, hero_title: "Otro titular" },
        } as PublicConfigPayload["sections"],
      })
    ).toBe(false);
    clearCachedPublicConfig();
    expect(readCachedPublicConfig()).toBeNull();
  });

  it("borra la instantánea almacenada cuando la configuración recibida no es válida", () => {
    cachePublicConfig(publishedPayload);
    expect(localStorage.getItem(PUBLIC_CONFIG_CACHE_KEY)).not.toBeNull();

    const preview = { ...publishedPayload, isPreview: true };
    expect(cachePublicConfig(preview)).toBe(false);
    expect(localStorage.getItem(PUBLIC_CONFIG_CACHE_KEY)).toBeNull();
  });

  it("no guarda nunca una vista previa del panel de administración", async () => {
    vi.spyOn(apiClient, "apiRequest").mockResolvedValue({
      ...publishedPayload,
      isPreview: true,
    } as never);

    render(
      <MemoryRouter>
        <PlatformProvider>
          <Probe />
        </PlatformProvider>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByTestId("hero-title")).toBeInTheDocument());
    expect(localStorage.getItem(PUBLIC_CONFIG_CACHE_KEY)).toBeNull();
  });
});
