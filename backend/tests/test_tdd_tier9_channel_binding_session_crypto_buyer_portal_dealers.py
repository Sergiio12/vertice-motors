"""
TDD Tier 9:
1. Vinculación criptográfica de contexto de cliente en canal ECDH (`channel_binding_mismatch`, HTTP 401)
   y cifrado AEAD AES-256-GCM en reposo de `UserSession.user_agent` (`24` columnas rotables).
2. Bandeja bidireccional del comprador (`GET /api/v1/inquiries/mine/`) con aislamiento estricto
   y cancelación autoservicio de citas propias (`POST /api/v1/appointments/mine/<uuid>/cancel/`) liberando hueco horario.
3. Métricas comerciales 100 % Backend en directorio y exposición de concesionarios (`min_price_eur`, `max_price_eur`, `min_monthly_from_eur`, `trust_badge_label`).
"""
from __future__ import annotations

import base64
import json
import os
import time
from datetime import timedelta

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.cache import cache
from django.core.management import call_command
from django.db.models import CharField, F, Value
from django.db.models.functions import Coalesce
from django.utils import timezone

from apps.accounts.models import User, UserSession
from apps.catalog.models import SellerContactRequest, VehicleListing, ViewingAppointment


@pytest.mark.django_db
def test_ecdh_channel_context_binding_and_encrypted_session_user_agent(client):
    """
    1. UserSession.user_agent se almacena cifrado con AES-256-GCM ('enc:v1:...') en base de datos.
    2. Un canal ECDH negociado desde una IP/User-Agent no puede ser secuestrado desde otra IP o navegador:
       el servidor rechaza el intento con HTTP 401 'channel_binding_mismatch'.
    """
    cache.clear()
    call_command("seed_vertice", "--with-demo-data")
    buyer = User.objects.filter(role_slug="buyer").first()
    assert buyer is not None

    sess = UserSession.create_for_request(
        user=buyer,
        django_session_key="sess-key-tier9",
        user_agent="Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) Safari/605.1.15 DispositivoPrivado",
        ip_hash="a" * 64,
        mfa_verified=False,
    )
    raw_ua = (
        UserSession.objects.filter(pk=sess.pk)
        .annotate(raw_ua=Coalesce(F("user_agent"), Value(""), output_field=CharField()))
        .values_list("raw_ua", flat=True)
        .first()
    )
    assert raw_ua is not None
    assert raw_ua.startswith("enc:v1:")
    assert "DispositivoPrivado" not in raw_ua

    sess.refresh_from_db()
    assert "DispositivoPrivado" in sess.user_agent

    # Handshake legítimo desde IP 198.51.100.10 y navegador A
    cli_priv = ec.generate_private_key(ec.SECP256R1())
    cli_spki_b64 = base64.b64encode(
        cli_priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")

    hs_resp = client.post(
        "/api/v1/security/channel/handshake/",
        data=json.dumps({"clientPublicKeySpkiB64": cli_spki_b64}),
        content_type="application/json",
        REMOTE_ADDR="198.51.100.10",
        HTTP_USER_AGENT="VerticeBrowser/1.0 (Linux)",
    )
    assert hs_resp.status_code == 200
    hs = hs_resp.json()
    channel_id = hs["channelId"]
    srv_pub = serialization.load_der_public_key(base64.b64decode(hs["serverPublicKeySpkiB64"]))
    aes_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-channel-v1",
    ).derive(cli_priv.exchange(ec.ECDH(), srv_pub))

    iv = os.urandom(12)
    ts = int(time.time())
    nonce = os.urandom(16).hex()
    path = "/api/v1/catalog/affordability/"
    ct = AESGCM(aes_key).encrypt(
        iv,
        json.dumps({"max_monthly_eur": 350}).encode(),
        f"POST:{path}:{ts}:{nonce}".encode(),
    )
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

    # Intento de secuestro del channelId desde otra dirección IP -> bloqueado con 401 channel_binding_mismatch
    hijack_resp = client.post(
        path,
        data=envelope,
        content_type="application/json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
        REMOTE_ADDR="203.0.113.99",
        HTTP_USER_AGENT="AttackerBot/9.9",
    )
    assert hijack_resp.status_code == 401
    assert hijack_resp.json()["error"]["code"] == "channel_binding_mismatch"

    # Petición desde el contexto legítimo -> 200 OK
    ok_resp = client.post(
        path,
        data=envelope,
        content_type="application/json",
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_ENCRYPTED="1",
        REMOTE_ADDR="198.51.100.10",
        HTTP_USER_AGENT="VerticeBrowser/1.0 (Linux)",
    )
    assert ok_resp.status_code == 200


