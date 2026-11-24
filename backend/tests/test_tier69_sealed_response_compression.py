"""Tier 69 — Respuestas selladas comprimidas (DEFLATE antes de AES-256-GCM) con compatibilidad estricta."""

import base64
import json
import zlib

import pytest
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.catalog.models import Brand, ListingImage, VehicleCategory, VehicleListing


def _perform_ecdh_handshake(client: APIClient) -> tuple[str, bytes]:
    client_priv = ec.generate_private_key(ec.SECP256R1())
    client_pub_spki = client_priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    resp = client.post(
        "/api/v1/security/channel/handshake/",
        {"clientPublicKeySpkiB64": base64.b64encode(client_pub_spki).decode("ascii")},
        format="json",
    )
    assert resp.status_code == 200
    body = resp.json()
    channel_id = body["channelId"]
    server_pub = serialization.load_der_public_key(base64.b64decode(body["serverPublicKeySpkiB64"]))
    shared_secret = client_priv.exchange(ec.ECDH(), server_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(shared_secret)
    return channel_id, aes_key


def _open_envelope(raw_body: bytes, aes_key: bytes, status_code: int, path: str) -> tuple[dict, bytes]:
    envelope = json.loads(raw_body.decode("utf-8"))
    assert envelope["alg"] == "A256GCM"
    iv = base64.b64decode(envelope["iv"])
    ct = base64.b64decode(envelope["ct"])
    aad = f"RESP:{status_code}:{path}:{envelope['ts']}".encode()
    plain = AESGCM(aes_key).decrypt(iv, ct, aad)
    if envelope.get("z") == "deflate":
        plain = zlib.decompressobj(-15).decompress(plain)
    return envelope, plain


@pytest.fixture
def tier69_catalog(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    brand, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    from apps.accounts.models import User

    seller = User.objects.create_user(
        email="seller69@verticemotors.es",
        password="SellerPassword69!Secure",
        full_name="Elena Vendedora",
        role_slug="user",
        email_verified=True,
    )
    for idx in range(6):
        listing = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            model_name="Cayenne S",
            title=f"Porsche Cayenne S {idx}",
            slug=f"porsche-cayenne-s-t69-{idx}",
            year=2024,
            mileage_km=12000 + idx,
            power_cv=474,
            fuel_type="gasolina",
            transmission="automatico",
            price_eur=99000 + idx * 1000,
            province="Madrid",
            city="Madrid",
            description=(
                "Unidad nacional con libro de mantenimiento sellado en servicio oficial, "
                "techo panorámico y garantía de fábrica restante."
            ),
            status="published",
        )
        ListingImage.objects.create(
            listing=listing, image_url=f"/media/t69/{idx}.jpg", alt_text=listing.title, display_order=0
        )
    cache.clear()


@pytest.mark.django_db
def test_tier69_sealed_response_is_compressed_only_when_the_client_supports_it(tier69_catalog):
    path = "/api/v1/catalog/home-curated/"
    client = APIClient()
    channel_id, aes_key = _perform_ecdh_handshake(client)

    # 1. Cliente sin soporte: sobre idéntico al formato histórico (sin marca de compresión).
    legacy = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
    )
    assert legacy.status_code == 200
    legacy_env, legacy_plain = _open_envelope(legacy.content, aes_key, 200, path)
    assert "z" not in legacy_env
    assert json.loads(legacy_plain)["featured_vehicles"]

    # 2. Cliente con soporte: se comprime antes de cifrar y se anuncia la codificación.
    compressed = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
        HTTP_X_VERTICE_ACCEPT_COMPRESSED="1",
    )
    assert compressed.status_code == 200
    assert compressed.headers.get("X-Vertice-Content-Encoding") == "deflate"
    env, plain = _open_envelope(compressed.content, aes_key, 200, path)
    assert env["z"] == "deflate"

    # 3. Contenido restaurado byte a byte idéntico y sobre mucho más pequeño en la red.
    assert json.loads(plain) == json.loads(legacy_plain)
    assert len(compressed.content) < len(legacy.content) * 0.5
    assert len(plain) == len(legacy_plain)

    # 4. Los cuerpos pequeños no se comprimen (el sobre crecería).
    small = client.get(
        "/api/v1/auth/csrf/",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
        HTTP_X_VERTICE_ACCEPT_COMPRESSED="1",
    )
    assert small.status_code == 200
    small_env, _ = _open_envelope(small.content, aes_key, 200, "/api/v1/auth/csrf/")
    assert "z" not in small_env


@pytest.mark.django_db
def test_tier69_sealed_compression_preserves_integrity_and_rejects_tampering(tier69_catalog):
    path = "/api/v1/catalog/listings/"
    client = APIClient()
    channel_id, aes_key = _perform_ecdh_handshake(client)
    resp = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
        HTTP_X_VERTICE_ACCEPT_COMPRESSED="1",
    )
    assert resp.status_code == 200
    env, plain = _open_envelope(resp.content, aes_key, 200, path)
    assert len(json.loads(plain)["results"]) >= 6

    # La etiqueta AES-GCM sigue ligada a la petición completa: un AAD distinto no abre el sobre.
    envelope = json.loads(resp.content.decode("utf-8"))
    iv = base64.b64decode(envelope["iv"])
    ct = base64.b64decode(envelope["ct"])
    wrong_aad = f"RESP:200:{path}:{envelope['ts']}:otra-peticion".encode()
    with pytest.raises(InvalidTag):
        AESGCM(aes_key).decrypt(iv, ct, wrong_aad)

    # Y el texto comprimido nunca es JSON válido: un cliente antiguo no puede malinterpretarlo.
    with pytest.raises(ValueError):
        json.loads(AESGCM(aes_key).decrypt(iv, ct, f"RESP:200:{path}:{envelope['ts']}".encode()))
