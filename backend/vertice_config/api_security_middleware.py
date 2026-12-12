"""
Cortafuegos perimetral de API, cifrado de carga útil extremo a extremo y firma de integridad HTTP.
"""
from __future__ import annotations

import hashlib
import json
import time
from typing import Any

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from vertice_config.crypto import (
    EnvelopeSecurityError,
    compute_client_channel_fingerprint,
    consume_channel_operation,
    destroy_crypto_channel,
    get_channel_aes_key,
    perform_server_ecdh_handshake,
    seal_api_envelope,
    seal_api_envelope_binary,
    unseal_api_envelope,
    unseal_encrypted_query_string,
    verify_channel_request_mac,
)


def _normalize_etag(value: str) -> str:
    """Quita el prefijo de validador débil (``W/``) para poder comparar por contenido."""
    token = (value or "").strip()
    if token[:2] in ("W/", "w/"):
        token = token[2:].strip()
    return token


def _etag_matches(header_value: str, etag: str) -> bool:
    """Comprueba ``If-None-Match`` ignorando la debilidad de cada validador."""
    target = _normalize_etag(etag)
    for part in (header_value or "").split(","):
        if _normalize_etag(part) == target:
            return True
    return False

FORBIDDEN_OBJECT_KEYS = {
    "__proto__",
    "prototype",
    "constructor",
    "__class__",
    "__globals__",
    "__subclasses__",
    "__builtins__",
}
# Lecturas públicas anónimas que admiten revalidación condicional por ETag.
ANONYMOUS_REVALIDATABLE_PREFIXES = (
    "/api/v1/catalog/",
    "/api/v1/config/public/",
    "/api/v1/cms/",
)

MAX_JSON_BODY_BYTES = 512 * 1024
MAX_JSON_DEPTH = 12
EXEMPT_FROM_MANDATORY_CHANNEL = {
    "/api/v1/health/",
    "/api/v1/health/ready/",
    "/api/v1/security/channel/handshake/",
    "/api/v1/security/channel/revoke/",
    "/api/v1/auth/csrf/",
}


def _inspect_json_structure(node: Any, depth: int = 0) -> None:
    if depth > MAX_JSON_DEPTH:
        raise ValueError("Profundidad máxima de estructura JSON superada.")
    if isinstance(node, dict):
        for k, v in node.items():
            key_str = str(k)
            if key_str in FORBIDDEN_OBJECT_KEYS or "\x00" in key_str:
                raise ValueError(f"Clave prohibida detectada: {key_str}")
            _inspect_json_structure(v, depth + 1)
    elif isinstance(node, list):
        for item in node:
            _inspect_json_structure(item, depth + 1)
    elif isinstance(node, str) and "\x00" in node:
        raise ValueError("Carácter nulo no permitido en cadenas de entrada.")


