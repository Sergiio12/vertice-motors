"""
TDD Tier 10:
1. Blindaje anti-degradación en `API_REQUIRE_ENCRYPTED_CHANNEL=True`:
   - Rechazo `HTTP 426 plaintext_body_forbidden` si el cliente envía cuerpo JSON en claro aun con `X-Vertice-Channel` válido.
   - Sellado obligatorio de respuestas JSON `2xx` con `AES-256-GCM` aunque el cliente omita `X-Vertice-Accept-Encrypted: 1`.
2. Cifrado AEAD `AES-256-GCM` en reposo para `AuditLog.actor_identifier` y `AuditLog.metadata` (`26` columnas AEAD rotables)
   manteniendo intacta la verificación criptográfica SHA-256 `verify_audit_chain_integrity()`.
3. Operaciones comerciales 100 % Backend en ficha de vehículo:
   - `GET /api/v1/catalog/listings/<slug>/inspection-guide/`: guía personalizada de puntos mecánicos a revisar y preguntas sugeridas en 1 clic según propulsión/kilometraje/categoría.
   - `GET /api/v1/catalog/listings/<slug>/available-slots/`: generador de próximos tramos horarios libres excluyendo citas ya ocupadas.
"""
from __future__ import annotations

import base64
import json
from datetime import datetime
from zoneinfo import ZoneInfo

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
from apps.audit.models import AuditLog
from apps.audit.services import record_audit_event, verify_audit_chain_integrity
from apps.catalog.models import VehicleListing, ViewingAppointment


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
def test_strict_anti_downgrade_body_and_response_plus_encrypted_audit_log(client):
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")
    buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert buyer is not None

    entry = record_audit_event(
        domain="security",
        action="tier10_audit_crypto_check",
        summary="Comprobación de cifrado en reposo de actor_identifier y metadata.",
        actor=buyer,
        metadata={"detalle_privado": "IP interna verificada", "nivel": 3},
    )
    raw_row = (
        AuditLog.objects.filter(pk=entry.pk)
        .annotate(
            raw_actor=Coalesce(F("actor_identifier"), Value(""), output_field=CharField()),
            raw_meta=Coalesce(F("metadata"), Value(""), output_field=CharField()),
        )
        .values("raw_actor", "raw_meta")
        .first()
    )
    assert raw_row is not None
    assert raw_row["raw_actor"].startswith("enc:v1:")
    assert buyer.email not in raw_row["raw_actor"]
    assert raw_row["raw_meta"].startswith("enc:v1:")
    assert "detalle_privado" not in raw_row["raw_meta"]

    # La cadena criptográfica SHA-256 sigue siendo 100 % íntegra y verificable
    chain_check = verify_audit_chain_integrity()
    assert chain_check["valid"] is True

    channel_id, aes_key = _handshake(client)
    with override_settings(API_REQUIRE_ENCRYPTED_CHANNEL=True):
        # 1. Cuerpo JSON en claro con X-Vertice-Channel válido pero sin X-Vertice-Encrypted: 1 -> 426 plaintext_body_forbidden
        downgrade_post = client.post(
            "/api/v1/catalog/affordability/",
            data=json.dumps({"max_monthly_eur": 400}),
            content_type="application/json",
            HTTP_X_VERTICE_CHANNEL=channel_id,
        )
        assert downgrade_post.status_code == 426
        assert downgrade_post.json()["error"]["code"] == "plaintext_body_forbidden"

        # 2. Respuesta GET exitosa sin X-Vertice-Accept-Encrypted: 1 se sella igualmente con AES-256-GCM (anti-downgrade)
        strict_get = client.get(
            "/api/v1/catalog/pulse/",
            HTTP_X_VERTICE_CHANNEL=channel_id,
        )
        assert strict_get.status_code == 200
        assert strict_get["X-Vertice-Encrypted"] == "1"
        env = strict_get.json()
        assert env["alg"] == "A256GCM"
        decrypted = AESGCM(aes_key).decrypt(
            base64.b64decode(env["iv"]),
            base64.b64decode(env["ct"]),
            f"RESP:200:/api/v1/catalog/pulse/:{env['ts']}".encode(),
        )
        pulse_data = json.loads(decrypted.decode("utf-8"))
        assert pulse_data["published_total"] >= 1


@pytest.mark.django_db
def test_server_inspection_guide_tailored_to_powertrain_and_mileage(client):
    call_command("seed_vertice", "--with-demo-data")
    ev_listing = VehicleListing.objects.filter(status="published", fuel_type="electrico").first()
    if ev_listing is None:
        ev_listing = VehicleListing.objects.filter(status="published").first()
        assert ev_listing is not None
        ev_listing.fuel_type = "electrico"
        ev_listing.save(update_fields=["fuel_type"])

    resp = client.get(f"/api/v1/catalog/listings/{ev_listing.slug}/inspection-guide/")
    assert resp.status_code == 200
    data = resp.json()
    assert data["vehicle_slug"] == ev_listing.slug
    assert len(data["powertrain_summary_es"]) > 20
    assert len(data["inspection_points"]) >= 4
    assert any("batería" in p["what_to_look_for_es"].lower() for p in data["inspection_points"])
    assert len(data["suggested_questions_es"]) >= 3


@pytest.mark.django_db
def test_server_available_appointment_slots_excludes_conflicting_bookings(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.filter(status="published").first()
    assert listing is not None

    resp1 = client.get(f"/api/v1/catalog/listings/{listing.slug}/available-slots/")
    assert resp1.status_code == 200
    slots1 = resp1.json()["slots"]
    assert len(slots1) >= 4
    chosen_slot = slots1[0]
    assert "datetime_local" in chosen_slot
    assert "label_es" in chosen_slot

    # Al ocupar el primer hueco libre, desaparece inmediatamente de la siguiente consulta
    tz = ZoneInfo("Europe/Madrid")
    booked_dt = datetime.fromisoformat(chosen_slot["datetime_local"]).replace(tzinfo=tz)
    ViewingAppointment.objects.create(
        listing=listing,
        appointment_kind="visita_presencial",
        scheduled_for=booked_dt,
        requester_name="Cliente Reserva",
        requester_email="reserva@verticemotors.local",
        status="confirmed",
    )

    resp2 = client.get(f"/api/v1/catalog/listings/{listing.slug}/available-slots/")
    assert resp2.status_code == 200
    slots2 = resp2.json()["slots"]
    assert all(s["datetime_local"] != chosen_slot["datetime_local"] for s in slots2)
    # Tampoco ofrece domingos
    for s in slots2:
        dt_check = datetime.fromisoformat(s["datetime_local"])
        assert dt_check.weekday() != 6
