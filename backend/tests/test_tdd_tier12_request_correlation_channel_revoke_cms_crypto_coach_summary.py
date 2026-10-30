"""
TDD Tier 12:
1. Vinculación criptográfica 1-a-1 Petición-Respuesta (`X-Vertice-Request-Id` integrado en `AAD` del sobre `AES-256-GCM`),
   destrucción explícita de clave efímera de canal en servidor (`POST /api/v1/security/channel/revoke/`) al cerrar sesión,
   y cifrado AEAD `AES-256-GCM` en reposo de `PublicPage.body_markdown` y `FaqItem.answer` (`32` columnas AEAD rotables).
2. Asesor comercial 100 % Backend de calidad de anuncio para vendedores (`GET /api/v1/seller/listings/<uuid>/quality-score/`)
   con puntuación objetiva, puntos fuertes y mejoras concretas en español llano.
3. Ficha resumen ejecutiva 100 % Backend en texto llano (`GET /api/v1/catalog/listings/<slug>/summary-sheet/`)
   lista para compartir con familiares o mecánico de confianza sin tecnicismos.
"""
from __future__ import annotations

import base64
import json

import pytest
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from django.core.management import call_command
from django.db.models import CharField, F, Value
from django.db.models.functions import Coalesce

from apps.accounts.models import User
from apps.catalog.models import VehicleListing
from apps.cms.models import FaqItem, PublicPage


def _handshake(client):
    cli_priv = ec.generate_private_key(ec.SECP256R1())
    cli_spki_b64 = base64.b64encode(
        cli_priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")
    resp = client.post(
        "/api/v1/security/channel/handshake/",
        data=json.dumps({"clientPublicKeySpkiB64": cli_spki_b64}),
        content_type="application/json",
    )
    assert resp.status_code == 200
    body = resp.json()
    channel_id = body["channelId"]
    srv_pub = serialization.load_der_public_key(base64.b64decode(body["serverPublicKeySpkiB64"]))
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(cli_priv.exchange(ec.ECDH(), srv_pub))
    return channel_id, aes_key


@pytest.mark.django_db
def test_request_id_response_aad_binding_channel_revoke_and_cms_aead_encryption(client):
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")

    raw_page = (
        PublicPage.objects.annotate(
            raw_body=Coalesce(F("body_markdown"), Value(""), output_field=CharField())
        )
        .values_list("raw_body", flat=True)
        .first()
    )
    assert raw_page is not None and raw_page.startswith("enc:v1:")

    raw_faq = (
        FaqItem.objects.annotate(
            raw_ans=Coalesce(F("answer"), Value(""), output_field=CharField())
        )
        .values_list("raw_ans", flat=True)
        .first()
    )
    assert raw_faq is not None and raw_faq.startswith("enc:v1:")

    channel_id, aes_key = _handshake(client)
    req_id = "req-corr-0011223344556677"
    path = "/api/v1/catalog/pulse/"
    resp = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
        HTTP_X_VERTICE_REQUEST_ID=req_id,
    )
    assert resp.status_code == 200
    assert resp["X-Vertice-Request-Id"] == req_id
    env = resp.json()

    # Intentar descifrar usando otro request_id falla criptográficamente (InvalidTag)
    with pytest.raises(InvalidTag):
        AESGCM(aes_key).decrypt(
            base64.b64decode(env["iv"]),
            base64.b64decode(env["ct"]),
            f"RESP:200:{path}:{env['ts']}:req-corr-otro-distinto".encode(),
        )

    # Con el request_id exacto que originó la petición, descifra con autenticidad plena
    pt = AESGCM(aes_key).decrypt(
        base64.b64decode(env["iv"]),
        base64.b64decode(env["ct"]),
        f"RESP:200:{path}:{env['ts']}:{req_id}".encode(),
    )
    assert json.loads(pt.decode("utf-8"))["published_total"] >= 1

    # Destrucción explícita del canal efímero al cerrar sesión
    rev_resp = client.post(
        "/api/v1/security/channel/revoke/",
        data=json.dumps({}),
        content_type="application/json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
    )
    assert rev_resp.status_code == 200
    assert rev_resp.json()["revoked"] is True

    # Cualquier intento posterior de usar el canal revocado falla con 401 channel_expired
    after_rev = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
    )
    assert after_rev.status_code == 401
    assert after_rev.json()["error"]["code"] == "channel_expired"


@pytest.mark.django_db
def test_seller_listing_quality_score_coach_computed_100_percent_on_backend(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.select_related("owner").first()
    assert listing is not None
    other_buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert other_buyer is not None

    # Un tercero jamás puede consultar el diagnóstico privado del anuncio del vendedor
    client.force_login(other_buyer)
    denied = client.get(f"/api/v1/seller/listings/{listing.public_id}/quality-score/")
    assert denied.status_code == 404

    # El propietario recibe puntuación 0-100, nivel claro y recomendaciones accionables
    client.force_login(listing.owner)
    ok = client.get(f"/api/v1/seller/listings/{listing.public_id}/quality-score/")
    assert ok.status_code == 200
    data = ok.json()
    assert 0 <= data["score_pct"] <= 100
    assert len(data["grade_label_es"]) > 5
    assert isinstance(data["completed_strengths_es"], list)
    assert isinstance(data["next_improvements_es"], list)


@pytest.mark.django_db
def test_buyer_plain_spanish_summary_sheet_generated_on_backend(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.filter(status="published").first()
    assert listing is not None

    resp = client.get(f"/api/v1/catalog/listings/{listing.slug}/summary-sheet/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["filename"].endswith(".txt")
    assert listing.title in data["plain_text_summary_es"]
    assert "VÉRTICE Motors" in data["plain_text_summary_es"]
    assert data["highlights"]["price_eur"] == listing.price_eur
    assert data["highlights"]["monthly_from_eur"] > 0
    assert data["highlights"]["annual_tco_eur"] > 0
