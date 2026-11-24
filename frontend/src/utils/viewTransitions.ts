import { flushSync } from "react-dom";

/**
 * Transiciones de vista dentro de la misma página (View Transitions API).
 *
 * Al abrir una ficha desde el catálogo, la fotografía de la tarjeta se convierte en la
 * fotografía principal de la ficha en lugar de desaparecer y reaparecer en otro sitio.
 * Es una mejora progresiva: en los navegadores sin soporte (o cuando la persona ha pedido
 * reducir el movimiento) la navegación ocurre igual, sin animación.
 */

/** Nombre compartido entre la tarjeta de origen y la fotografía de la ficha. */
export const VEHICLE_MEDIA_TRANSITION_NAME = "vm-vehicle-media";

/** Clase que marca la tarjeta pulsada como origen del morph. */
export const TRANSITION_SOURCE_CLASS = "vm-vt-source";

/** Identificador del titular de la ficha al que se lleva el foco tras navegar. */
export const VEHICLE_DETAIL_TITLE_ID = "vm-vehicle-detail-title";

/** Tiempo máximo que una tarjeta puede conservar la marca de origen (protección anti-fugas). */
const SOURCE_CLEANUP_MS = 900;

type ViewTransitionLike = {
  finished?: Promise<void>;
  ready?: Promise<void>;
  updateCallbackDone?: Promise<void>;
};

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionLike;
};

let markedSources: HTMLElement[] = [];
let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
let pendingFocusTarget: string | null = null;

function motionQuery(): MediaQueryList | null {
  try {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
    return window.matchMedia("(prefers-reduced-motion: reduce)");
  } catch {
    return null;
  }
}

/** `true` cuando el navegador sabe animar transiciones de vista entre estados del DOM. */
export function supportsViewTransitions(): boolean {
  if (typeof document === "undefined") return false;
  return typeof (document as DocumentWithViewTransition).startViewTransition === "function";
}

/** `true` cuando la persona ha pedido a su sistema reducir las animaciones. */
export function prefersReducedMotion(): boolean {
  return motionQuery()?.matches ?? false;
}

/** Borra la marca de origen de cualquier tarjeta para no dejar nombres duplicados. */
export function clearTransitionSources(): void {
  for (const el of markedSources) {
    el.classList.remove(TRANSITION_SOURCE_CLASS);
  }
  markedSources = [];
  if (cleanupTimer !== null) {
    clearTimeout(cleanupTimer);
    cleanupTimer = null;
  }
}

/**
 * Marca la tarjeta pulsada como origen del morph. Los nombres de transición deben ser
 * únicos: si dos tarjetas compartieran el nombre, el navegador cancelaría la animación.
 */
export function markTransitionSource(element: HTMLElement | null | undefined): boolean {
  clearTransitionSources();
  if (!element) return false;
  element.classList.add(TRANSITION_SOURCE_CLASS);
  markedSources = [element];
  cleanupTimer = setTimeout(clearTransitionSources, SOURCE_CLEANUP_MS);
  return true;
}

/** Registra a qué elemento hay que llevar el foco cuando la nueva vista esté lista. */
export function setPendingFocusTarget(elementId: string | null): void {
  pendingFocusTarget = elementId;
}

/**
 * Devuelve (y consume) el destino de foco pendiente. La nueva vista lo consulta cuando ya
 * tiene contenido: las transiciones de vista no gestionan el foco por sí solas y, si el
 * elemento pulsado desaparece, el teclado se quedaría sin contexto.
 */
export function consumePendingFocusTarget(): string | null {
  const target = pendingFocusTarget;
  pendingFocusTarget = null;
  return target;
}

/**
 * Ejecuta una actualización del DOM envuelta en una transición de vista cuando es posible.
 *
 * - Sin soporte de la API: ejecuta la actualización directamente.
 * - Con `prefers-reduced-motion: reduce`: ejecuta la actualización directamente, sin animar.
 * - `flushSync` fuerza a React a confirmar el nuevo árbol dentro del callback, que es lo que
 *   el navegador fotografía; sin él, la captura «después» llegaría antes del repintado.
 */
export function runViewTransition(update: () => void): ViewTransitionLike | null {
  if (!update) return null;

  if (!supportsViewTransitions() || prefersReducedMotion()) {
    update();
    return null;
  }

  const start = (document as DocumentWithViewTransition).startViewTransition;
  if (!start) {
    update();
    return null;
  }

  try {
    const transition = start.call(document, () => {
      flushSync(update);
    });
    const settle = () => clearTransitionSources();
    void Promise.resolve(transition?.finished).then(settle, settle);
    return transition;
  } catch {
    // Cualquier fallo de la API (p. ej. una transición ya en curso) no debe bloquear la
    // navegación: se aplica el cambio de inmediato.
    update();
    clearTransitionSources();
    return null;
  }
}
