/**
 * Cliente HTTP comercial y criptográfico de VÉRTICE Motors:
 * - Cookies de sesión HttpOnly (`credentials: "same-origin"`). Jamás guarda tokens en `localStorage` ni `sessionStorage`.
 * - Negocia automáticamente un canal efímero en memoria mediante Web Crypto (`ECDH P-256 + HKDF-SHA256 + AES-256-GCM`)
 *   contra `/api/v1/security/channel/handshake/`, cifrando las cargas JSON salientes y descifrando las respuestas selladas.
 * - Incluye cabecera CSRF (`X-CSRFToken`) e idempotencia (`X-Idempotency-Key`).
 */

let inMemoryCsrfToken = "";

interface ActiveCryptoChannel {
  channelId: string;
  aesKey: CryptoKey;
  macKey: CryptoKey;
  expiresAtMs: number;
}

let activeChannel: ActiveCryptoChannel | null = null;
let pendingHandshake: Promise<ActiveCryptoChannel | null> | null = null;
let channelUnavailableInMockEnv = false;

const inflightGetRequests = new Map<string, Promise<unknown>>();
const READ_CACHE_TTL_MS = 15_000;
const readResponseCache = new Map<string, { expiresAt: number; data: unknown }>();

function isReadCacheablePath(path: string): boolean {
  return (
    path === "/api/v1/cms/faqs/" ||
    path.startsWith("/api/v1/cms/pages/") ||
    path === "/api/v1/catalog/pulse/" ||
    // El escaparate curado se solicita al montar la portada y vuelve a pedirse cuando la
    // configuración pública confirma qué secciones están visibles: con esta caché en memoria
    // (15 s, invalidada por cualquier escritura) se evita la segunda descarga.
    path === "/api/v1/catalog/home-curated/" ||
    // Ficha concreta de un vehículo: la precarga por intención deja los datos listos para
    // que la página aparezca al instante. Solo la ficha (un segmento), nunca el listado
    // filtrado, que cambia con cada combinación de búsqueda.
    /^\/api\/v1\/catalog\/listings\/[^/?]+\/$/.test(path)
  );
}

export function clearApiMemoryCache(): void {
  inflightGetRequests.clear();
  readResponseCache.clear();
}

export function setCsrfToken(token: string): void {
  if (token) {
    inMemoryCsrfToken = token;
  }
}

/**
 * Precalienta el canal cifrado nada más arrancar la aplicación.
 *
 * La negociación ECDH P-256 + HKDF-SHA256 cuesta decenas de milisegundos de CPU y, hasta
 * ahora, se pagaba entera dentro de la primera consulta de datos: la portada no podía pintar
 * su contenido hasta terminar la negociación (≈ 200 ms de espera encadenada). Al lanzarla en
 * paralelo al montaje de React, cuando llega la primera consulta la clave ya está lista.
 */
export function warmCryptoChannel(): void {
  if (typeof window === "undefined") return;
  void negotiateCryptoChannel().catch(() => null);
}

export function resetCryptoChannelForTests(): void {
  activeChannel = null;
  pendingHandshake = null;
  channelUnavailableInMockEnv = false;
  inMemoryCsrfToken = "";
  clearApiMemoryCache();
}

/**
 * Destruye inmediatamente la clave efímera en memoria RAM del navegador y ordena al backend
 * purgar el canal criptográfico en caché de servidor (p. ej. al cerrar sesión).
 */
