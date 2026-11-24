import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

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

async function deriveTestServerAesKey(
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
  const hkdfBase = await globalThis.crypto.subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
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

type StreamChunk = Uint8Array<ArrayBuffer>;

async function rawDeflate(payload: StreamChunk): Promise<Uint8Array> {
  const source = new ReadableStream<StreamChunk>({
    start(controller) {
      controller.enqueue(payload);
      controller.close();
    },
  });
  const deflated = source.pipeThrough(
    new CompressionStream("deflate-raw") as unknown as ReadableWritablePair<StreamChunk, StreamChunk>
  );
  return new Uint8Array(await new Response(deflated).arrayBuffer());
}

interface SealedHarness {
  requests: Array<{ url: string; headers: Record<string, string> }>;
  /** Cifra `payload` con el canal negociado; `compress` reproduciendo el backend. */
  seal: (payload: unknown, opts?: { compress?: boolean }) => Promise<Response>;
}

async function installSealedFetch(mod: typeof import("../api/client")): Promise<SealedHarness> {
  const requests: Array<{ url: string; headers: Record<string, string> }> = [];
  let serverKey: CryptoKey | null = null;
  let channelId = "";

  const seal = async (payload: unknown, opts: { compress?: boolean } = {}) => {
    const plain = new TextEncoder().encode(JSON.stringify(payload)) as StreamChunk;
    const body: StreamChunk = opts.compress ? ((await rawDeflate(plain)) as StreamChunk) : plain;
    const ts = Math.floor(Date.now() / 1000);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
    const aad = new TextEncoder().encode(`RESP:200:/api/v1/catalog/pulse/:${ts}`) as StreamChunk;
    const ct = await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      serverKey!,
      body
    );
    const envelope: Record<string, unknown> = {
      v: 1,
      alg: "A256GCM",
      iv: bytesToBase64(iv),
      ts,
      ct: bytesToBase64(new Uint8Array(ct)),
    };
    if (opts.compress) envelope.z = "deflate";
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
        return new Response(JSON.stringify({ csrfToken: "csrf-t69" }), { status: 200 });
      }
      if (url.includes("/api/v1/security/channel/handshake/")) {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as { clientPublicKeySpkiB64: string };
        channelId = "vch-t69";
        const serverPair = await globalThis.crypto.subtle.generateKey(
          { name: "ECDH", namedCurve: "P-256" },
          true,
          ["deriveBits"]
        );
        const spki = await globalThis.crypto.subtle.exportKey("spki", serverPair.publicKey);
        serverKey = await deriveTestServerAesKey(serverPair.privateKey, parsed.clientPublicKeySpkiB64, channelId);
        return new Response(
          JSON.stringify({
            channelId,
            serverPublicKeySpkiB64: bytesToBase64(new Uint8Array(spki)),
            algorithm: "ECDH-P256-HKDF-SHA256-AES256GCM",
            expiresInSeconds: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("/api/v1/catalog/pulse/")) {
        // El backend comprime solo si el cliente lo anuncia.
        return await seal({ published_total: 27, message: "pulso del catálogo" }, {
          compress: headers["X-Vertice-Accept-Compressed"] === "1",
        });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    })
  );

  void mod;
  return { requests, seal };
}

describe("Tier 69 — Sobres sellados comprimidos (DEFLATE + AES-256-GCM)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("anuncia capacidad, descomprime la respuesta y devuelve el JSON íntegro", async () => {
    const mod = await import("../api/client");
    mod.resetCryptoChannelForTests();
    const harness = await installSealedFetch(mod);

    const payload = (await mod.apiRequest("/api/v1/catalog/pulse/")) as {
      published_total: number;
      message: string;
    };

    expect(payload.published_total).toBe(27);
    expect(payload.message).toBe("pulso del catálogo");

    const pulseRequest = harness.requests.find((r) => r.url.includes("/api/v1/catalog/pulse/"));
    expect(pulseRequest).toBeTruthy();
    expect(pulseRequest?.headers["X-Vertice-Accept-Compressed"]).toBe("1");
  });

  it("sigue aceptando sobres sin comprimir y no falla si el navegador no soporta DEFLATE", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const mod = await import("../api/client");
    mod.resetCryptoChannelForTests();
    const harness = await installSealedFetch(mod);

    const payload = (await mod.apiRequest("/api/v1/catalog/pulse/")) as { published_total: number };
    expect(payload.published_total).toBe(27);

    const pulseRequest = harness.requests.find((r) => r.url.includes("/api/v1/catalog/pulse/"));
    // Sin soporte de descompresión no se anuncia la cabecera: el servidor responde en claro-cifrado.
    expect(pulseRequest?.headers["X-Vertice-Accept-Compressed"]).toBeUndefined();
  });
});