@pytest.mark.django_db
def test_buyer_own_inquiries_with_seller_replies_and_self_service_appointment_cancel(client):
    """
    1. GET /api/v1/inquiries/mine/ devuelve únicamente las consultas enviadas por el comprador autenticado
       con la respuesta descifrada del vendedor y etiqueta en español llano.
    2. POST /api/v1/appointments/mine/<public_id>/cancel/ permite al comprador cancelar su cita pendiente
       o confirmada, liberando inmediatamente el tramo horario para otros compradores.
    """
    call_command("seed_vertice", "--with-demo-data")
    buyer = User.objects.filter(role_slug="buyer").first()
    other_user = User.objects.create_user(
        email="otro.comprador@verticemotors.local",
        password="OtherBuyer!2026#Pass",
        full_name="Otro Comprador",
        role_slug="buyer",
    )
    listing = VehicleListing.objects.filter(status="published").first()
    assert buyer is not None and listing is not None

    pre_buyer_inquiries = SellerContactRequest.objects.filter(sender_user=buyer).count()

    SellerContactRequest.objects.create(
        listing=listing,
        sender_user=buyer,
        sender_name=buyer.full_name,
        sender_email=buyer.email,
        topic="Estado de neumáticos y revisiones",
        message="¿Tiene libro oficial sellado?",
        reply_message="Sí, dispone de todas las revisiones selladas en servicio oficial.",
        replied_at=timezone.now(),
        status="answered",
    )
    SellerContactRequest.objects.create(
        listing=listing,
        sender_user=other_user,
        sender_name=other_user.full_name,
        sender_email=other_user.email,
        topic="Consulta ajena confidencial",
        message="Mensaje privado de otro comprador.",
        status="new",
    )

    slot = timezone.now() + timedelta(days=3)
    appt = ViewingAppointment.objects.create(
        listing=listing,
        requester_user=buyer,
        appointment_kind="prueba_dinamica",
        scheduled_for=slot,
        requester_name=buyer.full_name,
        requester_email=buyer.email,
        status="confirmed",
    )

    client.force_login(buyer)
    inq_resp = client.get("/api/v1/inquiries/mine/")
    assert inq_resp.status_code == 200
    results = inq_resp.json()["results"]
    assert len(results) == pre_buyer_inquiries + 1
    assert all(r["topic"] != "Consulta ajena confidencial" for r in results)
    assert results[0]["reply_message"] == "Sí, dispone de todas las revisiones selladas en servicio oficial."
    assert results[0]["status_label"] == "Respondida por el vendedor"

    # Otro usuario jamás puede cancelar la cita del comprador
    client.force_login(other_user)
    forbidden_cancel = client.post(f"/api/v1/appointments/mine/{appt.public_id}/cancel/")
    assert forbidden_cancel.status_code == 404

    # El comprador titular cancela su cita y libera el hueco horario
    client.force_login(buyer)
    cancel_resp = client.post(f"/api/v1/appointments/mine/{appt.public_id}/cancel/")
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"
    appt.refresh_from_db()
    assert appt.status == "cancelled"


@pytest.mark.django_db
def test_dealer_directory_and_showroom_include_server_price_and_monthly_metrics(client):
    """
    GET /api/v1/catalog/dealers/ y GET /api/v1/catalog/dealers/<slug>/ exponen horquilla real de precios
    (min_price_eur, max_price_eur), cuota orientativa desde (min_monthly_from_eur) y sello de confianza.
    """
    call_command("seed_vertice", "--with-demo-data")
    resp = client.get("/api/v1/catalog/dealers/")
    assert resp.status_code == 200
    dealers = resp.json()["results"]
    assert len(dealers) >= 1
    first = dealers[0]
    assert first["min_price_eur"] > 0
    assert first["max_price_eur"] >= first["min_price_eur"]
    assert first["min_monthly_from_eur"] > 0
    assert first["trust_badge_label"] in ("Exposición oficial verificada", "Profesional registrado")

    det_resp = client.get(f"/api/v1/catalog/dealers/{first['dealer_slug']}/")
    assert det_resp.status_code == 200
    det_dealer = det_resp.json()["dealer"]
    assert det_dealer["min_price_eur"] == first["min_price_eur"]
    assert det_dealer["min_monthly_from_eur"] == first["min_monthly_from_eur"]