class ApiPerimeterAndCryptoMiddleware:
    """
    Protege todas las rutas `/api/`:
    1. Bloquea bytes nulos, contaminación de prototipos, anidamiento excesivo y cuerpos desmesurados.
    2. Descifra peticiones selladas con AES-256-GCM y cifra respuestas cuando el cliente negocia canal seguro.
    3. Permite exigir canal cifrado obligatorio mediante `API_REQUIRE_ENCRYPTED_CHANNEL=True`.
    4. Añade resumen criptográfico `X-Vertice-Content-SHA256` a cada respuesta JSON de la API.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ""
        raw_qs = request.META.get("QUERY_STRING", "")

        if "\x00" in path or "%00" in path.lower() or "\x00" in raw_qs or "%00" in raw_qs.lower():
            return JsonResponse(
                {
                    "error": {
                        "code": "malicious_payload_blocked",
                        "message": "Secuencia de caracteres no permitida bloqueada por el cortafuegos de API.",
                    }
                },
                status=400,
            )

        if not path.startswith("/api/"):
            return self.get_response(request)

        channel_id = str(request.headers.get("X-Vertice-Channel", "")).strip()
        is_encrypted_req = str(request.headers.get("X-Vertice-Encrypted", "")).strip() == "1"
        enc_query_hdr = str(request.headers.get("X-Vertice-Encrypted-Query", "")).strip()
        wants_encrypted_resp = str(request.headers.get("X-Vertice-Accept-Encrypted", "")).strip() == "1"
        raw_req_id = str(request.headers.get("X-Vertice-Request-Id", "")).strip()
        clean_req_id = (
            raw_req_id
            if (8 <= len(raw_req_id) <= 64 and all(c.isalnum() or c in "-_" for c in raw_req_id))
            else ""
        )
        client_fp = compute_client_channel_fingerprint(
            remote_addr=str(request.META.get("REMOTE_ADDR", "")),
            user_agent=str(request.META.get("HTTP_USER_AGENT", "")),
        )
        # El cliente anuncia si sabe descomprimir sobres sellados (DEFLATE antes de AES-GCM).
        accepts_compressed = (
            str(request.headers.get("X-Vertice-Accept-Compressed", "")).strip() == "1"
        )
        # Sobre binario: los bytes cifrados viajan sin base64 (−25 % de ancho de banda neto en
        # cada respuesta autenticada). Es opcional y con retroceso total: quien no lo pide
        # recibe exactamente el sobre JSON de siempre.
        accepts_binary_envelope = (
            str(request.headers.get("X-Vertice-Accept-Binary", "")).strip() == "1"
        )
        strict_channel_mode = (
            bool(getattr(settings, "API_REQUIRE_ENCRYPTED_CHANNEL", False))
            and path not in EXEMPT_FROM_MANDATORY_CHANNEL
        )

        if channel_id and path not in EXEMPT_FROM_MANDATORY_CHANNEL:
            try:
                get_channel_aes_key(channel_id, client_fingerprint=client_fp)
                req_mac_hdr = str(request.headers.get("X-Vertice-Request-MAC", "")).strip()
                if req_mac_hdr:
                    verify_channel_request_mac(
                        channel_id,
                        method=request.method,
                        path=path,
                        req_id=clean_req_id,
                        mac_header=req_mac_hdr,
                        client_fingerprint=client_fp,
                    )
                elif bool(getattr(settings, "API_REQUIRE_PROOF_OF_POSSESSION", False)):
                    return JsonResponse(
                        {
                            "error": {
                                "code": "proof_of_possession_required",
                                "message": "Esta API exige prueba de posesión criptográfica HMAC-SHA256 en X-Vertice-Request-MAC.",
                            }
                        },
                        status=401,
                    )
                consume_channel_operation(channel_id)
            except EnvelopeSecurityError as exc:
                return JsonResponse(
                    {"error": {"code": exc.code, "message": exc.message}},
                    status=exc.status_code,
                )

        if enc_query_hdr:
            try:
                decrypted_qs = unseal_encrypted_query_string(
                    channel_id=channel_id,
                    method=request.method,
                    path=path,
                    encoded_header=enc_query_hdr,
                    client_fingerprint=client_fp,
                )
                request.META["QUERY_STRING"] = decrypted_qs
                if hasattr(request, "_get"):
                    delattr(request, "_get")
            except EnvelopeSecurityError as exc:
                return JsonResponse(
                    {"error": {"code": exc.code, "message": exc.message}},
                    status=exc.status_code,
                )

        if strict_channel_mode:
            if not channel_id:
                return JsonResponse(
                    {
                        "error": {
                            "code": "encrypted_channel_required",
                            "message": "Esta API exige negociación previa de canal cifrado ECDH + AES-256-GCM.",
                        }
                    },
                    status=426,
                )
            try:
                get_channel_aes_key(channel_id, client_fingerprint=client_fp)
            except EnvelopeSecurityError as exc:
                return JsonResponse(
                    {"error": {"code": exc.code, "message": exc.message}},
                    status=exc.status_code,
                )
            if raw_qs and not enc_query_hdr:
                return JsonResponse(
                    {
                        "error": {
                            "code": "plaintext_query_forbidden",
                            "message": "Los parámetros de consulta deben viajar cifrados en X-Vertice-Encrypted-Query.",
                        }
                    },
                    status=426,
                )

        content_type = str(request.META.get("CONTENT_TYPE", "")).lower()
        is_multipart = "multipart/form-data" in content_type

        if not is_multipart and request.method in ("POST", "PUT", "PATCH", "DELETE"):
            raw_body = request.body
            if len(raw_body) > MAX_JSON_BODY_BYTES:
                return JsonResponse(
                    {
                        "error": {
                            "code": "payload_too_large",
                            "message": "El tamaño de la petición supera el límite de seguridad permitido.",
                        }
                    },
                    status=413,
                )

            if strict_channel_mode and raw_body and not is_encrypted_req:
                return JsonResponse(
                    {
                        "error": {
                            "code": "plaintext_body_forbidden",
                            "message": "El cuerpo de la petición debe viajar sellado con AES-256-GCM (X-Vertice-Encrypted: 1).",
                        }
                    },
                    status=426,
                )

            if is_encrypted_req:
                try:
                    decrypted = unseal_api_envelope(
                        channel_id=channel_id,
                        method=request.method,
                        path=path,
                        raw_body=raw_body,
                        client_fingerprint=client_fp,
                    )
                    request._body = decrypted
                except EnvelopeSecurityError as exc:
                    return JsonResponse(
                        {"error": {"code": exc.code, "message": exc.message}},
                        status=exc.status_code,
                    )

            effective_body = request.body
            if effective_body and "application/json" in content_type:
                try:
                    parsed = json.loads(effective_body.decode("utf-8"))
                    _inspect_json_structure(parsed)
                except ValueError as exc:
                    return JsonResponse(
                        {
                            "error": {
                                "code": "malicious_payload_blocked",
                                "message": str(exc),
                            }
                        },
                        status=400,
                    )

        response = self.get_response(request)

        resp_ct = str(response.get("Content-Type", "")).lower()
        should_seal_resp = wants_encrypted_resp or (strict_channel_mode and response.status_code < 400)
        if (
            should_seal_resp
            and channel_id
            and "application/json" in resp_ct
            and response.status_code != 204
            and getattr(response, "content", b"")
        ):
            try:
                if accepts_binary_envelope:
                    binary = seal_api_envelope_binary(
                        channel_id=channel_id,
                        status_code=response.status_code,
                        path=path,
                        plaintext_bytes=response.content,
                        client_fingerprint=client_fp,
                        request_id=clean_req_id,
                        compress=accepts_compressed,
                    )
                    response.content = binary.ciphertext
                    response["Content-Length"] = str(len(binary.ciphertext))
                    response["Content-Type"] = "application/octet-stream"
                    response["X-Vertice-Encrypted"] = "1"
                    response["X-Vertice-Sealed-Format"] = "bin-v1"
                    response["X-Vertice-Sealed-IV"] = binary.iv_b64
                    response["X-Vertice-Sealed-Ts"] = str(binary.ts)
                    if binary.encoding:
                        response["X-Vertice-Sealed-Encoding"] = binary.encoding
                        response["X-Vertice-Content-Encoding"] = binary.encoding
                    sealed = binary.ciphertext
                else:
                    sealed = seal_api_envelope(
                        channel_id=channel_id,
                        status_code=response.status_code,
                        path=path,
                        plaintext_bytes=response.content,
                        client_fingerprint=client_fp,
                        request_id=clean_req_id,
                        compress=accepts_compressed,
                    )
                    response.content = sealed
                    response["Content-Length"] = str(len(sealed))
                    response["X-Vertice-Encrypted"] = "1"
                    if '"z":"deflate"' in sealed.decode("latin-1", "ignore"):
                        response["X-Vertice-Content-Encoding"] = "deflate"
            except EnvelopeSecurityError:
                pass

        if clean_req_id:
            response["X-Vertice-Request-Id"] = clean_req_id

        if getattr(response, "content", b"") and (
            "application/json" in resp_ct or response.get("X-Vertice-Encrypted") == "1"
        ):
            # La huella cubre el cuerpo tal y como viaja: JSON en claro o sobre sellado binario.
            response["X-Vertice-Content-SHA256"] = hashlib.sha256(response.content).hexdigest()

        user_obj = getattr(request, "user", None)
        is_authenticated = bool(getattr(user_obj, "is_authenticated", False))
        if response.get("X-Vertice-Encrypted") == "1" or is_authenticated:
            if "no-store" not in str(response.get("Cache-Control", "")).lower():
                response["Cache-Control"] = "no-store, private"

        # Revalidación condicional (ETag → 304) para lecturas públicas y anónimas: el visitante
        # que vuelve a la portada o al catálogo reutiliza la copia del navegador y el servidor
        # ahorra todo el ancho de banda del JSON (la portada curada ronda los 60 kB).
        if (
            request.method in ("GET", "HEAD")
            and not is_authenticated
            and response.status_code == 200
            and response.get("X-Vertice-Encrypted") != "1"
            and "application/json" in resp_ct
            and path.startswith(ANONYMOUS_REVALIDATABLE_PREFIXES)
        ):
            payload = getattr(response, "content", b"") or b""
            etag = '"' + hashlib.sha256(payload).hexdigest()[:40] + '"'
            response["ETag"] = etag
            response["Cache-Control"] = "public, max-age=0, must-revalidate"
            inm = (request.META.get("HTTP_IF_NONE_MATCH", "") or "").strip()
            # Comparación débil (RFC 9110 §13.1.2): el middleware de compresión degrada el
            # ETag a `W/"…"` cuando entrega la variante gzip, y el navegador devuelve ese
            # prefijo. Sin esta normalización el 304 se perdería y se reenviaría el JSON entero.
            if inm and (
                inm == "*"
                or _etag_matches(inm, etag)
            ):
                response.status_code = 304
                response.content = b""
                if response.has_header("Content-Length"):
                    del response["Content-Length"]

        return response


@csrf_exempt
def channel_handshake_view(request):
    """Negociación efímera ECDH P-256 para establecer canal simétrico AES-256-GCM en memoria."""
    if request.method != "POST":
        return JsonResponse(
            {"error": {"code": "method_not_allowed", "message": "Método no permitido."}},
            status=405,
        )

    rate_limit = int(getattr(settings, "API_HANDSHAKE_RATE_LIMIT_PER_MIN", 180))
    if rate_limit > 0:
        raw_ip = str(request.META.get("REMOTE_ADDR", "local"))
        minute_slot = int(time.time() // 60)
        ip_digest = hashlib.sha256(f"{settings.SECRET_KEY[:16]}:{raw_ip}".encode()).hexdigest()[:24]
        rl_key = f"vertice:hs_rl:{ip_digest}:{minute_slot}"
        current = int(cache.get(rl_key, 0)) + 1
        cache.set(rl_key, current, timeout=70)
        if current > rate_limit:
            return JsonResponse(
                {
                    "error": {
                        "code": "handshake_rate_limited",
                        "message": "Demasiadas negociaciones criptográficas desde este origen. Espere unos segundos.",
                    }
                },
                status=429,
            )

    try:
        body = json.loads(request.body.decode("utf-8") or "{}")
        pub_b64 = str(body.get("clientPublicKeySpkiB64", ""))
        client_fp = compute_client_channel_fingerprint(
            remote_addr=str(request.META.get("REMOTE_ADDR", "")),
            user_agent=str(request.META.get("HTTP_USER_AGENT", "")),
        )
        result = perform_server_ecdh_handshake(pub_b64, client_fingerprint=client_fp)
        return JsonResponse(result, status=200)
    except EnvelopeSecurityError as exc:
        return JsonResponse({"error": {"code": exc.code, "message": exc.message}}, status=exc.status_code)
    except Exception:  # noqa: BLE001
        return JsonResponse(
            {"error": {"code": "invalid_handshake", "message": "Petición de negociación inválida."}},
            status=400,
        )


@csrf_exempt
def channel_revoke_view(request):
    """Destrucción explícita del canal efímero ECDH al cerrar sesión."""
    if request.method != "POST":
        return JsonResponse(
            {"error": {"code": "method_not_allowed", "message": "Método no permitido."}},
            status=405,
        )
    channel_id = str(request.headers.get("X-Vertice-Channel", "")).strip()
    if not channel_id and request.body:
        try:
            body_data = json.loads(request.body.decode("utf-8"))
            if isinstance(body_data, dict):
                channel_id = str(body_data.get("channelId", "")).strip()
        except Exception:  # noqa: BLE001
            channel_id = ""
    client_fp = compute_client_channel_fingerprint(
        remote_addr=str(request.META.get("REMOTE_ADDR", "")),
        user_agent=str(request.META.get("HTTP_USER_AGENT", "")),
    )
    revoked = destroy_crypto_channel(channel_id, client_fingerprint=client_fp)
    return JsonResponse({"revoked": revoked}, status=200)
