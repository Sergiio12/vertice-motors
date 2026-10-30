"""
Suite TDD Tier 7:
1. Túnel criptográfico AES-256-GCM para parámetros GET (`X-Vertice-Encrypted-Query`) con protección anti-replay, limitación de tasa en handshake ECDH (`429`) y cifrado en reposo de `VehicleListing.moderation_notes`.
2. Indicador oficial de precio de mercado 100 % en servidor (`price_indicator`), motor de alternativas similares (`GET /api/v1/catalog/listings/<slug>/similar/`) y pulso comercial en tiempo real (`GET /api/v1/catalog/pulse/`).
3. Resumen ejecutivo comercial para el vendedor en servidor (`GET /api/v1/seller/dashboard-summary/`) con aislamiento estricto por propietario.
"""
from __future__ import annotations

import base64
import json
import os
import secrets
import time
from datetime import timedelta

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    Favorite,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)


def _handshake_channel(client: APIClient) -> tuple[str, bytes]:
    cli_priv = ec.generate_private_key(ec.SECP256R1())
    cli_pub_b64 = base64.b64encode(
        cli_priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")
    resp = client.post(
        "/api/v1/security/channel/handshake/",
        {"clientPublicKeySpkiB64": cli_pub_b64},
        format="json",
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
def test_encrypted_query_string_tunnel_and_handshake_rate_limit_and_moderation_notes_encryption(settings):
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")

    # 1. `moderation_notes` cifradas con AES-256-GCM en reposo
    listing = VehicleListing.objects.filter(status="published").first()
    assert listing is not None
    listing.moderation_notes = "Observación reservada de moderación: verificar bastidor WPOZZZ99ZTS."
    listing.save(update_fields=["moderation_notes"])

    with connection.cursor() as cur:
        cur.execute("SELECT moderation_notes FROM catalog_vehiclelisting WHERE id = %s", [listing.pk])
        (raw_mod_notes,) = cur.fetchone()
        assert str(raw_mod_notes).startswith("enc:v1:")
        assert "WPOZZZ99ZTS" not in str(raw_mod_notes)

    listing.refresh_from_db()
    assert "WPOZZZ99ZTS" in listing.moderation_notes

    # 2. Túnel criptográfico de parámetros GET (`X-Vertice-Encrypted-Query`) sin parámetros en URL
    client = APIClient()
    channel_id, aes_key = _handshake_channel(client)

    path = "/api/v1/catalog/listings/"
    plain_qs = "category=motos&max_monthly_eur=600"
    iv = os.urandom(12)
    ts = int(time.time())
    nonce = secrets.token_urlsafe(16)
    aad = f"QUERY:GET:{path}:{ts}:{nonce}".encode()
    ct = AESGCM(aes_key).encrypt(iv, plain_qs.encode("utf-8"), aad)
    enc_query_token = base64.urlsafe_b64encode(
        json.dumps(
            {
                "v": 1,
                "alg": "A256GCM",
                "ts": ts,
                "nonce": nonce,
                "iv": base64.b64encode(iv).decode("ascii"),
                "ct": base64.b64encode(ct).decode("ascii"),
            },
            separators=(",", ":"),
        ).encode("utf-8")
    ).decode("ascii")

    resp = client.get(
        path,  # URL limpia en red: cero parámetros expuestos en texto plano
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED_QUERY=enc_query_token,
        HTTP_X_VERTICE_ACCEPT_ENCRYPTED="1",
    )
    assert resp.status_code == 200
    assert resp["X-Vertice-Encrypted"] == "1"
    assert "no-store" in resp["Cache-Control"]

    env = json.loads(resp.content.decode("utf-8"))
    decrypted_bytes = AESGCM(aes_key).decrypt(
        base64.b64decode(env["iv"]),
        base64.b64decode(env["ct"]),
        f"RESP:200:{path}:{env['ts']}".encode(),
    )
    payload = json.loads(decrypted_bytes.decode("utf-8"))
    assert payload["count"] >= 1
    assert all(r["category_slug"] == "motos" and r["monthly_from_eur"] <= 600 for r in payload["results"])

    # Anti-replay: reutilizar el mismo token de consulta cifrada se bloquea con HTTP 401
    replay_resp = client.get(
        path,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED_QUERY=enc_query_token,
    )
    assert replay_resp.status_code == 401
    assert replay_resp.json()["error"]["code"] == "replay_detected"

    # 3. Limitación de tasa en handshake criptográfico para prevenir agotamiento asimétrico ECDH
    cache.clear()
    settings.API_HANDSHAKE_RATE_LIMIT_PER_MIN = 3
    cli_priv = ec.generate_private_key(ec.SECP256R1())
    pub_b64 = base64.b64encode(
        cli_priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")
    for _ in range(3):
        ok_hs = client.post(
            "/api/v1/security/channel/handshake/",
            {"clientPublicKeySpkiB64": pub_b64},
            format="json",
            REMOTE_ADDR="198.51.100.77",
        )
        assert ok_hs.status_code == 200

    throttled_hs = client.post(
        "/api/v1/security/channel/handshake/",
        {"clientPublicKeySpkiB64": pub_b64},
        format="json",
        REMOTE_ADDR="198.51.100.77",
    )
    assert throttled_hs.status_code == 429
    assert throttled_hs.json()["error"]["code"] == "handshake_rate_limited"


@pytest.mark.django_db
def test_server_market_price_indicator_and_similar_vehicles_and_storefront_pulse():
    call_command("seed_vertice", "--with-demo-data")
    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    cat_cars = VehicleCategory.objects.get(slug="coches")
    brand_porsche = Brand.objects.get(slug="porsche")

    bargain_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="Macan S",
        title="Porsche Macan S Oportunidad",
        status="published",
        year=2025,
        price_eur=42900,
        mileage_km=8000,
        power_cv=380,
        fuel_type="gasolina",
        transmission="automatico",
        province="Cáceres",
        city="Cáceres",
        description="Unidad nacional en estado de reestreno.",
        published_at=timezone.now(),
    )
    ListingPriceHistory.objects.create(
        listing=bargain_car,
        previous_price_eur=46900,
        new_price_eur=42900,
    )

    client = APIClient()

    # 1. Indicador oficial de precio de mercado (`price_indicator`) calculado en servidor
    det_resp = client.get(f"/api/v1/catalog/listings/{bargain_car.slug}/")
    assert det_resp.status_code == 200
    dbody = det_resp.json()
    assert "price_indicator" in dbody
    assert dbody["price_indicator"]["tier"] in ("great_deal", "good_price")
    assert dbody["price_indicator"]["label"] in ("Precio excelente", "Buen precio")
    assert dbody["price_indicator"]["deviation_pct"] < 0
    assert len(dbody["price_indicator"]["explanation_es"]) > 15

    # 2. Motor de alternativas similares (`GET /api/v1/catalog/listings/<slug>/similar/`)
    sim_resp = client.get(f"/api/v1/catalog/listings/{bargain_car.slug}/similar/")
    assert sim_resp.status_code == 200
    sbody = sim_resp.json()
    assert isinstance(sbody["results"], list)
    assert len(sbody["results"]) >= 1
    assert all(item["slug"] != bargain_car.slug for item in sbody["results"])
    assert all("affinity_reason_es" in item and len(item["affinity_reason_es"]) > 10 for item in sbody["results"])

    # 3. Pulso comercial de portada en tiempo real (`GET /api/v1/catalog/pulse/`)
    pulse_resp = client.get("/api/v1/catalog/pulse/")
    assert pulse_resp.status_code == 200
    pulse = pulse_resp.json()
    assert pulse["published_total"] >= 3
    assert pulse["min_monthly_from_eur"] > 0
    assert pulse["recent_price_drops_count"] >= 1
    assert any(h["slug"] == bargain_car.slug for h in pulse["price_drop_highlights"])
    assert len(pulse["categories_summary"]) >= 2


@pytest.mark.django_db
def test_authenticated_seller_dashboard_commercial_summary():
    call_command("seed_vertice", "--with-demo-data")
    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert seller is not None and buyer is not None

    seller_listing = VehicleListing.objects.filter(owner=seller, status="published").first()
    assert seller_listing is not None

    Favorite.objects.get_or_create(user=buyer, listing=seller_listing)
    SellerContactRequest.objects.create(
        listing=seller_listing,
        sender_name="Comprador Interesado",
        sender_email="comprador@test.local",
        sender_phone="+34 600 111 222",
        topic="Estado general",
        message="¿Sigue disponible para verlo este viernes por la tarde?",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=seller_listing,
        requester_user=buyer,
        requester_name="Comprador Interesado",
        requester_email="comprador@test.local",
        requester_phone="+34 600 111 222",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
        status="pending",
    )

    anon_client = APIClient()
    assert anon_client.get("/api/v1/seller/dashboard-summary/").status_code in (401, 403)

    auth_client = APIClient()
    auth_client.force_authenticate(user=seller)
    sum_resp = auth_client.get("/api/v1/seller/dashboard-summary/")
    assert sum_resp.status_code == 200
    sdata = sum_resp.json()
    assert sdata["published_count"] >= 1
    assert sdata["total_portfolio_eur"] >= seller_listing.price_eur
    assert sdata["favorites_received_count"] >= 1
    assert sdata["unanswered_inquiries_count"] >= 1
    assert sdata["pending_appointments_count"] >= 1
    assert isinstance(sdata["action_tips_es"], list) and len(sdata["action_tips_es"]) >= 1
