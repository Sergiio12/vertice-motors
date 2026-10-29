/**
 * Cliente HTTP seguro de mismo origen para VÉRTICE Motors.
 * - Usa cookies de sesión HttpOnly (`credentials: "same-origin"`).
 * - Jamás almacena tokens de sesión en `localStorage` ni `sessionStorage`.
 * - Gestiona cabecera CSRF (`X-CSRFToken`) automáticamente.
 */

let inMemoryCsrfToken = "";

export function setCsrfToken(token: string): void {
  if (token) {
    inMemoryCsrfToken = token;
  }
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const match = document.cookie.match(new RegExp(`(^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[2]) : "";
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
  } = {}
): Promise<T> {
  const method = options.method ?? "GET";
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

  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    headers,
    body:
      options.body === undefined
        ? undefined
        : options.isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let parsed: unknown = null;
  try {
    parsed = await response.json();
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === "object" && "error" in parsed
        ? (parsed as { error: { code?: string; message?: string; details?: Record<string, unknown> } }).error
        : null;
    throw new ApiRequestError(
      response.status,
      errObj?.code ?? "http_error",
      errObj?.message ?? `Error ${response.status} al procesar la solicitud.`,
      errObj?.details ?? {}
    );
  }

  return parsed as T;
}
