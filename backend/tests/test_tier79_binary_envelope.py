"""Tier 79: sobre cifrado binario (sin base64) para las respuestas autenticadas.

El sobre JSON clásico transporta el cifrado AES-256-GCM en base64, lo que añade un 33 % de
bytes al contenido ya comprimido. Estas pruebas fijan la nueva representación opcional:

- mismo algoritmo, misma clave de canal, mismo AAD (AES-256-GCM con etiqueta de 128 bits);
- los bytes cifrados viajan tal cual y el IV / marca temporal / codificación van en cabeceras;
- manipular cualquier cabecera invalida la autenticación;
- quien no anuncia la capacidad sigue recibiendo exactamente el sobre JSON de siempre.
"""
from __future__ import annotations

import base64
import gzip
import hashlib
import json

import pyotp
import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from django.test import Client

from apps.accounts.models import User
from vertice_config.crypto import perform_server_ecdh_handshake

LARGE_ENDPOINT = "/api/v1/admin/moderation/listings/"
SMALL_ENDPOINT = "/api/v1/auth/me/"


def _handshake() -> tuple[str, bytes]:
    """Negocia un canal y devuelve (channel_id, clave AES del servidor) para descifrar."""
    private = ec.generate_private_key(ec.SECP256R1())
    public_b64 = base64.b64encode(
        private.public_key().public_bytes(
            encoding=serialization.Encoding.DER,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")
    payload = perform_server_ecdh_handshake(public_b64)
    channel_id = payload["channelId"]
    server_pub = serialization.load_der_public_key(
        base64.b64decode(payload["serverPublicKeySpkiB64"])
    )
    shared = private.exchange(ec.ECDH(), server_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode(),
        info=b"vertice-api-channel-v1",
    ).derive(shared)
    return channel_id, aes_key


def _decrypt(
    aes_key: bytes,
    iv_b64: str,
    ciphertext: bytes,
    status: int,
    path: str,
    ts: int,
    req_id: str = "",
    encoding: str = "",
) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    aad = f"RESP:{status}:{path}:{ts}:{req_id}" if req_id else f"RESP:{status}:{path}:{ts}"
    plain = AESGCM(aes_key).decrypt(base64.b64decode(iv_b64), ciphertext, aad.encode())
    if encoding == "deflate":
        import zlib

        plain = zlib.decompress(plain, -15)
    return json.loads(plain.decode("utf-8"))


@pytest.fixture()
def admin_session(db):
    """Sesión administrativa autenticada por API (login + MFA)."""
    from django.core.management import call_command

    call_command("seed_vertice", with_demo_data=True)
    cache.clear()
    user = User.objects.get(email="admin.demo@verticemotors.local")
    client = Client()
    login = client.post(
        "/api/v1/auth/login/",
        data=json.dumps(
            {"email": user.email, "password": "VerticeDemo!2026#Adm"}
        ),
        content_type="application/json",
    )
    assert login.status_code == 200
    verify = client.post(
        "/api/v1/auth/mfa/verify/",
        data=json.dumps({"code": pyotp.TOTP(user.mfa_secret).now()}),
        content_type="application/json",
    )
    assert verify.status_code == 200
    return client


def _binary_get(client: Client, path: str, channel_id: str, *, compress: bool = True):
    headers = {
        "HTTP_X_VERTICE_CHANNEL": channel_id,
        "HTTP_X_VERTICE_ACCEPT_ENCRYPTED": "1",
        "HTTP_X_VERTICE_ACCEPT_BINARY": "1",
    }
    if compress:
        headers["HTTP_X_VERTICE_ACCEPT_COMPRESSED"] = "1"
    return client.get(path, **headers)


@pytest.mark.django_db
def test_binary_envelope_roundtrip_and_size(admin_session):
    channel_id, aes_key = _handshake()
    response = _binary_get(admin_session, LARGE_ENDPOINT, channel_id)

    assert response.status_code == 200
    assert response["X-Vertice-Encrypted"] == "1"
    assert response["X-Vertice-Sealed-Format"] == "bin-v1"
    assert response["Content-Type"].startswith("application/octet-stream")
    # El cuerpo son bytes cifrados: no es JSON ni lleva base64.
    assert not response.content.startswith(b"{")
    decoded = _decrypt(
        aes_key,
        response["X-Vertice-Sealed-IV"],
        response.content,
        200,
        LARGE_ENDPOINT,
        int(response["X-Vertice-Sealed-Ts"]),
        encoding=response.get("X-Vertice-Sealed-Encoding", ""),
    )
    assert isinstance(decoded["results"], list) and decoded["results"]

    # La huella SHA-256 cubre exactamente los bytes que viajan (el sobre, no el JSON).
    assert response["X-Vertice-Content-SHA256"] == hashlib.sha256(response.content).hexdigest()

    # Y pesa menos que el mismo contenido en claro y que el sobre JSON equivalente.
    plain = admin_session.get(LARGE_ENDPOINT, HTTP_ACCEPT_ENCODING="identity")
    assert len(response.content) < len(plain.content)
    assert len(response.content) < len(gzip.compress(plain.content, 5, mtime=0)) * 1.05


@pytest.mark.django_db
def test_binary_envelope_encoding_header_matches_payload(admin_session):
    channel_id, aes_key = _handshake()
    compressed = _binary_get(admin_session, LARGE_ENDPOINT, channel_id, compress=True)
    assert compressed["X-Vertice-Sealed-Encoding"] == "deflate"
    assert compressed["X-Vertice-Content-Encoding"] == "deflate"

    plain = _binary_get(admin_session, LARGE_ENDPOINT, channel_id, compress=False)
    assert plain.get("X-Vertice-Sealed-Encoding") is None
    assert plain.get("X-Vertice-Content-Encoding") is None
    # Sin compresión el cuerpo son los bytes del JSON cifrados: se descifra igual.
    decoded = _decrypt(
        aes_key,
        plain["X-Vertice-Sealed-IV"],
        plain.content,
        200,
        LARGE_ENDPOINT,
        int(plain["X-Vertice-Sealed-Ts"]),
    )
    assert decoded["results"]


@pytest.mark.django_db
def test_tampering_with_headers_breaks_authentication(admin_session):
    from cryptography.exceptions import InvalidTag

    channel_id, aes_key = _handshake()
    response = _binary_get(admin_session, SMALL_ENDPOINT, channel_id)
    iv = response["X-Vertice-Sealed-IV"]

    # IV alterado (un byte distinto, mismo tamaño).
    raw = bytearray(base64.b64decode(iv))
    raw[0] ^= 0x01
    with pytest.raises(InvalidTag):
        _decrypt(aes_key, base64.b64encode(bytes(raw)).decode(), response.content, 200, SMALL_ENDPOINT, int(response["X-Vertice-Sealed-Ts"]))

    # Marca temporal alterada: el AAD cambia y la etiqueta deja de validar.
    with pytest.raises(InvalidTag):
        _decrypt(aes_key, iv, response.content, 200, SMALL_ENDPOINT, int(response["X-Vertice-Sealed-Ts"]) + 1)


@pytest.mark.django_db
def test_json_envelope_remains_the_default(admin_session):
    channel_id, _ = _handshake()
    response = admin_session.get(
        SMALL_ENDPOINT,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
    )
    assert response.status_code == 200
    assert response.get("X-Vertice-Sealed-Format") is None
    assert response["Content-Type"].startswith("application/json")
    envelope = json.loads(response.content)
    assert set(envelope) >= {"v", "alg", "iv", "ts", "ct"}
    assert envelope["alg"] == "A256GCM"


@pytest.mark.django_db
def test_anonymous_public_reads_are_not_affected(db):
    cache.clear()
    client = Client()
    response = client.get("/api/v1/catalog/metadata/")
    assert response.status_code == 200
    assert response.get("X-Vertice-Encrypted") is None
    assert response.get("X-Vertice-Sealed-Format") is None
