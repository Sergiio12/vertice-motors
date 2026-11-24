"""
TDD Tier 16 — Comprobador 100 % Backend de Movilidad Urbana ZBE / Aparcamiento SER
y Exportación CSV de Vendedor sobre Canal Cifrado E2E Obligatorio.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
import uuid

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.management import call_command
from django.test import override_settings

from apps.accounts.models import User
from apps.catalog.models import VehicleListing


def _negotiate_channel(client, ua: str) -> tuple[str, bytes, bytes]:
    cli_priv = ec.generate_private_key(ec.SECP256R1())
    cli_spki_b64 = base64.b64encode(
        cli_priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")
    hs = client.post(
        "/api/v1/security/channel/handshake/",
        data=json.dumps({"clientPublicKeySpkiB64": cli_spki_b64}),
        content_type="application/json",
        HTTP_USER_AGENT=ua,
    )
    assert hs.status_code == 200
    hs_json = hs.json()
    channel_id = hs_json["channelId"]
    srv_pub = serialization.load_der_public_key(base64.b64decode(hs_json["serverPublicKeySpkiB64"]))
    shared = cli_priv.exchange(ec.ECDH(), srv_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode(),
        info=b"vertice-api-channel-v1",
    ).derive(shared)
    mac_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode(),
        info=b"vertice-api-request-mac-v1",
    ).derive(shared)
    return channel_id, aes_key, mac_key


def _seal_query(qs: str, aes_key: bytes, method: str, path: str) -> str:
    iv = os.urandom(12)
    ts = int(time.time())
    nonce = uuid.uuid4().hex
    aad = f"QUERY:{method.upper()}:{path}:{ts}:{nonce}".encode()
    ct = AESGCM(aes_key).encrypt(iv, qs.encode(), aad)
    raw = json.dumps(
        {
            "v": 1,
            "alg": "A256GCM",
            "ts": ts,
            "nonce": nonce,
            "iv": base64.b64encode(iv).decode("ascii"),
            "ct": base64.b64encode(ct).decode("ascii"),
        },
        separators=(",", ":"),
    ).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _decrypt_envelope(envelope: dict, aes_key: bytes, status_code: int, path: str, req_id: str) -> dict:
    iv = base64.b64decode(envelope["iv"])
    ct = base64.b64decode(envelope["ct"])
    aad = f"RESP:{status_code}:{path}:{envelope['ts']}:{req_id}".encode()
    plain = AESGCM(aes_key).decrypt(iv, ct, aad)
    return json.loads(plain.decode("utf-8"))


@pytest.mark.django_db
def test_zbe_urban_mobility_checker_100_percent_backend(client):
    """
    POST /api/v1/catalog/listings/<slug>/zbe-mobility-check/ calcula íntegramente en Django:
    - Acceso ZBE por municipio español (Madrid, Barcelona, Cáceres, etc.) según distintivo DGT y categoría.
    - Bonificación en aparcamiento regulado SER/ORA (%) y en impuesto municipal IVTM (%).
    - Ahorro urbano anual estimado (€/año) sin aritmética en el navegador.
    """
    call_command("seed_vertice", "--with-demo-data")
    ev_listing = VehicleListing.objects.filter(status="published", fuel_type="electrico").first()
    c_listing = VehicleListing.objects.filter(status="published", fuel_type="gasolina", year__gte=2015).first()
    assert ev_listing is not None and c_listing is not None

    ev_resp = client.post(
        f"/api/v1/catalog/listings/{ev_listing.slug}/zbe-mobility-check/",
        data=json.dumps({"city": "Madrid", "parks_on_street": True}),
        content_type="application/json",
    )
    assert ev_resp.status_code == 200
    ev_data = ev_resp.json()
    assert ev_data["city"] == "Madrid"
    assert ev_data["access_status"] == "libre_total"
    assert ev_data["ser_parking_discount_pct"] == 100
    assert ev_data["ivtm_tax_discount_pct"] == 75
    assert ev_data["estimated_annual_urban_saving_eur"] > 300
    assert "Madrid" in ev_data["explanation_es"]

    c_caceres_resp = client.post(
        f"/api/v1/catalog/listings/{c_listing.slug}/zbe-mobility-check/",
        data=json.dumps({"city": "Cáceres", "parks_on_street": False}),
        content_type="application/json",
    )
    assert c_caceres_resp.status_code == 200
    c_caceres = c_caceres_resp.json()
    assert c_caceres["city"] == "Cáceres"
    assert c_caceres["access_status"] in {"permitido_bonificado", "permitido_condicionado", "libre_total"}
    assert "Cáceres" in c_caceres["explanation_es"]


@pytest.mark.django_db
@override_settings(API_REQUIRE_ENCRYPTED_CHANNEL=True)
def test_encrypted_seller_csv_export_over_mandatory_crypto_channel(client):
    """
    Con API_REQUIRE_ENCRYPTED_CHANNEL=True:
    1. Una navegación directa sin canal cifrado a GET /api/v1/seller/listings/export-csv/ recibe HTTP 426.
    2. Una petición autenticada con canal ECDH + X-Vertice-Encrypted-Query (enc_csv=1) + X-Vertice-Request-MAC
       devuelve el CSV cifrado de extremo a extremo (AES-256-GCM) listo para descarga segura en el navegador.
    """
    call_command("seed_vertice", "--with-demo-data")
    seller = User.objects.get(email="vendedor.demo@verticemotors.local")
    client.force_login(seller)

    raw_resp = client.get("/api/v1/seller/listings/export-csv/")
    assert raw_resp.status_code == 426

    ua = "PytestTier16CsvCrypto/1.0"
    channel_id, aes_key, mac_key = _negotiate_channel(client, ua)
    path = "/api/v1/seller/listings/export-csv/"
    enc_qs = _seal_query("enc_csv=1", aes_key, "GET", path)
    req_id = f"vreq-t16-{uuid.uuid4().hex[:12]}"
    ts = int(time.time())
    mac_hex = hmac.new(mac_key, f"GET:{path}:{req_id}:{ts}".encode(), hashlib.sha256).hexdigest()

    sec_resp = client.get(
        path,
        HTTP_USER_AGENT=ua,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED_QUERY=enc_qs,
        HTTP_X_VERTICE_REQUEST_ID=req_id,
        HTTP_X_VERTICE_REQUEST_MAC=f"{ts}.{mac_hex}",
    )
    assert sec_resp.status_code == 200
    decrypted = _decrypt_envelope(sec_resp.json(), aes_key, 200, path, req_id)
    assert decrypted["filename"].endswith(".csv")
    assert decrypted["rows_count"] >= 1
    assert "category_slug,brand_slug,model_name" in decrypted["csv_content"]
