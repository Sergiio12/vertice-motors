/**
 * Tipografías opcionales bajo demanda.
 *
 * La plataforma se sirve por defecto con **Sora** (títulos), **Manrope** (texto) e
 * **IBM Plex Mono** (cifras), que viajan siempre en el paquete principal porque se usan en la
 * primera pantalla. Las familias alternativas que el administrador puede elegir en el centro de
 * configuración (Outfit, DM Sans, Plus Jakarta Sans, Inter, JetBrains Mono) **no se descargan
 * nunca** hasta que la configuración activa las pide: cada familia se importa dinámicamente una
 * sola vez y el navegador solo baja los ficheros que realmente utiliza.
 *
 * Este módulo evita además que una familia elegida en administración acabe en una fuente del
 * sistema por no estar empaquetada.
 */

type FamilyLoader = () => Promise<unknown>;

const LOADERS: Record<string, FamilyLoader> = {
  outfit: () => import("@fontsource/outfit/latin-600.css").then(() => import("@fontsource/outfit/latin-700.css")),
  "dm sans": () =>
    Promise.all([
      import("@fontsource/dm-sans/latin-400.css"),
      import("@fontsource/dm-sans/latin-500.css"),
      import("@fontsource/dm-sans/latin-600.css"),
    ]),
  "plus jakarta sans": () =>
    Promise.all([
      import("@fontsource/plus-jakarta-sans/latin-400.css"),
      import("@fontsource/plus-jakarta-sans/latin-600.css"),
      import("@fontsource/plus-jakarta-sans/latin-700.css"),
    ]),
  inter: () =>
    Promise.all([
      import("@fontsource/inter/latin-400.css"),
      import("@fontsource/inter/latin-500.css"),
      import("@fontsource/inter/latin-600.css"),
      import("@fontsource/inter/latin-700.css"),
    ]),
  "jetbrains mono": () =>
    Promise.all([
      import("@fontsource/jetbrains-mono/latin-400.css"),
      import("@fontsource/jetbrains-mono/latin-600.css"),
    ]),
};

const requested = new Set<string>();

function normalize(family: string | undefined | null): string {
  return (family ?? "").trim().toLowerCase();
}

/** Familias empaquetadas que pueden pedirse bajo demanda (en minúsculas). */
export const OPTIONAL_FONTS: readonly string[] = Object.keys(LOADERS);

/**
 * Descarga (una sola vez) las tipografías opcionales indicadas. Las familias del paquete
 * principal o desconocidas se ignoran sin lanzar errores.
 */
export function ensureOptionalFonts(families: ReadonlyArray<string | undefined | null>): void {
  if (typeof window === "undefined") return;
  for (const raw of families) {
    const family = normalize(raw);
    if (!family || requested.has(family)) continue;
    const loader = LOADERS[family];
    if (!loader) continue;
    requested.add(family);
    void loader().catch(() => {
      // Si falla la red se reintentará en la próxima carga de configuración.
      requested.delete(family);
    });
  }
}

/** Solo para pruebas: permite volver a solicitar una familia ya pedida. */
export function resetOptionalFontsForTests(): void {
  requested.clear();
}
