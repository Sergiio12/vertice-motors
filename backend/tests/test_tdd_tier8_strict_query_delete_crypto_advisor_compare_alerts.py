"""
TDD Tier 8 — Endurecimiento Criptográfico Estricto (Bloqueo Query Plano, DELETE Cifrado, Alertas AEAD),
Asesor Guiado 100 % Backend (/advisor/) y Comparador Ejecutivo con TCO + Veredicto (/compare/).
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

from apps.accounts.models import User
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from apps.notifications.models import InAppNotification, SavedSearchAlert


def _negotiate_ecdh_channel(client) -> tuple[str, bytes]:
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
    payload = resp.json()
    channel_id = payload["channelId"]
    srv_pub = serialization.load_der_public_key(base64.b64decode(payload["serverPublicKeySpkiB64"]))
    shared = cli_priv.exchange(ec.ECDH(), srv_pub)
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(shared)
    return channel_id, aes_key


@pytest.mark.django_db
def test_strict_encrypted_query_enforcement_delete_envelope_and_encrypted_saved_alerts(client):
    """
    1. Con API_REQUIRE_ENCRYPTED_CHANNEL=True, enviar ?q=... en texto plano en la URL devuelve 426
       (plaintext_query_forbidden) incluso si incluye X-Vertice-Channel válido.
    2. Peticiones DELETE con cuerpo JSON cifrado AES-256-GCM se abren simétricamente en el middleware.
    3. SavedSearchAlert.query_text, SavedSearchAlert.dynamic_filters e InAppNotification.metadata
       se almacenan cifrados con AES-256-GCM ('enc:v1:...') en base de datos.
    """
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")
    buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert buyer is not None
    alert = SavedSearchAlert.objects.create(
        user=buyer,
        name="Alerta privada",
        category_slug="coches",
        query_text="Taycan Blindado Ejecutivo",
        dynamic_filters={"carroceria": "Berlina", "autonomia_min": 450},
    )
    notif = InAppNotification.objects.create(
        recipient=buyer,
        category="saved_search_match",
        title="Coincidencia encontrada",
        body="Nueva unidad disponible.",
        metadata={"secret_search_ref": "VIP-9912"},
    )

    raw_alert = (
        SavedSearchAlert.objects.filter(pk=alert.pk)
        .annotate(
            raw_q=Coalesce(F("query_text"), Value(""), output_field=CharField()),
            raw_dyn=Coalesce(F("dynamic_filters"), Value(""), output_field=CharField()),
        )
        .values("raw_q", "raw_dyn")
        .first()
    )
    assert raw_alert is not None
    assert raw_alert["raw_q"].startswith("enc:v1:")
    assert "Blindado" not in raw_alert["raw_q"]
    assert raw_alert["raw_dyn"].startswith("enc:v1:")
    assert "Berlina" not in raw_alert["raw_dyn"]

    raw_notif = (
        InAppNotification.objects.filter(pk=notif.pk)
        .annotate(raw_meta=Coalesce(F("metadata"), Value(""), output_field=CharField()))
        .values_list("raw_meta", flat=True)
        .first()
    )
    assert raw_notif is not None
    assert raw_notif.startswith("enc:v1:")
    assert "VIP-9912" not in raw_notif

    # Al leer vía ORM se descifran con autenticidad intacta
    alert.refresh_from_db()
    notif.refresh_from_db()
    assert alert.query_text == "Taycan Blindado Ejecutivo"
    assert alert.dynamic_filters["autonomia_min"] == 450
    assert notif.metadata["secret_search_ref"] == "VIP-9912"

    channel_id, aes_key = _negotiate_ecdh_channel(client)

    with override_settings(API_REQUIRE_ENCRYPTED_CHANNEL=True):
        # Fuga de query string en claro -> bloqueada con 426
        leak_resp = client.get(
            "/api/v1/catalog/listings/?q=Taycan",
            HTTP_X_VERTICE_CHANNEL=channel_id,
        )
        assert leak_resp.status_code == 426
        assert leak_resp.json()["error"]["code"] == "plaintext_query_forbidden"

    # Petición DELETE autenticada con cuerpo JSON cifrado AES-256-GCM
    client.force_login(buyer)
    del_path = f"/api/v1/alerts/saved-searches/{alert.public_id}/"
    iv = os.urandom(12)
    ts = int(time.time())
    nonce = os.urandom(16).hex()
    aad = f"DELETE:{del_path}:{ts}:{nonce}".encode()
    ct = AESGCM(aes_key).encrypt(iv, json.dumps({"confirm": True}).encode("utf-8"), aad)
    envelope = json.dumps(
        {
            "v": 1,
            "alg": "A256GCM",
            "iv": base64.b64encode(iv).decode("ascii"),
            "ts": ts,
            "nonce": nonce,
            "ct": base64.b64encode(ct).decode("ascii"),
        }
    )
    del_resp = client.delete(
        del_path,
        data=envelope,
        content_type="application/json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
    )
    assert del_resp.status_code in (200, 204)
    assert not SavedSearchAlert.objects.filter(pk=alert.pk).exists()


@pytest.mark.django_db
def test_server_guided_vehicle_advisor_zero_frontend_math(client):
    """
    POST /api/v1/catalog/advisor/ convierte preferencias cotidianas sin jerga técnica
    (uso diario en ciudad con ZBE + cuota mensual cómoda) en un presupuesto real llave en mano
    y devuelve las mejores unidades puntuadas en servidor con razones claras en español.
    """
    call_command("seed_vertice", "--with-demo-data")
    VehicleListing.objects.all().delete()
    cat_car, _ = VehicleCategory.objects.get_or_create(
        slug="coches", defaults={"name": "Coches", "singular_name": "Coche", "is_active": True}
    )
    cat_moto, _ = VehicleCategory.objects.get_or_create(
        slug="motos", defaults={"name": "Motos", "singular_name": "Moto", "is_active": True}
    )
    brand_toyota, _ = Brand.objects.get_or_create(slug="toyota", defaults={"name": "Toyota", "is_active": True})
    brand_toyota.categories.add(cat_car)
    brand_ducati, _ = Brand.objects.get_or_create(slug="ducati", defaults={"name": "Ducati", "is_active": True})
    brand_ducati.categories.add(cat_moto)

    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    assert seller is not None

    eco_city_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_car,
        brand=brand_toyota,
        model_name="Corolla Hybrid GR Sport",
        title="Toyota Corolla Hybrid Automático ECO",
        slug="toyota-corolla-hybrid-eco-2024",
        year=2024,
        price_eur=24900,
        mileage_km=9500,
        power_cv=140,
        fuel_type="hibrido",
        transmission="automatico",
        province="Cáceres",
        city="Cáceres",
        status="published",
    )
    VehicleListing.objects.create(
        owner=seller,
        category=cat_car,
        brand=brand_toyota,
        model_name="Land Cruiser V8",
        title="Toyota Land Cruiser Diésel 2012",
        slug="toyota-land-cruiser-diesel-2012",
        year=2012,
        price_eur=68000,
        mileage_km=165000,
        power_cv=272,
        fuel_type="diesel",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
    )
    VehicleListing.objects.create(
        owner=seller,
        category=cat_moto,
        brand=brand_ducati,
        model_name="Monster SP",
        title="Ducati Monster SP 2024",
        slug="ducati-monster-sp-2024",
        year=2024,
        price_eur=14900,
        mileage_km=2100,
        power_cv=111,
        fuel_type="gasolina",
        transmission="manual",
        province="Cáceres",
        city="Cáceres",
        status="published",
    )

    resp = client.post(
        "/api/v1/catalog/advisor/",
        data=json.dumps(
            {
                "usage_profile": "ciudad_diario",
                "payment_mode": "monthly",
                "max_monthly_eur": 380,
                "down_payment_eur": 5000,
                "months": 60,
                "region": "Extremadura",
                "needs_zbe_access": True,
            }
        ),
        content_type="application/json",
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["effective_max_vehicle_price_eur"] >= 20000
    assert "advisor_summary_es" in body and len(body["advisor_summary_es"]) > 20
    assert len(body["results"]) >= 1
    top = body["results"][0]
    assert top["slug"] == eco_city_car.slug
    assert 70 <= top["match_score_pct"] <= 100
    assert any("ECO" in r or "Zonas de Bajas Emisiones" in r or "ciudad" in r.lower() for r in top["match_reasons_es"])


@pytest.mark.django_db
def test_enhanced_server_comparison_with_tco_monthly_and_verdict(client):
    """
    POST /api/v1/catalog/compare/ incluye ahora coste anual de mantenimiento (annual_tco_eur),
    ganador de menor gasto anual (lowest_tco_public_id), ganador de menor cuota (lowest_monthly_public_id)
    y veredicto ejecutivo en español llano (verdict_es).
    """
    call_command("seed_vertice", "--with-demo-data")
    cat_car, _ = VehicleCategory.objects.get_or_create(
        slug="coches", defaults={"name": "Coches", "singular_name": "Coche", "is_active": True}
    )
    brand_bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})
    brand_bmw.categories.add(cat_car)
    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    assert seller is not None

    ev_unit = VehicleListing.objects.create(
        owner=seller,
        category=cat_car,
        brand=brand_bmw,
        model_name="i4 eDrive40",
        title="BMW i4 Eléctrico 2024",
        slug="bmw-i4-edrive40-2024",
        year=2024,
        price_eur=48900,
        mileage_km=11000,
        power_cv=340,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
    )
    m_unit = VehicleListing.objects.create(
        owner=seller,
        category=cat_car,
        brand=brand_bmw,
        model_name="M3 Competition",
        title="BMW M3 Competition 510 CV",
        slug="bmw-m3-competition-2024",
        year=2024,
        price_eur=92500,
        mileage_km=6000,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
    )

    resp = client.post(
        "/api/v1/catalog/compare/",
        data=json.dumps({"public_ids": [str(ev_unit.public_id), str(m_unit.public_id)]}),
        content_type="application/json",
    )
    assert resp.status_code == 200
    payload = resp.json()
    hl = payload["highlights"]
    assert hl["lowest_tco_public_id"] == str(ev_unit.public_id)
    assert hl["lowest_monthly_public_id"] == str(ev_unit.public_id)
    assert hl["annual_tco_eur"][str(ev_unit.public_id)] < hl["annual_tco_eur"][str(m_unit.public_id)]
    assert "verdict_es" in hl and "BMW" in hl["verdict_es"]