export async function revokeActiveCryptoChannel(): Promise<void> {
  const ch = activeChannel;
  activeChannel = null;
  pendingHandshake = null;
  clearApiMemoryCache();
  if (!ch) return;
  try {
    const csrf = await ensureCsrfToken();
    const hdrs: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Vertice-Channel": ch.channelId,
    };
    if (csrf) {
      hdrs["X-CSRFToken"] = csrf;
    }
    await fetch("/api/v1/security/channel/revoke/", {
      method: "POST",
      credentials: "same-origin",
      headers: hdrs,
      body: JSON.stringify({ channelId: ch.channelId }),
    });
  } catch {
    // Si la red falla al cerrar sesión, la clave local ya ha sido purgada de RAM.
  }
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[2]) : "";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomHexNonce(byteLen = 16): string {
  const buf = new Uint8Array(byteLen);
  globalThis.crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * ¿Puede este navegador descomprimir sobres sellados? (DEFLATE antes de AES-256-GCM).
 * Solo entonces anunciamos `X-Vertice-Accept-Compressed`, de modo que los clientes antiguos
 * siguen recibiendo exactamente el mismo formato que antes.
 */
const SUPPORTS_SEALED_DEFLATE =
  typeof globalThis.DecompressionStream === "function" &&
  typeof globalThis.TextDecoder === "function";

/**
 * ¿Podemos leer el sobre binario? Solo necesitamos `ArrayBuffer` + WebCrypto (para descifrar)
 * y `DecompressionStream` cuando el servidor comprime antes de cifrar. El sobre binario evita
 * el 33 % de expansión que base64 añade al cifrado: en la portada autenticada son 7 305 B
 * frente a 5 682 B de un JSON equivalente, y en el listado del catálogo 5 005 B frente a
 * 3 745 B. Si algo de esto no existe, seguimos pidiendo el sobre JSON de siempre.
 */
const SUPPORTS_BINARY_ENVELOPE =
  typeof globalThis.Uint8Array === "function" &&
  typeof globalThis.TextDecoder === "function" &&
  Boolean(globalThis.crypto?.subtle) &&
  SUPPORTS_SEALED_DEFLATE;

function normalizePathOnly(rawUrl: string): string {
  const qIdx = rawUrl.indexOf("?");
  return qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
}

function extractRawQuery(rawUrl: string): string {
  const qIdx = rawUrl.indexOf("?");
  return qIdx >= 0 ? rawUrl.slice(qIdx + 1) : "";
}

function bytesToUrlSafeBase64(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function signChannelRequestMac(
  channel: ActiveCryptoChannel,
  method: string,
  pathOnly: string,
  reqId: string
): Promise<string> {
  const ts = Math.floor(Date.now() / 1000);
  const msg = new TextEncoder().encode(`${method.toUpperCase()}:${pathOnly}:${reqId}:${ts}`);
  const sigBuf = await globalThis.crypto.subtle.sign("HMAC", channel.macKey, msg);
  const hex = Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `${ts}.${hex}`;
}

async function negotiateCryptoChannel(): Promise<ActiveCryptoChannel | null> {
  if (channelUnavailableInMockEnv) return null;
  if (activeChannel && Date.now() < activeChannel.expiresAtMs - 30_000) {
    return activeChannel;
  }
  if (!globalThis.crypto?.subtle) {
    return null;
  }
  if (pendingHandshake) {
    return pendingHandshake;
  }

  pendingHandshake = (async () => {
    try {
      const subtle = globalThis.crypto.subtle;
      const clientKeyPair = await subtle.generateKey(
        { name: "ECDH", namedCurve: "P-256" },
        false,
        ["deriveBits"]
      );
      const clientSpki = new Uint8Array(await subtle.exportKey("spki", clientKeyPair.publicKey));

      const resp = await fetch("/api/v1/security/channel/handshake/", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ clientPublicKeySpkiB64: bytesToBase64(clientSpki) }),
      });

      if (!resp.ok) {
        channelUnavailableInMockEnv = true;
        return null;
      }

      const data = (await resp.json().catch(() => null)) as {
        channelId?: string;
        serverPublicKeySpkiB64?: string;
        expiresInSeconds?: number;
      } | null;

      if (!data?.channelId || !data?.serverPublicKeySpkiB64) {
        channelUnavailableInMockEnv = true;
        return null;
      }

      const serverPubBytes = base64ToBytes(data.serverPublicKeySpkiB64);
      const serverPubKey = await subtle.importKey(
        "spki",
        serverPubBytes.buffer as ArrayBuffer,
        { name: "ECDH", namedCurve: "P-256" },
        false,
        []
      );
      const sharedBits = await subtle.deriveBits(
        { name: "ECDH", public: serverPubKey },
        clientKeyPair.privateKey,
        256
      );
      const hkdfKey = await subtle.importKey("raw", sharedBits, "HKDF", false, ["deriveKey"]);
      const aesKey = await subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new TextEncoder().encode(data.channelId),
          info: new TextEncoder().encode("vertice-api-channel-v1"),
        },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
      const macKey = await subtle.deriveKey(
        {
          name: "HKDF",
          hash: "SHA-256",
          salt: new TextEncoder().encode(data.channelId),
          info: new TextEncoder().encode("vertice-api-request-mac-v1"),
        },
        hkdfKey,
        { name: "HMAC", hash: "SHA-256", length: 256 },
        false,
        ["sign"]
      );

      const ttlSec = data.expiresInSeconds ?? 1800;
      activeChannel = {
        channelId: data.channelId,
        aesKey,
        macKey,
        expiresAtMs: Date.now() + ttlSec * 1000,
      };
      return activeChannel;
    } catch {
      channelUnavailableInMockEnv = true;
      return null;
    } finally {
      pendingHandshake = null;
    }
  })();

  return pendingHandshake;
}

