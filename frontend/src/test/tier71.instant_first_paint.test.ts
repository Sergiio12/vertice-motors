/// <reference types="node" />
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");
const INDEX_HTML = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const GLOBAL_CSS = fs.readFileSync(path.join(ROOT, "src/styles/global.css"), "utf8");

describe("Tier 71 — Primer pintado inmediato y coreografía del héroe sin ventana invisible", () => {
  it("pinta una pantalla de bienvenida con estilos críticos en línea antes de cargar la aplicación", () => {
    // Estilos críticos incrustados: el navegador no necesita ningún fichero externo.
    expect(INDEX_HTML).toMatch(/<style>[\s\S]*#vm-boot[\s\S]*<\/style>/);
    expect(INDEX_HTML).toContain('content="#050706"');
    expect(INDEX_HTML).toContain('name="theme-color"');

    // Marcado de bienvenida accesible y anunciado a los lectores de pantalla.
    expect(INDEX_HTML).toContain('id="vm-boot"');
    expect(INDEX_HTML).toContain('role="status"');
    expect(INDEX_HTML).toContain('aria-live="polite"');
    expect(INDEX_HTML).toContain("Cargando el escaparate");
  });

  it("respeta prefers-reduced-motion y mantiene un aviso sin JavaScript", () => {
    expect(INDEX_HTML).toContain("@media (prefers-reduced-motion: reduce)");
    expect(INDEX_HTML).toContain("<noscript>");
    expect(INDEX_HTML).toMatch(/<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  });

  it("el titular del héroe entra sin pasar por opacidad 0 (protege el LCP)", () => {
    const slideKeyframes = GLOBAL_CSS.match(/@keyframes vmHeroSlideUp \{[\s\S]*?\n\}/);
    expect(slideKeyframes).not.toBeNull();
    const block = slideKeyframes![0];
    expect(block).toContain("opacity: 1");
    expect(block).not.toContain("opacity: 0");

    expect(GLOBAL_CSS).toMatch(/\.vm-hero-stagger-2 \{\s*animation: vmHeroSlideUp/);
    // El marco fotográfico tampoco se oculta durante su entrada.
    const frameKeyframes = GLOBAL_CSS.match(/@keyframes vmHeroFrameEnter \{[\s\S]*?\n\}/);
    expect(frameKeyframes).not.toBeNull();
    expect(frameKeyframes![0]).not.toContain("opacity: 0");
  });

  it("define un estado final reutilizable para no reiniciar la entrada del héroe", () => {
    expect(GLOBAL_CSS).toMatch(/\.vm-hero-static \{[\s\S]*animation: none !important;[\s\S]*opacity: 1 !important;/);
  });
});
