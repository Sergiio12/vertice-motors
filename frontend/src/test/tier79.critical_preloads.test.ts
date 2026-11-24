import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  CRITICAL_FONTS,
  HERO_IMAGE_BASE,
  HERO_IMAGE_SIZES,
  HERO_IMAGE_WIDTHS,
  findFontAsset,
  heroPreloadTag,
  injectCriticalPreloads,
} from "../../vite-plugins/criticalPreloads";

const HEAD_HTML = `<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>VÉRTICE</title></head><body><div id="root"></div></body></html>`;

const BUNDLE_FILES = [
  "assets/index-DcvZT67-.js",
  "assets/index-CT5AQx80.css",
  "assets/sora-latin-700-normal-9waGdLWo.woff2",
  "assets/sora-latin-700-normal-BKPfQAnC.woff",
  "assets/manrope-latin-400-normal-PaqtzbVb.woff2",
  "assets/manrope-latin-400-normal-8tf8FM3T.woff",
  "assets/outfit-latin-600-normal-XXXX.woff2",
];

describe("Tier 79 — Precarga de la fotografía del héroe y de las tipografías críticas", () => {
  it("declara como mucho dos tipografías críticas y una imagen candidata a LCP", () => {
    expect(CRITICAL_FONTS).toHaveLength(2);
    expect(CRITICAL_FONTS).toEqual(["sora-latin-700-normal", "manrope-latin-400-normal"]);
    // El atributo `sizes` de la precarga debe coincidir con el del héroe o el navegador
    // elegiría otra variante y descargaría la imagen dos veces.
    const homePage = fs.readFileSync(path.resolve(__dirname, "../pages/HomePage.tsx"), "utf8");
    expect(homePage).toContain(`sizes="${HERO_IMAGE_SIZES}"`);
    for (const width of HERO_IMAGE_WIDTHS) {
      expect(homePage).toContain(`${HERO_IMAGE_BASE}.jpg`);
      expect(fs.existsSync(path.resolve(__dirname, `../../public${HERO_IMAGE_BASE}-${width}.webp`))).toBe(true);
    }
  });

  it("la imagen se precarga con variantes, tipo correcto y prioridad alta", () => {
    const tag = heroPreloadTag();
    expect(tag).toContain('rel="preload"');
    expect(tag).toContain('as="image"');
    expect(tag).toContain('type="image/webp"');
    expect(tag).toContain('fetchpriority="high"');
    expect(tag).toContain('imagesrcset="/media/vehicles/porsche-911-gt-160.webp 160w');
    expect(tag).toContain('imagesizes="(max-width: 720px) 96vw');
    // `importance` está obsoleto y `fetchpriority="auto"` debe omitirse.
    expect(tag).not.toContain("importance");
    expect(tag).not.toContain('fetchpriority="auto"');
  });

  it("solo precarga tipografías realmente emitidas, siempre con crossorigin", () => {
    expect(findFontAsset(BUNDLE_FILES, "sora-latin-700-normal")).toBe(
      "assets/sora-latin-700-normal-9waGdLWo.woff2"
    );
    // Nunca se precarga el .woff antiguo cuando hay .woff2.
    expect(findFontAsset(BUNDLE_FILES, "manrope-latin-400-normal")).toMatch(/\.woff2$/);
    expect(findFontAsset(BUNDLE_FILES, "familia-inexistente")).toBeNull();

    const html = injectCriticalPreloads(HEAD_HTML, BUNDLE_FILES);
    const fontLinks = html.match(/<link rel="preload" as="font"[^>]*>/g) ?? [];
    expect(fontLinks).toHaveLength(2);
    for (const link of fontLinks) {
      expect(link).toContain('type="font/woff2"');
      expect(link).toContain("crossorigin");
      // Las tipografías no compiten con la imagen del LCP: prioridad por defecto (sin atributo).
      expect(link).not.toContain("fetchpriority");
    }
  });

  it("inserta las precargas dentro de <head>, antes del cierre", () => {
    const html = injectCriticalPreloads(HEAD_HTML, BUNDLE_FILES);
    const head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
    expect((head.match(/rel="preload"/g) ?? []).length).toBe(3);
    expect(html.indexOf('rel="preload"')).toBeLessThan(html.indexOf("</head>"));
    expect(html).toContain('<div id="root"></div>');
  });

  it("es idempotente: aplicar la inyección dos veces no duplica enlaces", () => {
    const once = injectCriticalPreloads(HEAD_HTML, BUNDLE_FILES);
    const twice = injectCriticalPreloads(once, BUNDLE_FILES);
    expect(twice).toBe(once);
    expect((twice.match(/rel="preload"/g) ?? []).length).toBe(3);
  });

  it("no deja enlaces rotos si una tipografía no se emitió y se puede desactivar", () => {
    const onlyHero = injectCriticalPreloads(HEAD_HTML, ["assets/index-abc.js"]);
    expect((onlyHero.match(/rel="preload"/g) ?? []).length).toBe(1);
    expect(onlyHero).toContain('as="image"');

    expect(injectCriticalPreloads(HEAD_HTML, BUNDLE_FILES, { enabled: false })).toBe(HEAD_HTML);
  });

  it("la compilación registra el plugin y deja las precargas en el HTML servido", () => {
    const config = fs.readFileSync(path.resolve(__dirname, "../../vite.config.ts"), "utf8");
    expect(config).toContain("criticalPreloadsPlugin()");

    const distIndex = path.resolve(__dirname, "../../dist/index.html");
    if (!fs.existsSync(distIndex)) return; // Sin compilación previa: la prueba unitaria ya cubre la lógica.

    const built = fs.readFileSync(distIndex, "utf8");
    const links = built.match(/<link rel="preload"[^>]*>/g) ?? [];
    expect(links).toHaveLength(3);
    expect(links.filter((l) => l.includes('fetchpriority="high"'))).toHaveLength(1);

    // Cada recurso precargado existe de verdad en el paquete (nunca una precarga rota).
    for (const link of links) {
      const href = link.match(/href="([^"]+)"/)?.[1];
      if (!href) continue;
      expect(fs.existsSync(path.resolve(__dirname, "../../dist", `.${href}`))).toBe(true);
    }

    // Las tipografías precargadas son exactamente las que referencia la hoja de estilos.
    const cssFile = fs
      .readdirSync(path.resolve(__dirname, "../../dist/assets"))
      .find((f) => f.startsWith("index-") && f.endsWith(".css"));
    expect(cssFile).toBeTruthy();
    const css = fs.readFileSync(path.resolve(__dirname, "../../dist/assets", cssFile as string), "utf8");
    for (const link of links.filter((l) => l.includes('as="font"'))) {
      const file = (link.match(/href="\/assets\/([^"]+)"/)?.[1] ?? "") as string;
      expect(file).not.toBe("");
      expect(css).toContain(file);
    }
  });
});