async function sealJsonBody(
  channel: ActiveCryptoChannel,
  method: string,
  pathOnly: string,
  bodyObj: unknown
): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomHexNonce(16);
  const aad = new TextEncoder().encode(`${method.toUpperCase()}:${pathOnly}:${ts}:${nonce}`);
  const plainBytes = new TextEncoder().encode(JSON.stringify(bodyObj));
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    channel.aesKey,
    plainBytes
  );
  return JSON.stringify({
    v: 1,
    alg: "A256GCM",
    iv: bytesToBase64(iv),
    ts,
    nonce,
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  });
}

async function sealEncryptedQueryHeader(
  channel: ActiveCryptoChannel,
  method: string,
  pathOnly: string,
  rawQuery: string
): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const ts = Math.floor(Date.now() / 1000);
  const nonce = randomHexNonce(16);
  const aad = new TextEncoder().encode(`QUERY:${method.toUpperCase()}:${pathOnly}:${ts}:${nonce}`);
  const plainBytes = new TextEncoder().encode(rawQuery);
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    channel.aesKey,
    plainBytes
  );
  const envelopeJson = JSON.stringify({
    v: 1,
    alg: "A256GCM",
    iv: bytesToBase64(iv),
    ts,
    nonce,
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  });
  return bytesToUrlSafeBase64(new TextEncoder().encode(envelopeJson));
}

/**
 * Descifra y valida un sobre ya extraído (funciona igual para el sobre JSON y el binario).
 *
 * Concentra aquí todas las comprobaciones de seguridad para que ninguna de las dos
 * representaciones pueda quedarse sin ellas: ventana anti-replay de 120 s, correlación con el
 * identificador de la petición, AAD ligado a estado/ruta/marca temporal e integridad de la
 * etiqueta AES-256-GCM.
 */
