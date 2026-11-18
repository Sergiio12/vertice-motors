import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Tier 79 — Sobre cifrado binario (`bin-v1`).
 *
 * El sobre JSON transporta el cifrado AES-256-GCM en base64, lo que añade un 33 % de bytes.
 * El cliente anuncia `X-Vertice-Accept-Binary: 1` y el servidor responde con los bytes
 * cifrados tal cual, dejando IV, marca temporal y codificación en cabeceras. Estas pruebas
 * reproducen el protocolo completo (negociación ECDH → síntesis de la clave de canal →
 * cifrado en el «servidor» de prueba) y comprueban tanto el camino feliz como los rechazos
 * de seguridad.
 */

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

type Chunk = Uint8Array<ArrayBuffer>;

async function deriveServerKey(
  serverPrivateKey: CryptoKey,
  clientPublicSpkiB64: string,
  channelId: string
): Promise<CryptoKey> {
  const clientPub = await globalThis.crypto.subtle.importKey(
    "spki",
    base64ToBytes(clientPublicSpkiB64).buffer,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const sharedBits = await globalThis.crypto.subtle.deriveBits(
    { name: "ECDH", public: clientPub },
    serverPrivateKey,
    256
  );
  const hkdfBase = await globalThis.crypto.subtle.importKey("raw", sharedBits, "HKDF", false, [
    "deriveKey",
  ]);
  return globalThis.crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new TextEncoder().encode(channelId),
      info: new TextEncoder().encode("vertice-api-channel-v1"),
    },
    hkdfBase,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function rawDeflate(payload: Chunk): Promise<Uint8Array> {
  const source = new ReadableStream<Chunk>({
    start(controller) {
      controller.enqueue(payload);
      controller.close();
    },
  });
  const deflated = source.pipeThrough(
    new CompressionStream("deflate-raw") as unknown as ReadableWritablePair<Chunk, Chunk>
  );
  return new Uint8Array(await new Response(deflated).arrayBuffer());
}

interface Harness {
  requests: Array<{ url: string; headers: Record<string, string> }>;
  /** Cifra `payload` imitando al backend, opcionalmente en formato binario. */
  seal: (
    payload: unknown,
    opts?: { compress?: boolean; binary?: boolean; tamperIv?: boolean; tsDelta?: number }
  ) => Promise<Response>;
}

async function installFetch(): Promise<Harness> {
  const requests: Array<{ url: string; headers: Record<string, string> }> = [];
  let serverKey: CryptoKey | null = null;
  const channelId = "vch-t79";

  const seal: Harness["seal"] = async (payload, opts = {}) => {
    const plain = new TextEncoder().encode(JSON.stringify(payload)) as Chunk;
    const body: Chunk = opts.compress ? ((await rawDeflate(plain)) as Chunk) : plain;
    const ts = Math.floor(Date.now() / 1000) + (opts.tsDelta ?? 0);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
    const aad = new TextEncoder().encode(`RESP:200:/api/v1/catalog/pulse/:${ts}`) as Chunk;
    const ct = new Uint8Array(
      await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, serverKey!, body)
    );
    const encoding = opts.compress ? "deflate" : "";

    if (opts.binary) {
      const headers: Record<string, string> = {
        "Content-Type": "application/octet-stream",
        "X-Vertice-Encrypted": "1",
        "X-Vertice-Sealed-Format": "bin-v1",
        "X-Vertice-Sealed-IV": bytesToBase64(iv),
        "X-Vertice-Sealed-Ts": String(ts),
      };
      if (opts.tamperIv) {
        headers["X-Vertice-Sealed-IV"] = bytesToBase64(
          (() => {
            const copy = new Uint8Array(iv);
            copy[0] ^= 0xff;
            return copy;
          })()
        );
      }
      if (encoding) headers["X-Vertice-Sealed-Encoding"] = encoding;
      return new Response(ct, { status: 200, headers });
    }

    const envelope: Record<string, unknown> = {
      v: 1,
      alg: "A256GCM",
      iv: bytesToBase64(iv),
      ts,
      ct: bytesToBase64(ct),
    };
    if (encoding) envelope.z = encoding;
    return new Response(JSON.stringify(envelope), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-Vertice-Encrypted": "1" },
    });
  };

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = (init?.headers ?? {}) as Record<string, string>;
      requests.push({ url, headers });

      if (url.includes("/api/v1/auth/csrf/")) {
        return new Response(JSON.stringify({ csrfToken: "csrf-t79" }), { status: 200 });
      }
      if (url.includes("/api/v1/security/channel/handshake/")) {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
        const pair = await globalThis.crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
          "deriveBits",
        ]);
        const spki = await globalThis.crypto.subtle.exportKey("spki", pair.publicKey);
        serverKey = await deriveServerKey(pair.privateKey, parsed.clientPublicKeySpkiB64, channelId);
        return new Response(
          JSON.stringify({
            channelId,
            serverPublicKeySpkiB64: bytesToBase64(new Uint8Array(spki)),
            expiresInSeconds: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    })
  );

  return { requests, seal };
}

