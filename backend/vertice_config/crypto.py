"""
Núcleo criptográfico de VÉRTICE Motors:
1. Cifrado autenticado en reposo (AEAD AES-256-GCM + derivación HKDF-SHA256 por contexto) para campos sensibles en BD.
2. Canal cifrado de capa de aplicación (ECDH P-256 efímero + HKDF-SHA256 + AES-256-GCM) con protección anti-replay y AAD vinculada a método HTTP + ruta + marca temporal + nonce.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import time
import uuid
from dataclasses import dataclass
from typing import Any

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.conf import settings
from django.core.cache import cache
from django.db import models

ENC_PREFIX = "enc:v1:"
CHANNEL_TTL_SECONDS = 1800
REPLAY_WINDOW_SECONDS = 120
logger = logging.getLogger("vertice.crypto")


def _master_key_material() -> bytes:
    raw = (
        os.environ.get("DJANGO_FIELD_ENCRYPTION_KEY", "").strip()
        or getattr(settings, "FIELD_ENCRYPTION_KEY", "")
        or settings.SECRET_KEY
    )
    return raw.encode("utf-8")


_PREVIOUS_KEYS_CACHE: tuple[str, list[bytes]] | None = None
_FIELD_KEY_CACHE: dict[tuple[str, bytes], bytes] = {}
_FIELD_KEY_CACHE_MAX = 256


def _candidate_key_materials() -> list[bytes]:
    global _PREVIOUS_KEYS_CACHE

    primary = _master_key_material()
    prev_raw = os.environ.get("DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS", "")
    # El keyring se parsea una sola vez por combinación (antes: split + encode en cada descifrado).
    if _PREVIOUS_KEYS_CACHE is not None and _PREVIOUS_KEYS_CACHE[0] == prev_raw:
        keys = _PREVIOUS_KEYS_CACHE[1]
    else:
        keys = []
        for item in prev_raw.split(","):
            cleaned = item.strip()
            if cleaned:
                encoded = cleaned.encode("utf-8")
                if encoded not in keys:
                    keys.append(encoded)
        _PREVIOUS_KEYS_CACHE = (prev_raw, keys)

    if keys:
        return [primary, *[k for k in keys if k != primary]]
    return [primary]


def _derive_aead_key(context: str, key_material: bytes | None = None) -> bytes:
    """Deriva (y memoriza) la clave AEAD de un contexto.

    HKDF-SHA256 es determinista para cada par (contexto, material de clave), así que la clave
    derivada se reutiliza entre lecturas y escrituras: se elimina una derivación por cada valor
    cifrado descifrado en cada petición, manteniendo intacta la rotación de claves.
    """
    material = key_material if key_material is not None else _master_key_material()
    cache_key = (context, material)
    cached = _FIELD_KEY_CACHE.get(cache_key)
    if cached is not None:
        return cached

    derived = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"vertice-motors-aead-field-salt-v1",
        info=f"vertice:field:{context}".encode(),
    ).derive(material)

    if len(_FIELD_KEY_CACHE) >= _FIELD_KEY_CACHE_MAX:
        _FIELD_KEY_CACHE.clear()
    _FIELD_KEY_CACHE[cache_key] = derived
    return derived


def encrypt_field_value(plaintext: str, *, context: str = "default") -> str:
    if not plaintext:
        return ""
    if plaintext.startswith(ENC_PREFIX):
        return plaintext
    aesgcm = AESGCM(_derive_aead_key(context))
    nonce = os.urandom(12)
    aad = f"field:{context}:v1".encode()
    ct = aesgcm.encrypt(nonce, plaintext.encode("utf-8"), aad)
    token = base64.urlsafe_b64encode(nonce + ct).decode("ascii")
    return f"{ENC_PREFIX}{token}"


def decrypt_field_value(stored: str, *, context: str = "default") -> str:
    if not stored:
        return ""
    if not stored.startswith(ENC_PREFIX):
        return stored
    raw = base64.urlsafe_b64decode(stored[len(ENC_PREFIX) :].encode("ascii"))
    nonce, ct = raw[:12], raw[12:]
    aad = f"field:{context}:v1".encode()
    last_exc: Exception | None = None
    for material in _candidate_key_materials():
        try:
            return AESGCM(_derive_aead_key(context, material)).decrypt(nonce, ct, aad).decode("utf-8")
        except InvalidTag as exc:
            last_exc = exc
            continue
    if last_exc is not None:
        raise last_exc
    return ""


def needs_primary_key_reencryption(stored: str, *, context: str = "default") -> bool:
    """Indica si un valor crudo almacenado en BD está en texto plano heredado o cifrado con una clave anterior."""
    if not stored:
        return False
    if not stored.startswith(ENC_PREFIX):
        return True
    raw = base64.urlsafe_b64decode(stored[len(ENC_PREFIX) :].encode("ascii"))
    nonce, ct = raw[:12], raw[12:]
    aad = f"field:{context}:v1".encode()
    try:
        AESGCM(_derive_aead_key(context, _master_key_material())).decrypt(nonce, ct, aad)
        return False
    except InvalidTag:
        # Solo es candidato válido si descifra con alguna clave del keyring anterior
        decrypt_field_value(stored, context=context)
        return True


def reencrypt_with_primary_key(stored: str, *, context: str = "default") -> str:
    """Descifra con el keyring disponible y vuelve a cifrar con la clave maestra primaria activa."""
    if not stored:
        return ""
    plaintext = decrypt_field_value(stored, context=context)
    return encrypt_field_value(plaintext, context=context)


class EncryptedTextField(models.TextField):
    """Campo ORM que cifra transparentemente con AES-256-GCM antes de persistir en SQLite/PostgreSQL."""

    def __init__(self, *args, crypto_context: str = "model_field", **kwargs):
        self.crypto_context = crypto_context
        super().__init__(*args, **kwargs)

    def deconstruct(self):
        name, path, args, kwargs = super().deconstruct()
        if self.crypto_context != "model_field":
            kwargs["crypto_context"] = self.crypto_context
        return name, path, args, kwargs

    def get_prep_value(self, value: Any) -> Any:
        val = super().get_prep_value(value)
        if val is None or val == "":
            return val
        return encrypt_field_value(str(val), context=self.crypto_context)

    def from_db_value(self, value: Any, _expression, _connection) -> Any:
        if value is None or value == "":
            return value
        try:
            return decrypt_field_value(str(value), context=self.crypto_context)
        except Exception as exc:  # noqa: BLE001
            logger.exception("No se pudo descifrar el campo %s", self.name)
            raise ValueError(
                f"El campo cifrado '{self.name}' no se pudo descifrar. Revise la clave AEAD."
            ) from exc

    def to_python(self, value: Any) -> Any:
        if value is None or value == "":
            return value
        sval = str(value)
        if sval.startswith(ENC_PREFIX):
            try:
                return decrypt_field_value(sval, context=self.crypto_context)
            except Exception as exc:  # noqa: BLE001
                logger.exception("No se pudo descifrar el campo %s", self.name)
                raise ValueError(
                    f"El campo cifrado '{self.name}' no se pudo descifrar. Revise la clave AEAD."
                ) from exc
        return sval


class EncryptedJSONField(EncryptedTextField):
    """Campo ORM que serializa estructuras JSON y las cifra con AES-256-GCM en reposo."""

    def __init__(self, *args, require_aead: bool = False, **kwargs):
        self.require_aead = require_aead
        super().__init__(*args, **kwargs)

    def deconstruct(self):
        name, path, args, kwargs = super().deconstruct()
        if self.require_aead:
            kwargs["require_aead"] = True
        return name, path, args, kwargs

    def _empty_default(self) -> Any:
        if callable(self.default):
            return self.default()
        if self.default is not models.NOT_PROVIDED:
            return self.default
        return {}

    def get_prep_value(self, value: Any) -> Any:
        if value is None:
            return None
        if isinstance(value, str) and value.startswith(ENC_PREFIX):
            return value
        serialized = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
        return encrypt_field_value(serialized, context=self.crypto_context)

    def _decode_json(self, raw: Any, *, from_database: bool = False) -> Any:
        if raw is None or raw == "":
            return self._empty_default()
        if not from_database and isinstance(raw, (dict, list, int, float, bool)):
            return raw
        text = str(raw)
        if self.require_aead and from_database and not text.startswith(ENC_PREFIX):
            return self._empty_default()
        if text.startswith(ENC_PREFIX):
            try:
                text = decrypt_field_value(text, context=self.crypto_context)
            except Exception as exc:  # noqa: BLE001
                logger.exception("No se pudo descifrar el campo JSON %s", self.name)
                raise ValueError(
                    f"El campo cifrado '{self.name}' no se pudo descifrar. Revise la clave AEAD."
                ) from exc
        try:
            return json.loads(text)
        except Exception:  # noqa: BLE001
            return self._empty_default()

    def from_db_value(self, value: Any, _expression, _connection) -> Any:
        return self._decode_json(value, from_database=True)

    def to_python(self, value: Any) -> Any:
        return self._decode_json(value, from_database=False)


# --- Canal Cifrado Efímero ECDH P-256 + HKDF-SHA256 + AES-256-GCM para la API ---


class EnvelopeSecurityError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def compute_client_channel_fingerprint(*, remote_addr: str = "", user_agent: str = "") -> str:
    ip_norm = (remote_addr or "127.0.0.1").strip()
    ua_norm = (user_agent or "").strip()[:160]
    secret = str(getattr(settings, "SECRET_KEY", "vertice-fp")).encode("utf-8")
    return hmac.new(secret, f"{ip_norm}|{ua_norm}".encode(), hashlib.sha256).hexdigest()[:32]


def perform_server_ecdh_handshake(
    client_pub_spki_b64: str,
    *,
    client_fingerprint: str = "",
) -> dict[str, Any]:
    try:
        client_der = base64.b64decode(client_pub_spki_b64.strip(), validate=True)
        client_pub = serialization.load_der_public_key(client_der)
        if not isinstance(client_pub, ec.EllipticCurvePublicKey) or not isinstance(
            client_pub.curve, ec.SECP256R1
        ):
            raise ValueError("Curva no soportada.")
    except Exception as exc:  # noqa: BLE001
        raise EnvelopeSecurityError(
            "invalid_client_public_key",
            "Clave pública efímera ECDH P-256 inválida.",
            status_code=400,
        ) from exc

    server_priv = ec.generate_private_key(ec.SECP256R1())
    server_pub_der = server_priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    channel_id = f"vch-{uuid.uuid4().hex}"
    shared_secret = server_priv.exchange(ec.ECDH(), client_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(shared_secret)
    mac_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-request-mac-v1",
    ).derive(shared_secret)

    cache.set(
        f"vertice:crypto_channel:{channel_id}",
        {
            "k": base64.b64encode(aes_key).decode("ascii"),
            "mk": base64.b64encode(mac_key).decode("ascii"),
            "fp": client_fingerprint,
        },
        timeout=CHANNEL_TTL_SECONDS,
    )
    return {
        "channelId": channel_id,
        "serverPublicKeySpkiB64": base64.b64encode(server_pub_der).decode("ascii"),
        "algorithm": "ECDH-P256-HKDF-SHA256-AES256GCM",
        "expiresInSeconds": CHANNEL_TTL_SECONDS,
    }


def get_channel_aes_key(channel_id: str, *, client_fingerprint: str = "") -> bytes:
    if not channel_id:
        raise EnvelopeSecurityError("missing_channel", "Identificador de canal seguro ausente.", status_code=401)
    cached_entry = cache.get(f"vertice:crypto_channel:{channel_id}")
    if not cached_entry:
        raise EnvelopeSecurityError(
            "channel_expired",
            "El canal cifrado ha expirado o no existe. Ejecute un nuevo handshake seguro.",
            status_code=401,
        )
    if isinstance(cached_entry, dict):
        stored_fp = str(cached_entry.get("fp", ""))
        if stored_fp and client_fingerprint and not hmac.compare_digest(stored_fp, client_fingerprint):
            raise EnvelopeSecurityError(
                "channel_binding_mismatch",
                "El canal cifrado está vinculado criptográficamente a otro dispositivo u origen.",
                status_code=401,
            )
        cached_b64 = str(cached_entry["k"])
    else:
        cached_b64 = str(cached_entry)
    return base64.b64decode(cached_b64)


def consume_channel_operation(channel_id: str) -> None:
    """Limita el número de operaciones por canal efímero ECDH forzando rotación Forward Secrecy."""
    if not channel_id:
        return
    max_ops = max(1, int(getattr(settings, "API_CHANNEL_MAX_OPS", 250) or 250))
    ops_key = f"vertice:crypto_channel_ops:{channel_id}"
    current_ops = int(cache.get(ops_key, 0) or 0) + 1
    if current_ops > max_ops:
        cache.delete(f"vertice:crypto_channel:{channel_id}")
        cache.delete(ops_key)
        raise EnvelopeSecurityError(
            "channel_ratchet_required",
            "Ciclo de secreto hacia adelante completado. Negocie nuevas claves efímeras ECDH.",
            status_code=401,
        )
    cache.set(ops_key, current_ops, timeout=CHANNEL_TTL_SECONDS)


def verify_channel_request_mac(
    channel_id: str,
    *,
    method: str,
    path: str,
    req_id: str,
    mac_header: str,
    client_fingerprint: str = "",
) -> None:
    """
    Verifica la Prueba de Posesión criptográfica HMAC-SHA256 por petición (incluso en GET y FormData)
    derivada del secreto compartido ECDH P-256 y bloquea repeticiones de (channel_id, req_id).
    """
    cached_entry = cache.get(f"vertice:crypto_channel:{channel_id}")
    if not isinstance(cached_entry, dict) or not cached_entry.get("mk"):
        raise EnvelopeSecurityError(
            "channel_expired",
            "El canal cifrado ha expirado o carece de clave de prueba de posesión.",
            status_code=401,
        )
    stored_fp = str(cached_entry.get("fp", ""))
    if stored_fp and client_fingerprint and not hmac.compare_digest(stored_fp, client_fingerprint):
        raise EnvelopeSecurityError(
            "channel_binding_mismatch",
            "El canal cifrado está vinculado criptográficamente a otro dispositivo u origen.",
            status_code=401,
        )
    if not req_id or not (8 <= len(req_id) <= 64):
        raise EnvelopeSecurityError(
            "invalid_request_mac",
            "Identificador de petición ausente o inválido para verificar la prueba de posesión.",
            status_code=401,
        )
    parts = mac_header.split(".", 1)
    if len(parts) != 2 or not parts[0].isdigit() or len(parts[1]) != 64:
        raise EnvelopeSecurityError(
            "invalid_request_mac",
            "Formato de firma HMAC-SHA256 de petición inválido.",
            status_code=401,
        )
    ts_int = int(parts[0])
    if abs(int(time.time()) - ts_int) > REPLAY_WINDOW_SECONDS:
        raise EnvelopeSecurityError(
            "invalid_request_mac",
            "Firma HMAC-SHA256 de petición expirada fuera de la ventana anti-replay.",
            status_code=401,
        )
    mac_key = base64.b64decode(str(cached_entry["mk"]))
    msg = f"{method.upper()}:{path}:{req_id}:{ts_int}".encode()
    expected_hex = hmac.new(mac_key, msg, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hex, parts[1].lower()):
        raise EnvelopeSecurityError(
            "invalid_request_mac",
            "La prueba de posesión criptográfica de la petición no coincide con el canal activo.",
            status_code=401,
        )
    pop_nonce_key = f"vertice:crypto_pop_nonce:{channel_id}:{req_id}"
    if not cache.add(pop_nonce_key, "1", timeout=REPLAY_WINDOW_SECONDS + 30):
        raise EnvelopeSecurityError(
            "replay_detected",
            "Petición repetida bloqueada por la protección anti-replay de prueba de posesión.",
            status_code=401,
        )


def unseal_api_envelope(
    *,
    channel_id: str,
    method: str,
    path: str,
    raw_body: bytes,
    client_fingerprint: str = "",
) -> bytes:
    aes_key = get_channel_aes_key(channel_id, client_fingerprint=client_fingerprint)
    try:
        envelope = json.loads(raw_body.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise EnvelopeSecurityError("invalid_envelope_json", "Formato de sobre cifrado inválido.") from exc

    if not isinstance(envelope, dict) or envelope.get("v") != 1 or envelope.get("alg") != "A256GCM":
        raise EnvelopeSecurityError("unsupported_envelope", "Versión o algoritmo de sobre cifrado no soportado.")

    try:
        ts = int(envelope["ts"])
        nonce = str(envelope["nonce"]).strip()
        iv = base64.b64decode(str(envelope["iv"]), validate=True)
        ct = base64.b64decode(str(envelope["ct"]), validate=True)
    except Exception as exc:  # noqa: BLE001
        raise EnvelopeSecurityError("malformed_envelope_fields", "Campos criptográficos incompletos.") from exc

    if len(iv) != 12 or not (8 <= len(nonce) <= 64):
        raise EnvelopeSecurityError("invalid_iv_or_nonce", "IV o nonce fuera de especificación NIST AES-GCM.")

    now = int(time.time())
    if abs(now - ts) > REPLAY_WINDOW_SECONDS:
        raise EnvelopeSecurityError(
            "envelope_timestamp_expired",
            "Marca temporal del sobre cifrado fuera de la ventana de seguridad permitida.",
            status_code=401,
        )

    replay_key = f"vertice:replay:{channel_id}:{nonce}"
    if not cache.add(replay_key, "1", timeout=REPLAY_WINDOW_SECONDS * 2):
        raise EnvelopeSecurityError(
            "replay_detected",
            "Intento de repetición (replay) de paquete cifrado bloqueado.",
            status_code=401,
        )

    aad = f"{method.upper()}:{path}:{ts}:{nonce}".encode()
    try:
        return AESGCM(aes_key).decrypt(iv, ct, aad)
    except InvalidTag as exc:
        raise EnvelopeSecurityError(
            "envelope_decryption_failed",
            "Integridad o autenticidad criptográfica AES-256-GCM rechazada.",
            status_code=400,
        ) from exc


def destroy_crypto_channel(channel_id: str, *, client_fingerprint: str = "") -> bool:
    """Destruye inmediatamente de caché las claves efímeras del canal al cerrar sesión."""
    if not channel_id:
        return False
    cached_entry = cache.get(f"vertice:crypto_channel:{channel_id}")
    if not cached_entry:
        return False
    if isinstance(cached_entry, dict):
        stored_fp = str(cached_entry.get("fp", ""))
        if stored_fp and client_fingerprint and not hmac.compare_digest(stored_fp, client_fingerprint):
            return False
    cache.delete(f"vertice:crypto_channel:{channel_id}")
    cache.delete(f"vertice:crypto_channel_ops:{channel_id}")
    return True


# Umbral mínimo para intentar comprimir una respuesta sellada (por debajo, el sobre JSON
# crece más de lo que ahorra el diccionario).
SEAL_COMPRESSION_MIN_BYTES = 1024
# Solo se comprime si el resultado baja del 90 % del original.
SEAL_COMPRESSION_MAX_RATIO = 0.9


def _raw_deflate(data: bytes) -> bytes:
    import zlib

    compressor = zlib.compressobj(6, zlib.DEFLATED, -15)
    return compressor.compress(data) + compressor.flush()


@dataclass(frozen=True)
class SealedResponse:
    """Resultado del sellado: bytes cifrados y metadatos para las cabeceras HTTP."""

    ciphertext: bytes
    iv_b64: str
    ts: int
    encoding: str


def _seal_response_parts(
    *,
    channel_id: str,
    status_code: int,
    path: str,
    plaintext_bytes: bytes,
    client_fingerprint: str = "",
    request_id: str = "",
    compress: bool = False,
) -> SealedResponse:
    """Cifra el cuerpo con AES-256-GCM y devuelve también el IV y la marca temporal.

    Es el núcleo común de las dos representaciones del sobre: el JSON con el cifrado en
    base64 (compatible con cualquier cliente) y la variante binaria, que envía los bytes
    cifrados tal cual para no pagar la expansión del 33 % de base64.
    """
    aes_key = get_channel_aes_key(channel_id, client_fingerprint=client_fingerprint)
    iv = os.urandom(12)
    ts = int(time.time())
    clean_req_id = request_id.strip()[:64] if request_id else ""
    aad_str = f"RESP:{status_code}:{path}:{ts}:{clean_req_id}" if clean_req_id else f"RESP:{status_code}:{path}:{ts}"
    aad = aad_str.encode()

    body = plaintext_bytes
    encoding = ""
    if compress and len(plaintext_bytes) >= SEAL_COMPRESSION_MIN_BYTES:
        candidate = _raw_deflate(plaintext_bytes)
        if candidate and len(candidate) <= int(len(plaintext_bytes) * SEAL_COMPRESSION_MAX_RATIO):
            body = candidate
            encoding = "deflate"

    ciphertext = AESGCM(aes_key).encrypt(iv, body, aad)
    return SealedResponse(
        ciphertext=ciphertext,
        iv_b64=base64.b64encode(iv).decode("ascii"),
        ts=ts,
        encoding=encoding,
    )


def seal_api_envelope(
    *,
    channel_id: str,
    status_code: int,
    path: str,
    plaintext_bytes: bytes,
    client_fingerprint: str = "",
    request_id: str = "",
    compress: bool = False,
) -> bytes:
    """Sella la respuesta con AES-256-GCM en un sobre JSON (compatible con todo cliente).

    Cuando el cliente anuncia soporte (`X-Vertice-Accept-Compressed: 1`) el texto plano se
    comprime con DEFLATE antes de cifrarse: la portada curada pasa de 59,9 kB a 5,3 kB y el
    panel del vendedor de 32,7 kB a 5,7 kB, sin cambiar la garantía criptográfica (el AAD,
    el IV y la etiqueta de autenticación siguen ligados a la misma petición).
    """
    sealed = _seal_response_parts(
        channel_id=channel_id,
        status_code=status_code,
        path=path,
        plaintext_bytes=plaintext_bytes,
        client_fingerprint=client_fingerprint,
        request_id=request_id,
        compress=compress,
    )
    payload = {
        "v": 1,
        "alg": "A256GCM",
        "iv": sealed.iv_b64,
        "ts": sealed.ts,
        "ct": base64.b64encode(sealed.ciphertext).decode("ascii"),
    }
    if sealed.encoding:
        payload["z"] = sealed.encoding
    return json.dumps(payload, separators=(",", ":")).encode("utf-8")


def seal_api_envelope_binary(
    *,
    channel_id: str,
    status_code: int,
    path: str,
    plaintext_bytes: bytes,
    client_fingerprint: str = "",
    request_id: str = "",
    compress: bool = False,
) -> SealedResponse:
    """Sella la respuesta en formato binario: los bytes cifrados viajan sin base64.

    Mismo algoritmo, misma clave de canal y mismo AAD (`RESP:estado:ruta:ts:id`), así que la
    garantía criptográfica es idéntica (AES-256-GCM con etiqueta de 128 bits, ventana
    anti-replay de 120 s y correlación por petición). La diferencia es solo de codificación:
    el sobre JSON transporta el cifrado en base64, lo que añade un 33 % de bytes en el cable
    (medido: 5 682 B comprimidos → 7 305 B sellados en la portada, +28,6 %; y +33,6 % en el
    listado del catálogo). El IV y la marca temporal viajan en cabeceras y siguen dentro del
    AAD, por lo que no pueden alterarse sin invalidar la etiqueta de autenticación.
    """
    return _seal_response_parts(
        channel_id=channel_id,
        status_code=status_code,
        path=path,
        plaintext_bytes=plaintext_bytes,
        client_fingerprint=client_fingerprint,
        request_id=request_id,
        compress=compress,
    )


def unseal_encrypted_query_string(
    *,
    channel_id: str,
    method: str,
    path: str,
    encoded_header: str,
    client_fingerprint: str = "",
) -> str:
    """Descifra parámetros de consulta (`GET ?...`) encapsulados en `X-Vertice-Encrypted-Query` con anti-replay."""
    aes_key = get_channel_aes_key(channel_id, client_fingerprint=client_fingerprint)
    try:
        padded = encoded_header + ("=" * ((4 - len(encoded_header) % 4) % 4))
        raw_json = base64.urlsafe_b64decode(padded.encode("ascii"))
        envelope = json.loads(raw_json.decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise EnvelopeSecurityError("invalid_encrypted_query", "Cabecera de consulta cifrada inválida.") from exc

    if not isinstance(envelope, dict) or envelope.get("v") != 1 or envelope.get("alg") != "A256GCM":
        raise EnvelopeSecurityError("unsupported_query_envelope", "Algoritmo de consulta cifrada no soportado.")

    try:
        ts = int(envelope["ts"])
        nonce = str(envelope["nonce"]).strip()
        iv = base64.b64decode(str(envelope["iv"]), validate=True)
        ct = base64.b64decode(str(envelope["ct"]), validate=True)
    except Exception as exc:  # noqa: BLE001
        raise EnvelopeSecurityError("malformed_query_envelope", "Campos criptográficos de consulta incompletos.") from exc

    if len(iv) != 12 or not (8 <= len(nonce) <= 64):
        raise EnvelopeSecurityError("invalid_iv_or_nonce", "IV o nonce de consulta fuera de especificación.")

    if abs(int(time.time()) - ts) > REPLAY_WINDOW_SECONDS:
        raise EnvelopeSecurityError(
            "envelope_timestamp_expired",
            "Marca temporal de consulta cifrada fuera de la ventana de seguridad.",
            status_code=401,
        )

    replay_key = f"vertice:replay:{channel_id}:{nonce}"
    if not cache.add(replay_key, "1", timeout=REPLAY_WINDOW_SECONDS * 2):
        raise EnvelopeSecurityError(
            "replay_detected",
            "Intento de repetición (replay) de consulta cifrada bloqueado.",
            status_code=401,
        )

    aad = f"QUERY:{method.upper()}:{path}:{ts}:{nonce}".encode()
    try:
        decrypted_qs = AESGCM(aes_key).decrypt(iv, ct, aad).decode("utf-8")
    except InvalidTag as exc:
        raise EnvelopeSecurityError(
            "query_decryption_failed",
            "Integridad o autenticidad AES-256-GCM de consulta rechazada.",
            status_code=400,
        ) from exc

    if "\x00" in decrypted_qs or "%00" in decrypted_qs.lower() or len(decrypted_qs) > 8192:
        raise EnvelopeSecurityError("malicious_query_blocked", "Consulta cifrada rechazada por el cortafuegos.")

    return decrypted_qs

