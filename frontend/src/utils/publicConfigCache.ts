import publicDefaults from "../config/publicDefaults.json";
import type { PublicConfigPayload } from "../types/domain";

/**
 * Estado inicial de la configuración pública.
 *
 * Se genera desde `apps/platform_config/defaults.py` con
 * `scripts/export_public_defaults.py`, así que el primer pintado usa exactamente
 * los mismos textos, tipografías y secciones visibles que devolverá la API. Sin
 * esta paridad, la página se repintaba al llegar la configuración (título del
 * héroe, familia tipográfica y secciones que aparecían o desaparecían).
 */
export const PUBLIC_CONFIG_DEFAULTS = publicDefaults as unknown as PublicConfigPayload;

/** Clave de la instantánea local de la última configuración pública publicada. */
export const PUBLIC_CONFIG_CACHE_KEY = "vm.public-config.v1";

/** Se incrementa cuando cambia la forma del payload cacheado. */
const PUBLIC_CONFIG_CACHE_SCHEMA = 1;

type CachedEnvelope = {
  schema: number;
  savedAt: number;
  payload: PublicConfigPayload;
};

function getStorage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Valida de forma estricta que un objeto pueda usarse como configuración
 * pública. Cualquier instantánea manipulada o incompleta se descarta y se
 * vuelve a los valores por defecto generados desde el backend.
 */
export function isPublicConfigPayload(value: unknown): value is PublicConfigPayload {
  if (!isRecord(value)) return false;
  if (typeof value.version !== "number" || !Number.isFinite(value.version)) return false;
  if (value.isPreview !== false) return false;
  const sections = value.sections;
  if (!isRecord(sections)) return false;
  const visual = sections.visual_identity;
  if (!isRecord(visual)) return false;
  for (const key of ["font_display", "font_body", "font_mono", "bg_primary", "text_primary"]) {
    if (typeof visual[key] !== "string" || !(visual[key] as string).trim()) return false;
  }
  return isRecord(sections.homepage) && isRecord(sections.content_pages);
}

/**
 * Devuelve la última configuración publicada guardada en este navegador.
 *
 * Solo se cachean respuestas publicadas (`isPreview === false`): las vistas
 * previas del panel de administración nunca se persisten. No se guarda ningún
 * dato de sesión ni token, únicamente contenido público que ya viaja en la API.
 */
export function readCachedPublicConfig(storage: Storage | null = getStorage()): PublicConfigPayload | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PUBLIC_CONFIG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEnvelope | null;
    if (!isRecord(parsed) || parsed.schema !== PUBLIC_CONFIG_CACHE_SCHEMA) return null;
    const payload = parsed.payload;
    if (!isPublicConfigPayload(payload)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Guarda la configuración publicada para que la siguiente visita pinte ya el tema real. */
export function cachePublicConfig(
  payload: PublicConfigPayload | null | undefined,
  storage: Storage | null = getStorage()
): boolean {
  if (!storage) return false;
  if (!isPublicConfigPayload(payload)) {
    // Una instantánea inválida (vista previa, forma antigua o manipulación) se descarta.
    clearCachedPublicConfig(storage);
    return false;
  }
  try {
    const envelope: CachedEnvelope = {
      schema: PUBLIC_CONFIG_CACHE_SCHEMA,
      savedAt: Date.now(),
      payload,
    };
    storage.setItem(PUBLIC_CONFIG_CACHE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/**
 * Compara dos configuraciones públicas para evitar repintados innecesarios
 * cuando la API devuelve exactamente el mismo contenido que ya está aplicado.
 */
export function isSamePublicConfig(a: PublicConfigPayload, b: PublicConfigPayload): boolean {
  return (
    a.version === b.version &&
    a.isPreview === b.isPreview &&
    JSON.stringify(a.sections) === JSON.stringify(b.sections)
  );
}

/** Elimina la instantánea local (cierre de sesión de administración, cambios de versión...). */
export function clearCachedPublicConfig(storage: Storage | null = getStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(PUBLIC_CONFIG_CACHE_KEY);
  } catch {
    // Almacenamiento restringido: se ignora.
  }
}