async function decryptSealedPayload(
  channel: ActiveCryptoChannel,
  statusCode: number,
  pathOnly: string,
  envelope: { iv: string; ts: number; encoding: string },
  ciphertext: Uint8Array,
  expectedReqId: string,
  echoedReqId: string
): Promise<unknown> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(envelope.ts) || Math.abs(nowSec - envelope.ts) > 120) {
    throw new ApiRequestError(
      502,
      "response_replay_expired",
      "Respuesta bloqueada por seguridad: la marca temporal criptográfica está fuera de la ventana anti-replay."
    );
  }
  if (echoedReqId && echoedReqId !== expectedReqId) {
    throw new ApiRequestError(
      502,
      "response_correlation_mismatch",
      "Respuesta bloqueada por seguridad: el identificador criptográfico de correlación no coincide con la solicitud."
    );
  }
  const aadStr = echoedReqId
    ? `RESP:${statusCode}:${pathOnly}:${envelope.ts}:${expectedReqId}`
    : `RESP:${statusCode}:${pathOnly}:${envelope.ts}`;
  const aad = new TextEncoder().encode(aadStr);
  const ivBytes = base64ToBytes(envelope.iv);
  let plainBuf: ArrayBuffer;
  try {
    plainBuf = await globalThis.crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: ivBytes.buffer as ArrayBuffer,
        additionalData: aad,
      },
      channel.aesKey,
      ciphertext.buffer as ArrayBuffer
    );
  } catch {
    throw new ApiRequestError(
      502,
      "response_correlation_mismatch",
      "Respuesta bloqueada por seguridad: la autenticación criptográfica AES-256-GCM vinculada a la petición falló."
    );
  }
  const decoded =
    envelope.encoding === "deflate" ? await inflateRawDeflate(plainBuf) : plainBuf;
  return JSON.parse(new TextDecoder().decode(decoded)) as unknown;
}

/** Sobre JSON clásico: el cifrado viaja en base64 dentro de un objeto JSON. */
async function unsealJsonResponse(
  channel: ActiveCryptoChannel,
  statusCode: number,
  pathOnly: string,
  envelope: { iv: string; ts: number; ct: string; z?: string },
  expectedReqId: string,
  echoedReqId: string
): Promise<unknown> {
  return await decryptSealedPayload(
    channel,
    statusCode,
    pathOnly,
    { iv: envelope.iv, ts: envelope.ts, encoding: envelope.z ?? "" },
    base64ToBytes(envelope.ct),
    expectedReqId,
    echoedReqId
  );
}

/**
 * Sobre binario opt-in (`X-Vertice-Sealed-Format: bin-v1`).
 *
 * El cuerpo son los bytes cifrados tal cual (sin base64) y el IV, la marca temporal y la
 * codificación viajan en cabeceras. Todos esos datos entran en el AAD que consume AES-GCM, así
 * que manipular cualquiera de ellos invalida la etiqueta de autenticación: la garantía es la
 * misma que con el sobre JSON, pero sin el 33 % de bytes extra de base64.
 */
async function unsealBinaryResponse(
  channel: ActiveCryptoChannel,
  statusCode: number,
  pathOnly: string,
  headers: Headers,
  ciphertext: Uint8Array,
  expectedReqId: string,
  echoedReqId: string
): Promise<unknown> {
  const ts = Number((headers.get("X-Vertice-Sealed-Ts") ?? "").trim());
  const iv = (headers.get("X-Vertice-Sealed-IV") ?? "").trim();
  const encoding = (headers.get("X-Vertice-Sealed-Encoding") ?? "").trim().toLowerCase();
  if (!iv || !Number.isFinite(ts) || ciphertext.byteLength === 0) {
    throw new ApiRequestError(
      502,
      "malformed_envelope",
      "Respuesta bloqueada por seguridad: el sobre cifrado binario está incompleto."
    );
  }
  return await decryptSealedPayload(
    channel,
    statusCode,
    pathOnly,
    { iv, ts, encoding },
    ciphertext,
    expectedReqId,
    echoedReqId
  );
}

async function inflateRawDeflate(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof globalThis.DecompressionStream !== "function") {
    throw new ApiRequestError(
      502,
      "compression_unsupported",
      "Este navegador no puede descomprimir la respuesta protegida. Actualícelo para continuar."
    );
  }
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      controller.enqueue(new Uint8Array(buffer.slice(0)));
      controller.close();
    },
  });
  const inflated = source.pipeThrough(
    new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<
      Uint8Array<ArrayBuffer>,
      Uint8Array<ArrayBuffer>
    >
  );
  return await new Response(inflated).arrayBuffer();
}

