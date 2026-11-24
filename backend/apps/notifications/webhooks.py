"""Validación anti-SSRF y firmado criptográfico HMAC-SHA256 para webhooks salientes."""
from __future__ import annotations

import hashlib
import hmac
import ipaddress
from urllib.parse import urlparse

FORBIDDEN_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "169.254.169.254",
}


def validate_safe_webhook_url(url: str) -> bool:
    """
    Valida que un destino webhook externo use HTTPS estricto y no apunte a direcciones
    loopback, link-local (metadatos cloud 169.254.169.254), redes privadas RFC1918 ni dominios internos.
    """
    raw = str(url or "").strip()
    parsed = urlparse(raw)

    if parsed.scheme.lower() != "https":
        raise ValueError("Los destinos webhook externos deben utilizar exclusivamente HTTPS.")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname or hostname in FORBIDDEN_HOSTNAMES or hostname.endswith((".local", ".internal", ".localhost")):
        raise ValueError("El host de destino del webhook no está permitido por política anti-SSRF.")

    try:
        ip_obj = ipaddress.ip_address(hostname)
    except ValueError:
        # Nombre DNS público válido con al menos un dominio de nivel superior
        if "." not in hostname:
            raise ValueError("El dominio del webhook debe ser un FQDN público válido.") from None
        return True

    if (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    ):
        raise ValueError("Las direcciones IP privadas, loopback o reservadas están bloqueadas por protección anti-SSRF.")

    return True


def sign_webhook_payload(*, secret: str, timestamp: str, raw_body: bytes) -> str:
    """Genera cabecera autenticada `sha256=<hex>` compatible con verificación en tiempo constante."""
    if not secret:
        raise ValueError("Se requiere clave secreta para firmar el payload del webhook.")
    message = f"{timestamp}.".encode() + raw_body
    digest = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return f"sha256={digest}"
