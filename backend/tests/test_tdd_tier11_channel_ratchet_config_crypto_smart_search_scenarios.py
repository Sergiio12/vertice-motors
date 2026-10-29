"""
TDD Tier 11:
1. Rotación automática de secreto hacia adelante (Forward Secrecy Ratchet) por límite de operaciones en canal ECDH
   (`API_CHANNEL_MAX_OPS` -> `HTTP 401 channel_ratchet_required`) y cifrado AEAD `AES-256-GCM` en reposo de
   `PlatformConfigState.{published_config,draft_config}` y `PlatformConfigVersion.{snapshot,published_by_identifier}` (`30` columnas AEAD rotables).
2. Buscador inteligente en lenguaje cotidiano 100 % Backend (`POST /api/v1/catalog/smart-search/`) que traduce frases
   naturales de usuarios sin conocimientos técnicos en filtros SQL verificados, chips legibles y resultados inmediatos.
3. Comparativa instantánea de escenarios de financiación 100 % Backend (`GET /api/v1/catalog/listings/<slug>/financing-scenarios/`)
   con planes a 36, 60 y 84 meses calculados con precisión `Decimal` y solver Newton-Raphson de TAE.
"""
from __future__ import annotations

import base64
import json
import os
import time

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from django.core.management import call_command
from django.db.models import CharField, F, Value
from django.db.models.functions import Coalesce
from django.test import override_settings

from apps.catalog.models import VehicleListing
from apps.platform_config.models import PlatformConfigState, PlatformConfigVersion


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


def _sealed_post(client, path: str, payload: dict, channel_id: str, aes_key: bytes):
    iv = os.urandom(12)
    ts = int(time.time())
    nonce = os.urandom(16).hex()
    ct = AESGCM(aes_key).encrypt(
        iv,
        json.dumps(payload).encode("utf-8"),
        f"POST:{path}:{ts}:{nonce}".encode(),
    )
    env = json.dumps(
        {
            "v": 1,
            "alg": "A256GCM",
            "iv": base64.b64encode(iv).decode("ascii"),
            "ts": ts,
            "nonce": nonce,
            "ct": base64.b64encode(ct).decode("ascii"),
        }
    )
    return client.post(
        path,
        data=env,
        content_type="application/json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
    )


@pytest.mark.django_db
def test_forward_secrecy_channel_ratchet_and_encrypted_platform_config_columns(client):
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")

    raw_state = (
        PlatformConfigState.objects.annotate(
            raw_pub=Coalesce(F("published_config"), Value(""), output_field=CharField()),
            raw_draft=Coalesce(F("draft_config"), Value(""), output_field=CharField()),
        )
        .values("raw_pub", "raw_draft")
        .first()
    )
    assert raw_state is not None
    assert raw_state["raw_pub"].startswith("enc:v1:")
    assert raw_state["raw_draft"].startswith("enc:v1:")

    raw_ver = (
        PlatformConfigVersion.objects.annotate(
            raw_snap=Coalesce(F("snapshot"), Value(""), output_field=CharField()),
            raw_author=Coalesce(F("published_by_identifier"), Value(""), output_field=CharField()),
        )
        .values("raw_snap", "raw_author")
        .first()
    )
    assert raw_ver is not None
    assert raw_ver["raw_snap"].startswith("enc:v1:")
    assert raw_ver["raw_author"].startswith("enc:v1:")

    with override_settings(API_CHANNEL_MAX_OPS=2):
        channel_id, aes_key = _handshake(client)
        r1 = _sealed_post(client, "/api/v1/catalog/affordability/", {"max_monthly_eur": 350}, channel_id, aes_key)
        assert r1.status_code == 200
        r2 = _sealed_post(client, "/api/v1/catalog/affordability/", {"max_monthly_eur": 420}, channel_id, aes_key)
        assert r2.status_code == 200
        # Al superar el presupuesto de operaciones criptográficas del canal, exige re-negociar par efímero ECDH
        r3 = _sealed_post(client, "/api/v1/catalog/affordability/", {"max_monthly_eur": 500}, channel_id, aes_key)
        assert r3.status_code == 401
        assert r3.json()["error"]["code"] == "channel_ratchet_required"


@pytest.mark.django_db
def test_natural_language_smart_search_parses_spanish_intent_on_backend(client):
    call_command("seed_vertice", "--with-demo-data")
    resp = client.post(
        "/api/v1/catalog/smart-search/",
        data=json.dumps(
            {
                "query_es": "Busco un coche eléctrico o híbrido automático en Madrid por menos de 130.000 euros"
            }
        ),
        content_type="application/json",
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["understood_filters"]["transmission"] == "automatico"
    assert data["understood_filters"]["province"] == "Madrid"
    assert data["understood_filters"]["max_price"] == 130000
    assert len(data["detected_chips"]) >= 3
    assert "Madrid" in data["interpretation_es"]
    assert isinstance(data["results"], list)

    resp_monthly = client.post(
        "/api/v1/catalog/smart-search/",
        data=json.dumps({"query_es": "SUV automático hasta 450 euros al mes"}),
        content_type="application/json",
    )
    assert resp_monthly.status_code == 200
    assert resp_monthly.json()["understood_filters"]["max_monthly_eur"] == 450


@pytest.mark.django_db
def test_server_financing_scenarios_returns_36_60_84_month_plans_with_tae(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.filter(status="published").first()
    assert listing is not None

    resp = client.get(f"/api/v1/catalog/listings/{listing.slug}/financing-scenarios/?down_payment_pct=20")
    assert resp.status_code == 200
    data = resp.json()
    scenarios = data["scenarios"]
    assert [s["months"] for s in scenarios] == [36, 60, 84]
    assert scenarios[0]["monthly_installment_eur"] > scenarios[1]["monthly_installment_eur"] > scenarios[2]["monthly_installment_eur"]
    assert scenarios[0]["total_cost_of_credit_eur"] < scenarios[2]["total_cost_of_credit_eur"]
    assert all(s["tae_pct"] > 0 and len(s["badge_es"]) > 4 for s in scenarios)
