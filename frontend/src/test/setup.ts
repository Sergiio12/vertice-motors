import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

/**
 * Tiempos de espera holgados de forma global.
 *
 * La suite completa ejecuta 80 archivos en paralelo (más de 250 pruebas) y cada uno monta
 * páginas completas con React 19. Con los 1000 ms por defecto de Testing Library, una prueba
 * correcta podía agotar el plazo solo por contención de CPU y fallar de forma intermitente
 * (ocurrió en las suites de los tiers 22 y 51). Al ampliar el margen, los fallos que queden
 * son reales y no ruido de planificación.
 */
configure({ asyncUtilTimeout: 8000 });

HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
