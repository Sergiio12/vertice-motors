/**
 * Precarga predictiva de rutas.
 *
 * La portada se sirve en el paquete inicial y las rutas pesadas (catálogo, ficha de vehículo,
 * comparador…) se cargan bajo demanda. Cuando el usuario muestra intención real de navegar
 * —pasa el puntero por una tarjeta, la enfoca con el teclado o la toca en el móvil— descargamos
 * por adelantado el fragmento de código de esa pantalla para que el salto sea inmediato.
 *
 * Reglas de prudencia:
 *  - Cada fragmento se pide una sola vez (se deduplica en `started`).
 *  - Se respeta el ahorro de datos y las conexiones lentas (`saveData`, `2g`/`slow-2g`).
 *  - Las precargas en segundo plano esperan a que el navegador esté ocioso.
 *  - Un fallo de red nunca rompe la navegación: simplemente se intentará de nuevo al pulsar.
 */

import { apiRequest } from "../api/client";

export type PrefetchableRoute =
  | "catalog"
  | "vehicle"
  | "compare"
  | "auth"
  | "account"
  | "help"
  | "content";

const LOADERS: Record<PrefetchableRoute, () => Promise<unknown>> = {
  catalog: () => import("../pages/CatalogPage"),
  vehicle: () => import("../pages/VehicleDetailPage"),
  compare: () => import("../pages/ComparePage"),
  auth: () => import("../pages/AuthPage"),
  account: () => import("../pages/AccountPortalPage"),
  help: () => import("../pages/HelpManualPage"),
  content: () => import("../pages/PublicContentPage"),
};

const started = new Set<PrefetchableRoute>();

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

function networkAllowsPrefetch(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!connection) return true;
  if (connection.saveData) return false;
  return !/^(slow-)?2g$/.test(connection.effectiveType ?? "");
}

/** Descarga el fragmento de la ruta indicada (idempotente y silenciosa ante errores). */
export function prefetchRoute(route: PrefetchableRoute): void {
  if (typeof window === "undefined" || started.has(route)) return;
  if (!networkAllowsPrefetch()) return;
  started.add(route);
  void LOADERS[route]().catch(() => {
    started.delete(route);
  });
}

/** Prepara las rutas más probables cuando el navegador queda libre. */
export function prefetchLikelyRoutes(): void {
  if (typeof window === "undefined") return;
  // Solo el catálogo: es el destino más probable desde la portada y su fragmento es pequeño.
  // La ficha de un vehículo (48 kB) se reserva para la intención explícita sobre una tarjeta,
  // de modo que quien no llega a abrirla no paga esos bytes.
  const run = () => {
    prefetchRoute("catalog");
  };
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(run, { timeout: 2500 });
  } else {
    window.setTimeout(run, 1800);
  }
}

/** Solo para pruebas: permite volver a precargar una ruta ya solicitada. */
export function resetPrefetchStateForTests(): void {
  started.clear();
}

/** Traduce un enlace interno a la ruta precargable correspondiente (o `null`). */
export function routeForHref(href: string): PrefetchableRoute | null {
  const path = (href.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  if (path === "/catalogo") return "catalog";
  if (path === "/comparar") return "compare";
  if (path === "/acceso") return "auth";
  if (path === "/mi-cuenta") return "account";
  if (path === "/ayuda") return "help";
  if (path.startsWith("/vehiculo/")) return "vehicle";
  if (path.startsWith("/p/") || path.startsWith("/pagina/")) return "content";
  return null;
}

const prefetchedDetails = new Set<string>();

/**
 * Anticipa la ficha de un vehículo concreto: descarga su fragmento de código **y** sus datos,
 * que quedan en la caché de lectura en memoria, de forma que al pulsar la tarjeta la ficha
 * aparece sin esperar a la red. Se ejecuta solo ante intención real del usuario.
 */
export async function prefetchVehicleDetail(slug: string): Promise<void> {
  if (typeof window === "undefined" || !slug) return;
  prefetchRoute("vehicle");
  if (prefetchedDetails.has(slug) || !networkAllowsPrefetch()) return;
  prefetchedDetails.add(slug);
  try {
    await apiRequest<unknown>(`/api/v1/catalog/listings/${encodeURIComponent(slug)}/`);
  } catch {
    prefetchedDetails.delete(slug);
  }
}

/** Solo para pruebas. */
export function resetVehicleDetailPrefetchForTests(): void {
  prefetchedDetails.clear();
}
