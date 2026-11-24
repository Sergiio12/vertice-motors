import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { apiRequest, warmCryptoChannel, resetCryptoChannelForTests } from "../api/client";

/**
 * Tier 72 — Arranque del canal cifrado en paralelo y una sola descarga del escaparate.
 *
 * Antes, la negociación ECDH P-256 se pagaba entera dentro de la primera consulta y la
 * portada pedía `/catalog/home-curated/` dos veces (al montar y al confirmarse la
 * configuración pública). Ahora el canal se precalienta al arrancar y la segunda
 * petición se resuelve con la caché en memoria.
 */

const HANDSHAKE = "/api/v1/security/channel/handshake/";
const CURATED = "/api/v1/catalog/home-curated/";

interface FetchCall {
  url: string;
  method: string;
}

const calls: FetchCall[] = [];

/** Espera activa (máx. 1 s) hasta que se cumpla la condición: independiente del orden de microtareas. */
async function waitFor(condition: () => boolean, timeoutMs = 1000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (condition()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return condition();
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(payload)).buffer,
  } as unknown as Response;
}

describe("Tier 72 — Canal cifrado precalentado y escaparate descargado una sola vez", () => {
  beforeEach(() => {
    calls.length = 0;
    resetCryptoChannelForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === "string" ? input : String(input);
        calls.push({ url, method: init?.method ?? "GET" });
        if (url.includes("/security/channel/handshake/")) {
          // Sin canal real en el entorno de pruebas: el cliente cae al modo sin cifrar.
          return jsonResponse({ detail: "no disponible" }, 503);
        }
        if (url.includes("/catalog/home-curated/")) {
          return jsonResponse({ featured_vehicles: [], summary: { published_total: 0 } });
        }
        return jsonResponse({});
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("warmCryptoChannel lanza la negociación sin esperar a ninguna consulta de datos", async () => {
    // Sin WebCrypto disponible, el cliente degrada sin lanzar peticiones.
    const hasSubtle = Boolean(globalThis.crypto?.subtle);
    warmCryptoChannel();
    const started = await waitFor(() => calls.some((c) => c.url.includes(HANDSHAKE)));
    expect(started).toBe(hasSubtle);
  });

  it("no negocia el canal dos veces aunque se precaliente y luego se consulte", async () => {
    warmCryptoChannel();
    await waitFor(() => calls.some((c) => c.url.includes(HANDSHAKE)));
    await apiRequest(CURATED).catch(() => null);
    const handshakes = calls.filter((c) => c.url.includes(HANDSHAKE));
    expect(handshakes.length).toBeLessThanOrEqual(1);
  });

  it("la portada descarga el escaparate curado una única vez dentro de la ventana de caché", async () => {
    await apiRequest(CURATED);
    await apiRequest(CURATED);
    expect(calls.filter((c) => c.url.includes(CURATED)).length).toBe(1);
  });

  it("cualquier escritura invalida la caché y vuelve a pedir datos frescos", async () => {
    await apiRequest(CURATED);
    await apiRequest("/api/v1/favorites/", { method: "POST", body: { listing_public_id: "x" } }).catch(
      () => null
    );
    await apiRequest(CURATED);
    expect(calls.filter((c) => c.url.includes(CURATED)).length).toBe(2);
  });
});