function binaryReply(
  harness: Harness,
  payload: unknown,
  opts: Parameters<Harness["seal"]>[1] = {},
  patched?: (url: string) => Promise<Response | null>
) {
  const fetchMock = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
  fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    harness.requests.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const custom = patched ? await patched(url) : null;
    if (custom) return custom;
    if (url.includes("/api/v1/catalog/pulse/")) {
      return await harness.seal(payload, { binary: true, ...opts });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

/**
 * Prepara un cliente con canal ya negociado y el «servidor» devolviendo sobres binarios.
 * El calentamiento es necesario porque la clave de canal se deriva en el handshake real
 * simulado, y la caché de lectura en memoria (15 s) devolvería la respuesta anterior.
 */
async function setupBinary(
  payload: unknown,
  opts: Parameters<Harness["seal"]>[1] = {}
): Promise<{ mod: typeof import("../api/client"); harness: Harness }> {
  const mod = await import("../api/client");
  mod.resetCryptoChannelForTests();
  const harness = await installFetch();
  await mod.apiRequest("/api/v1/catalog/pulse/"); // negocia canal y «calienta» el cliente
  binaryReply(harness, payload, opts);
  mod.clearApiMemoryCache();
  return { mod, harness };
}

describe("Tier 79 — Sobre cifrado binario", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("anuncia la capacidad y descifra el sobre binario comprimido", async () => {
    const { mod, harness } = await setupBinary(
      { published_total: 27, message: "pulso del catálogo" },
      { compress: true }
    );

    const sealed = (await mod.apiRequest("/api/v1/catalog/pulse/")) as {
      published_total: number;
      message: string;
    };
    expect(sealed.published_total).toBe(27);
    expect(sealed.message).toBe("pulso del catálogo");

    const pulse = harness.requests.filter((r) => r.url.includes("/api/v1/catalog/pulse/"));
    expect(pulse.length).toBeGreaterThanOrEqual(2);
    for (const request of pulse) {
      expect(request.headers["X-Vertice-Accept-Binary"]).toBe("1");
      expect(request.headers["X-Vertice-Accept-Encrypted"]).toBe("1");
      expect(request.headers["X-Vertice-Accept-Compressed"]).toBe("1");
    }
  });

  it("descifra el sobre binario sin comprimir", async () => {
    const { mod } = await setupBinary({ published_total: 5 }, { compress: false });
    const sealed = (await mod.apiRequest("/api/v1/catalog/pulse/")) as { published_total: number };
    expect(sealed.published_total).toBe(5);
  });

  it("mantiene el sobre JSON cuando el servidor no aplica el formato binario", async () => {
    const { mod } = await setupBinary({ published_total: 9 }, { binary: false, compress: true });
    const sealed = (await mod.apiRequest("/api/v1/catalog/pulse/")) as { published_total: number };
    expect(sealed.published_total).toBe(9);
  });

  it("no anuncia el formato binario si el navegador no puede descomprimir", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const mod = await import("../api/client");
    mod.resetCryptoChannelForTests();
    const harness = await installFetch();

    await mod.apiRequest("/api/v1/catalog/pulse/");
    const pulse = harness.requests.find((r) => r.url.includes("/api/v1/catalog/pulse/") || r.url.includes("/security/channel/handshake/"));
    expect(pulse).toBeTruthy();
    for (const request of harness.requests) {
      expect(request.headers["X-Vertice-Accept-Binary"]).toBeUndefined();
    }
  });

  it("rechaza un IV manipulado: la etiqueta AES-256-GCM no valida", async () => {
    const { mod } = await setupBinary({ published_total: 27 }, { compress: true, tamperIv: true });

    await expect(mod.apiRequest("/api/v1/catalog/pulse/")).rejects.toMatchObject({
      status: 502,
      code: "response_correlation_mismatch",
    });
  });

  it("rechaza un sobre binario con marca temporal fuera de la ventana anti-replay", async () => {
    const { mod } = await setupBinary({ published_total: 27 }, { compress: true, tsDelta: -600 });

    await expect(mod.apiRequest("/api/v1/catalog/pulse/")).rejects.toMatchObject({
      status: 502,
      code: "response_replay_expired",
    });
  });

  it("rechaza un sobre binario incompleto en lugar de interpretarlo como JSON", async () => {
    const mod = await import("../api/client");
    mod.resetCryptoChannelForTests();
    const harness = await installFetch();
    await mod.apiRequest("/api/v1/catalog/pulse/"); // negocia el canal
    binaryReply(harness, { published_total: 1 }, {}, async (url) =>
      url.includes("/api/v1/catalog/pulse/")
        ? new Response(new Uint8Array([1, 2, 3]), {
            status: 200,
            headers: {
              "Content-Type": "application/octet-stream",
              "X-Vertice-Encrypted": "1",
              "X-Vertice-Sealed-Format": "bin-v1",
            },
          })
        : null
    );
    mod.clearApiMemoryCache();

    await expect(mod.apiRequest("/api/v1/catalog/pulse/")).rejects.toMatchObject({
      status: 502,
      code: "malformed_envelope",
    });
  });
});