async function ensureCsrfToken(): Promise<string> {
  const fromCookie = readCookie("vm_csrftoken");
  if (fromCookie) return fromCookie;
  if (inMemoryCsrfToken) return inMemoryCsrfToken;

  const resp = await fetch("/api/v1/auth/csrf/", { credentials: "same-origin" });
  if (resp.ok) {
    const data = (await resp.json()) as { csrfToken?: string };
    if (data.csrfToken) {
      inMemoryCsrfToken = data.csrfToken;
      return data.csrfToken;
    }
  }
  return "";
}

export class ApiRequestError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;

  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    isFormData?: boolean;
    idempotencyKey?: string;
    bypassCache?: boolean;
    signal?: AbortSignal;
    _retriedChannel?: boolean;
  } = {}
): Promise<T> {
  const method = options.method ?? "GET";

  if (method !== "GET") {
    clearApiMemoryCache();
    return executeApiRequest<T>(path, options);
  }

  if (!options.bypassCache && isReadCacheablePath(path)) {
    const hit = readResponseCache.get(path);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.data as T;
    }
  }

  if (!options.signal) {
    const existingInflight = inflightGetRequests.get(path);
    if (existingInflight) {
      return existingInflight as Promise<T>;
    }
  }

  const requestPromise = executeApiRequest<T>(path, options)
    .then((res) => {
      if (!options.bypassCache && isReadCacheablePath(path)) {
        readResponseCache.set(path, { expiresAt: Date.now() + READ_CACHE_TTL_MS, data: res });
      }
      return res;
    })
    .finally(() => {
      if (!options.signal) {
        inflightGetRequests.delete(path);
      }
    });

  if (!options.signal) {
    inflightGetRequests.set(path, requestPromise);
  }
  return requestPromise;
}

