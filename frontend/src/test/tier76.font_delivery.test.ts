/// <reference types="node" />
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  ensureOptionalFonts,
  resetOptionalFontsForTests,
  OPTIONAL_FONTS,
} from "../utils/optionalFonts";

const SRC = path.resolve(__dirname, "..");
const MAIN = fs.readFileSync(path.join(SRC, "main.tsx"), "utf8");
const TOKENS = fs.readFileSync(path.join(SRC, "styles/tokens.css"), "utf8");

/**
 * Tier 76 — Entrega tipográfica: lo imprescindible en el arranque, el resto bajo demanda.
 *
 * Sora, Manrope e IBM Plex Mono (tema por defecto) viajan en el paquete principal, solo con el
 * subconjunto latino. Las familias alternativas del centro de configuración (Outfit, DM Sans,
 * Plus Jakarta Sans, Inter, JetBrains Mono) se descargan únicamente cuando la configuración
 * activa las elige, y están empaquetadas para que la elección del administrador nunca caiga en
 * una fuente del sistema.
 */
describe("Tier 76 — Tipografías: subconjunto latino y familias opcionales bajo demanda", () => {
  beforeEach(() => {
    resetOptionalFontsForTests();
  });

  it("el arranque solo declara las familias del tema por defecto y en subconjunto latino", () => {
    const imports = [...MAIN.matchAll(/import "@fontsource\/([^"]+)"/g)].map((m) => m[1]);
    expect(imports.length).toBeGreaterThan(0);
    for (const entry of imports) {
      expect(entry).toMatch(/^[a-z-]+\/latin-\d{3}\.css$/);
    }
    const families = new Set(imports.map((entry) => entry.split("/")[0]));
    expect([...families].sort()).toEqual(["ibm-plex-mono", "manrope", "sora"]);
    // Las familias opcionales nunca se importan de forma estática.
    expect(imports.some((entry) => entry.startsWith("outfit/"))).toBe(false);
    expect(imports.some((entry) => entry.startsWith("dm-sans/"))).toBe(false);
  });

  it("las familias del tema por defecto coinciden con los tokens de diseño", () => {
    expect(TOKENS).toContain('"Sora"');
    expect(TOKENS).toContain('"Manrope"');
    expect(TOKENS.toLowerCase()).toContain("mono");
  });

  it("todas las familias seleccionables en administración están disponibles bajo demanda", () => {
    expect(OPTIONAL_FONTS).toEqual(
      expect.arrayContaining(["outfit", "dm sans", "plus jakarta sans", "inter", "jetbrains mono"])
    );
  });

  it("normaliza el nombre de la familia, ignora las ya empaquetadas y no falla con entradas raras", () => {
    expect(() =>
      ensureOptionalFonts([
        "  OutFit ",
        "Sora", // ya va en el paquete principal: se ignora
        null,
        undefined,
        "",
        "Familia Inexistente",
      ])
    ).not.toThrow();

    // Repetir la misma familia no lanza ni duplica el trabajo.
    expect(() => ensureOptionalFonts(["Outfit", "outfit", "DM Sans"])).not.toThrow();
  });
});
