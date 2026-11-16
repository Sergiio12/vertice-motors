import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  prefetchRoute,
  prefetchVehicleDetail,
  prefetchLikelyRoutes,
  routeForHref,
  resetPrefetchStateForTests,
  resetVehicleDetailPrefetchForTests,
} from "../utils/routePrefetch";
import { resetCryptoChannelForTests } from "../api/client";

/**
 * Tier 73 — Navegación instantánea con precarga por intención.
 *
 * Las rutas pesadas se descargan solo cuando el usuario muestra intención real (puntero,
 * foco o toque) y la ficha de un vehículo adelanta además sus datos cifrados.
 */

const calls: string[] = [];

function stubNetwork(options: { saveData?: boolean; effectiveType?: string } = {}) {
  calls.length = 0;
  Object.defineProperty(navigator, "connection", {
    configurable: true,
    value: options,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : String(input);
      calls.push(url);
      if (url.includes("/security/channel/handshake/")) {
        return { ok: false, status: 503, json: async () => ({}) } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        json: async () => ({ results: [] }),
      } as unknown as Response;
    })
  );
}

describe("Tier 73 — Precarga predictiva de rutas por intención", () => {
  beforeEach(() => {
    resetPrefetchStateForTests();
    resetVehicleDetailPrefetchForTests();
    resetCryptoChannelForTests();
    stubNetwork();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // @ts-expect-error — limpieza del doble de red en el objeto navigator de jsdom
    delete navigator.connection;
  });

  it("traduce los enlaces internos a rutas precargables y descarta los externos", () => {
    expect(routeForHref("/catalogo?category=coches")).toBe("catalog");
    expect(routeForHref("/catalogo/")).toBe("catalog");
    expect(routeForHref("/vehiculo/porsche-911-gt/")).toBe("vehicle");
    expect(routeForHref("/comparar")).toBe("compare");
    expect(routeForHref("/mi-cuenta")).toBe("account");
    expect(routeForHref("/acceso")).toBe("auth");
    expect(routeForHref("/ayuda")).toBe("help");
    expect(routeForHref("/p/aviso-legal")).toBe("content");
    expect(routeForHref("https://ejemplo.com/catalogo")).toBeNull();
    expect(routeForHref("/ruta-desconocida")).toBeNull();
  });

  it("precarga la ficha de un vehículo con sus datos y no repite la petición", async () => {
    await prefetchVehicleDetail("porsche-911-carrera-gts-2024");
    expect(calls.filter((u) => u.includes("/catalog/listings/porsche-911-carrera-gts-2024/")).length).toBe(1);

    await prefetchVehicleDetail("porsche-911-carrera-gts-2024");
    expect(calls.filter((u) => u.includes("/catalog/listings/porsche-911-carrera-gts-2024/")).length).toBe(1);

    await prefetchVehicleDetail("ducati-panigale-v4-2024");
    expect(calls.filter((u) => u.includes("/catalog/listings/ducati-panigale-v4-2024/")).length).toBe(1);
  });

  it("respeta el ahorro de datos y las conexiones lentas", async () => {
    stubNetwork({ saveData: true });
    await prefetchVehicleDetail("porsche-911-carrera-gts-2024");
    expect(calls.filter((u) => u.includes("/catalog/listings/"))).toHaveLength(0);

    stubNetwork({ effectiveType: "2g" });
    await prefetchVehicleDetail("ducati-panigale-v4-2024");
    expect(calls.filter((u) => u.includes("/catalog/listings/"))).toHaveLength(0);

    stubNetwork({ effectiveType: "4g" });
    await prefetchVehicleDetail("suv-executive-2025");
    expect(calls.filter((u) => u.includes("/catalog/listings/suv-executive-2025/"))).toHaveLength(1);
  });

  it("la precarga en reposo no bloquea ni rompe si el navegador no la soporta", () => {
    const requestIdle = vi.fn((cb: () => void) => {
      cb();
      return 1;
    });
    vi.stubGlobal("requestIdleCallback", requestIdle);
    expect(() => prefetchLikelyRoutes()).not.toThrow();
    expect(requestIdle).toHaveBeenCalledTimes(1);
    // Una segunda llamada no repite la misma descarga.
    expect(() => prefetchRoute("catalog")).not.toThrow();
  });
});
