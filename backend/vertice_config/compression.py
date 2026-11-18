"""Compresión gzip de las respuestas JSON de la API.

El backend devuelve cargas JSON grandes (la portada curada ronda los 60 kB, el listado del
catálogo los 19 kB) y hasta ahora viajaban **sin comprimir**: cada visitante descargaba el
texto completo por cada revalidación. Este middleware comprime en el propio proceso de Django
para que la mejora no dependa de que el proxy inverso del cliente tenga gzip activado.

Decisiones de diseño:
- Solo se comprime JSON de lectura (200/203) con cuerpo >= 1 kB, el umbral a partir del cual
  gzip deja de ser un sobre coste.
- Nunca se recomprime una respuesta que ya lleva ``Content-Encoding`` (p. ej. un proxy aguas
  arriba) ni el sobre cifrado del canal efímero: ese contenido ya va deflatado dentro del
  envelope AES-256-GCM, así que volver a comprimirlo gastaría CPU sin ahorrar bytes.
- Se añade ``Vary: Accept-Encoding`` para que cachés y proxies no mezclen ambas variantes.
- El ``ETag`` se degrada a débil (``W/``) al comprimir: sigue siendo el hash del JSON real,
  que es lo que ambos formatos representan semánticamente. La comparación ``If-None-Match``
  del perímetro ya ignora ese prefijo, de modo que la revalidación condicional (304) sigue
  funcionando igual con y sin compresión.
"""
from __future__ import annotations

import gzip
import re

from django.utils.cache import patch_vary_headers

# Umbral a partir del cual comprimir merece la pena (por debajo, la cabecera gzip cuesta más).
MIN_COMPRESS_BYTES = 1024
# Nivel intermedio: el JSON comprime casi igual que con 9 y cuesta una fracción de la CPU.
GZIP_LEVEL = 5
_COMPRESSIBLE_CONTENT_TYPES = ("application/json", "application/problem+json")
_QVALUE_RE = re.compile(r"^\s*(?:[a-zA-Z0-9*._+-]{1,64})\s*(?:;\s*q=([0-9.]+))?\s*$")


def accepts_gzip(accept_encoding: str | None) -> bool:
    """Indica si el cliente acepta gzip con calidad > 0 (incluye el comodín ``*``)."""
    if not accept_encoding:
        return False
    raw = str(accept_encoding)
    if len(raw) > 512:
        raw = raw[:512]
    explicit: float | None = None
    wildcard: float | None = None
    for part in raw.split(","):
        match = _QVALUE_RE.match(part)
        if not match:
            continue
        token = part.split(";")[0].strip().lower()
        if not token:
            continue
        try:
            quality = float(match.group(1)) if match.group(1) else 1.0
        except (TypeError, ValueError):
            quality = 1.0
        if token == "gzip":
            explicit = max(explicit or 0.0, quality)
        elif token == "*":
            wildcard = max(wildcard or 0.0, quality)
    if explicit is not None:
        return explicit > 0.0
    return bool(wildcard and wildcard > 0.0)


def _is_compressible(response) -> bool:
    if response.status_code not in (200, 203):
        return False
    if response.has_header("Content-Encoding"):
        return False
    if response.get("X-Vertice-Encrypted") == "1":
        return False  # Ya viaja deflatado dentro del sobre del canal cifrado.
    content_type = str(response.get("Content-Type", "")).lower()
    return any(ct in content_type for ct in _COMPRESSIBLE_CONTENT_TYPES)


def _degrade_etag(response) -> None:
    etag = response.get("ETag")
    if isinstance(etag, str) and etag and not etag.startswith("W/"):
        response["ETag"] = f"W/{etag}"


class JsonResponseCompressionMiddleware:
    """Envuelve la respuesta final y la comprime si el cliente acepta gzip."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if getattr(response, "streaming", False):
            return response
        if not _is_compressible(response):
            return response
        # `Vary` también en la variante sin comprimir: si solo la respuesta gzip lo llevara,
        # una caché compartida podría servir el JSON gzip a un cliente que no lo acepta.
        patch_vary_headers(response, ("Accept-Encoding",))
        body = getattr(response, "content", b"") or b""
        if len(body) < MIN_COMPRESS_BYTES:
            return response
        if not accepts_gzip(request.META.get("HTTP_ACCEPT_ENCODING")):
            return response

        compressed = gzip.compress(body, compresslevel=GZIP_LEVEL, mtime=0)
        if len(compressed) >= len(body):
            return response  # Nunca se envía más bytes de los que se ahorraría.

        response.content = compressed
        response["Content-Encoding"] = "gzip"
        response["Content-Length"] = str(len(compressed))
        _degrade_etag(response)
        return response