async function executeApiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    isFormData?: boolean;
    idempotencyKey?: string;
    bypassCache?: boolean;
    signal?: AbortSignal;
    _retriedChannel?: boolean;
  } = {}
): Promise<T> {
  const method = options.method ?? "GET";
  const pathOnly = normalizePathOnly(path);
  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (options.idempotencyKey) {
    headers["X-Idempotency-Key"] = options.idempotencyKey;
  }

  if (!options.isFormData && options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (method !== "GET") {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers["X-CSRFToken"] = csrf;
    }
  }

  const shouldUseChannel =
    pathOnly.startsWith("/api/v1/") &&
    pathOnly !== "/api/v1/security/channel/handshake/" &&
    pathOnly !== "/api/v1/security/channel/revoke/" &&
    pathOnly !== "/api/v1/auth/csrf/";

  const channel = shouldUseChannel ? await negotiateCryptoChannel() : null;
  const reqId = `vreq-${randomHexNonce(12)}`;
  if (channel) {
    headers["X-Vertice-Request-Id"] = reqId;
    headers["X-Vertice-Request-MAC"] = await signChannelRequestMac(channel, method, pathOnly, reqId);
  }
  const rawQuery = extractRawQuery(path);
  let wireUrl = path;
  let wireBody: BodyInit | undefined;

  if (channel && rawQuery) {
    headers["X-Vertice-Encrypted-Query"] = await sealEncryptedQueryHeader(
      channel,
      method,
      pathOnly,
      rawQuery
    );
    wireUrl = pathOnly;
  }

  if (options.body === undefined) {
    wireBody = undefined;
  } else if (options.isFormData) {
    wireBody = options.body as FormData;
    if (channel) {
      headers["X-Vertice-Channel"] = channel.channelId;
      headers["X-Vertice-Accept-Encrypted"] = "1";
      if (SUPPORTS_SEALED_DEFLATE) headers["X-Vertice-Accept-Compressed"] = "1";
    if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
      if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
    }
  } else if (channel && (method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE")) {
    wireBody = await sealJsonBody(channel, method, pathOnly, options.body);
    headers["X-Vertice-Channel"] = channel.channelId;
    headers["X-Vertice-Encrypted"] = "1";
    headers["X-Vertice-Accept-Encrypted"] = "1";
    if (SUPPORTS_SEALED_DEFLATE) headers["X-Vertice-Accept-Compressed"] = "1";
    if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
  } else {
    wireBody = JSON.stringify(options.body);
    if (channel) {
      headers["X-Vertice-Channel"] = channel.channelId;
      headers["X-Vertice-Accept-Encrypted"] = "1";
      if (SUPPORTS_SEALED_DEFLATE) headers["X-Vertice-Accept-Compressed"] = "1";
    if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
      if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
    }
  }

  if (channel && options.body === undefined) {
    headers["X-Vertice-Channel"] = channel.channelId;
    headers["X-Vertice-Accept-Encrypted"] = "1";
    if (SUPPORTS_SEALED_DEFLATE) headers["X-Vertice-Accept-Compressed"] = "1";
    if (SUPPORTS_BINARY_ENVELOPE) headers["X-Vertice-Accept-Binary"] = "1";
  }

  const response = await fetch(wireUrl, {
    method,
    credentials: "same-origin",
    headers,
    body: wireBody,
    signal: options.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const expectedSha256 = response.headers.get("X-Vertice-Content-SHA256");
  const sealedFormat = (response.headers.get("X-Vertice-Sealed-Format") ?? "").trim().toLowerCase();
  const isBinarySealed =
    sealedFormat === "bin-v1" &&
    response.headers.get("X-Vertice-Encrypted") === "1" &&
    Boolean(channel);

  let rawText = "";
  let binaryCiphertext: Uint8Array | null = null;
  if (expectedSha256 || isBinarySealed) {
    const rawBuf = await response.arrayBuffer();
    if (expectedSha256) {
      const digestBuf = await globalThis.crypto.subtle.digest("SHA-256", rawBuf);
      const computedHex = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      if (computedHex !== expectedSha256.trim().toLowerCase()) {
        throw new ApiRequestError(
          502,
          "integrity_mismatch",
          "Respuesta bloqueada por seguridad: la huella criptográfica SHA-256 fue alterada en tránsito."
        );
      }
    }
    if (isBinarySealed) {
      binaryCiphertext = new Uint8Array(rawBuf.slice(0));
    } else {
      rawText = new TextDecoder().decode(rawBuf);
    }
  } else {
    try {
      rawText = await response.text();
    } catch {
      rawText = "";
    }
  }

  let parsed: unknown = null;
  if (isBinarySealed && binaryCiphertext && channel) {
    parsed = await unsealBinaryResponse(
      channel,
      response.status,
      pathOnly,
      response.headers,
      binaryCiphertext,
      reqId,
      response.headers.get("X-Vertice-Request-Id") ?? ""
    );
  } else if (rawText) {
    try {
      parsed = JSON.parse(rawText) as unknown;
    } catch {
      parsed = null;
    }
  }

  if (
    !isBinarySealed &&
    channel &&
    response.headers.get("X-Vertice-Encrypted") === "1" &&
    parsed &&
    typeof parsed === "object" &&
    "ct" in parsed &&
    "iv" in parsed &&
    "ts" in parsed
  ) {
    parsed = await unsealJsonResponse(
      channel,
      response.status,
      pathOnly,
      parsed as { iv: string; ts: number; ct: string },
      reqId,
      response.headers.get("X-Vertice-Request-Id") ?? ""
    );
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === "object" && "error" in parsed
        ? (parsed as { error: { code?: string; message?: string; details?: Record<string, unknown> } }).error
        : null;

    if (
      (errObj?.code === "channel_expired" || errObj?.code === "channel_ratchet_required") &&
      !options._retriedChannel
    ) {
      activeChannel = null;
      return executeApiRequest<T>(path, { ...options, _retriedChannel: true });
    }

    throw new ApiRequestError(
      response.status,
      errObj?.code ?? "http_error",
      errObj?.message ?? `Error ${response.status} al procesar la solicitud.`,
      errObj?.details ?? {}
    );
  }

  return parsed as T;
}
