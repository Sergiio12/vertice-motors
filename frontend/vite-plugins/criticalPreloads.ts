/**
 * Precarga de los recursos críticos del primer pintado.
 *
 * La fotografía del héroe y las dos tipografías del tema solo se descubren cuando el
 * navegador ha descargado y analizado el CSS y el paquete de la aplicación, así que su
 * descarga empieza tarde. Insertar `<link rel="preload">` en el HTML permite arrancar esas
 * descargas en paralelo al JavaScript.
 *
 * Reglas aplicadas (GoogleChrome/modern-web-guidance):
 * - Como máximo dos imágenes y tres tipografías precargadas, para no repartir el ancho de
 *   banda entre recursos secundarios.
 * - `fetchpriority="high"` solo en la imagen candidata a LCP.
 * - Las tipografías siempre con `crossorigin` (aunque sean del mismo origen), o el navegador
 *   descarga el fichero dos veces.
 * - Nada de `importance` (obsoleto) ni de `fetchpriority="auto"` (se omite).
 */

/** Fotografía de cabecera por defecto del escaparate y sus variantes WebP generadas. */
export const HERO_IMAGE_BASE = "/media/vehicles/porsche-911-gt";
export const HERO_IMAGE_WIDTHS = [160, 560, 760, 1100] as const;

/** Debe coincidir con el atributo `sizes` del héroe en `HomePage`. */
export const HERO_IMAGE_SIZES = "(max-width: 720px) 96vw, (max-width: 1180px) 52vw, 640px";

/** Tipografías del tema que aparecen en el primer pintado: titular y texto de lectura. */
export const CRITICAL_FONTS = [
  "sora-latin-700-normal",
  "manrope-latin-400-normal",
] as const;

export interface PreloadOptions {
  /** Permite desactivar la precarga (p. ej. si se publica una fotografía de cabecera propia). */
  enabled?: boolean;
  heroImageBase?: string;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

/** Construye el `<link>` de la imagen del héroe respetando las variantes y `sizes`. */
export function heroPreloadTag(base: string = HERO_IMAGE_BASE): string {
  const srcSet = HERO_IMAGE_WIDTHS.map((w) => `${base}-${w}.webp ${w}w`).join(", ");
  return (
    `<link rel="preload" as="image" type="image/webp" fetchpriority="high"` +
    ` imagesrcset="${escapeAttribute(srcSet)}"` +
    ` imagesizes="${escapeAttribute(HERO_IMAGE_SIZES)}">`
  );
}

/** Nombre del fichero con hash que Vite emitió para una tipografía concreta. */
export function findFontAsset(bundleFiles: readonly string[], fontStem: string): string | null {
  const match = bundleFiles.find(
    (file) => file.includes(fontStem) && file.endsWith(".woff2") && !file.includes("/dev/")
  );
  return match ?? null;
}

/**
 * Inserta las etiquetas de precarga en el `<head>`. Función pura (recibe el HTML y la lista
 * real de ficheros emitidos) para poder probarla sin ejecutar una compilación.
 */
export function injectCriticalPreloads(
  html: string,
  bundleFiles: readonly string[],
  options: PreloadOptions = {}
): string {
  const { enabled = true, heroImageBase = HERO_IMAGE_BASE } = options;
  if (!enabled) return html;

  const tags: string[] = [heroPreloadTag(heroImageBase)];

  for (const stem of CRITICAL_FONTS) {
    const asset = findFontAsset(bundleFiles, stem);
    if (!asset) continue; // Sin el fichero emitido no se precarga nada (nunca un enlace roto).
    const url = asset.startsWith("/") ? asset : `/${asset}`;
    // `crossorigin`: obligatorio en tipografías incluso mismo origen.
    tags.push(`<link rel="preload" as="font" type="font/woff2" crossorigin href="${escapeAttribute(url)}">`);
  }

  let output = html;
  for (const tag of tags) {
    // Idempotente: si el HTML ya trae exactamente esa precarga no se duplica.
    if (output.includes(tag)) continue;
    output = output.replace("</head>", `  ${tag}\n  </head>`);
  }
  return output;
}

/** Envoltorio mínimo de Vite: aplica la inyección al HTML final de la compilación. */
export function criticalPreloadsPlugin() {
  let bundleFiles: string[] = [];
  return {
    name: "vertice-critical-preloads",
    apply: "build" as const,
    generateBundle(_options: unknown, bundle: Record<string, unknown>) {
      bundleFiles = Object.keys(bundle);
    },
    transformIndexHtml: {
      order: "post" as const,
      handler(html: string) {
        return injectCriticalPreloads(html, bundleFiles, {
          enabled: process.env.VITE_CRITICAL_PRELOADS !== "off",
          heroImageBase: process.env.VITE_HERO_IMAGE_BASE || HERO_IMAGE_BASE,
        });
      },
    },
  };
}
