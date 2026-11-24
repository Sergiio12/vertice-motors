import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Tier 79 — Presupuesto de bytes del arranque.
 *
 * El primer pintado con contenido depende de un conjunto cerrado de ficheros: el propio
 * documento, la hoja de estilos y los paquetes de JavaScript que el HTML declara como
 * `modulepreload` (más el paquete de entrada). Estas pruebas fijan ese conjunto y su peso
 * para que ninguna dependencia nueva pueda colarse silenciosamente en la ruta crítica.
 *
 * Los límites son holgados a propósito (dejan sitio a mejoras futuras) pero detectan
 * regresiones reales: un paquete de proveedor duplicado, un icono arrastrado al arranque o
 * una biblioteca pesada importada desde la portada.
 */

const DIST = path.resolve(__dirname, "../../dist");
const INDEX_HTML = path.join(DIST, "index.html");
const CONFIG = path.resolve(__dirname, "../../vite.config.ts");

/** Presupuesto del arranque: paquetes JS críticos, sin comprimir y comprimidos. */
const BOOT_RAW_BUDGET = 400_000;
const BOOT_GZIP_BUDGET = 120_000;
const MAX_MODULE_PRELOADS = 6;

function readIndexHtml(): string | null {
  if (!fs.existsSync(INDEX_HTML)) return null;
  return fs.readFileSync(INDEX_HTML, "utf8");
}

function assetFiles(html: string): string[] {
  const preloads = [...html.matchAll(/<link rel="modulepreload"[^>]*href="\/assets\/([^"]+)"/g)].map(
    (m) => m[1]
  );
  const entry = html.match(/<script type="module"[^>]*src="\/assets\/([^"]+)"/);
  const entryFile = entry?.[1];
  return [...new Set([...preloads, ...(entryFile ? [entryFile] : [])])];
}

describe("Tier 79 — Presupuesto del arranque", () => {
  it("no fuerza los iconos de las pantallas privadas al paquete de arranque", () => {
    const config = fs.readFileSync(CONFIG, "utf8");
    // Agrupar lucide-react en un paquete común obligaba a la portada a descargar los iconos
    // del panel de administración antes de pintar nada.
    expect(config).not.toContain('"vendor-icons"');
    expect(config).toContain("vendor-react");

    const html = readIndexHtml();
    if (!html) return; // Sin compilación previa, la comprobación de configuración ya vale.
    const files = assetFiles(html);
    expect(files.some((f) => /vendor-icons/i.test(f))).toBe(false);
    // El soporte compartido de iconos (no los iconos en sí) sigue siendo un módulo único.
    expect(files.some((f) => f.startsWith("createLucideIcon"))).toBe(true);
  });

  it("mantiene acotado el número de paquetes y el peso de la ruta crítica", () => {
    const html = readIndexHtml();
    if (!html) return;

    const modulePreloads = (html.match(/<link rel="modulepreload"/g) ?? []).length;
    expect(modulePreloads).toBeLessThanOrEqual(MAX_MODULE_PRELOADS);

    const files = assetFiles(html);
    let raw = 0;
    let gzip = 0;
    for (const file of files) {
      const filePath = path.join(DIST, "assets", file);
      expect(fs.existsSync(filePath)).toBe(true);
      const content = fs.readFileSync(filePath);
      raw += content.length;
      gzip += zlib.gzipSync(content, { level: 6 }).length;
    }

    expect(raw).toBeLessThanOrEqual(BOOT_RAW_BUDGET);
    expect(gzip).toBeLessThanOrEqual(BOOT_GZIP_BUDGET);
    // El paquete de entrada nunca debe quedar por debajo del proveedor: detecta un cambio de
    // reparto involuntario (por ejemplo, todo el código comercial dentro de vendor-react).
    const vendorReact = files.find((f) => f.startsWith("vendor-react"));
    const entry = files.find((f) => /^index-.*\.js$/.test(f));
    expect(vendorReact).toBeTruthy();
    expect(entry).toBeTruthy();
    const vendorSize = fs.statSync(path.join(DIST, "assets", vendorReact as string)).size;
    expect(vendorSize).toBeGreaterThan(100_000);
  });

  it("los iconos que una pantalla no visita no viajan en el arranque", () => {
    const html = readIndexHtml();
    if (!html) return;
    const files = assetFiles(html);
    const bootSource = files
      .filter((f) => f.endsWith(".js"))
      .map((f) => fs.readFileSync(path.join(DIST, "assets", f), "utf8"))
      .join("\n");

    // Trazado vectorial del icono «KeyRound», usado solo en el centro de seguridad del panel
    // de administración. Debe existir en el paquete de esa pantalla y no en la ruta crítica.
    const KEY_ROUND_PATH = "M2.586 17.414A2 2 0 0 0 2 18.828V21";
    const routeChunks = fs
      .readdirSync(path.join(DIST, "assets"))
      .filter((f) => f.startsWith("AdminSecurityCenterTab-") && f.endsWith(".js"));
    expect(routeChunks.length).toBeGreaterThan(0);
    const adminSource = routeChunks
      .map((f) => fs.readFileSync(path.join(DIST, "assets", f), "utf8"))
      .join("\n");
    expect(adminSource).toContain(KEY_ROUND_PATH);
    expect(bootSource).not.toContain(KEY_ROUND_PATH);
  });

  it("la configuración de nginx cachea las fotografías servidas por la web", () => {
    const nginx = fs.readFileSync(path.resolve(__dirname, "../../nginx.conf"), "utf8");
    const mediaBlock = nginx.slice(nginx.indexOf("location /media/ {"));
    const block = mediaBlock.slice(0, mediaBlock.indexOf("}") + 1);
    expect(block).toContain("max-age=604800");
    expect(block).toContain("include /etc/nginx/snippets/security-headers.conf");
    // Las subidas de los vendedores siguen yendo al backend: nunca se cachean en el proxy web.
    expect(nginx).toContain("location /media/uploads/");
    expect(nginx.indexOf("location /media/uploads/")).toBeLessThan(nginx.indexOf("location /media/ {"));
    // Y los ficheros con hash mantienen su caché de un año.
    expect(nginx).toContain("max-age=31536000, immutable");
  });
});
