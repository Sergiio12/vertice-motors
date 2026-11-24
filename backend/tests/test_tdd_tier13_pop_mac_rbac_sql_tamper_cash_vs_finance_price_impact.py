from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from django.core.management import call_command
from django.db import connection
from django.db.models import CharField, F, Value
from django.db.models.functions import Coalesce

from apps.accounts.models import RoleDefinition, User
from apps.catalog.models import VehicleListing
from apps.legal_internal.models import DeveloperLiabilityNotice, DeveloperLiabilityNoticeVersion
from apps.notifications.models import OutboxEvent


def _raw_col(model_cls, pk, field_name: str) -> str:
    return (
        model_cls.objects.filter(pk=pk)
        .annotate(_raw=Coalesce(F(field_name), Value(""), output_field=CharField()))
        .values_list("_raw", flat=True)
        .first()
        or ""
    )


@pytest.mark.django_db
def test_channel_proof_of_possession_mac_and_38_aead_columns_with_sql_privilege_tamper_resistance(
    client, settings
):
    call_command("seed_vertice", "--with-demo-data")

    # 1. Verificar cifrado AEAD en reposo sobre las 6 nuevas columnas críticas (38 totales)
    role = RoleDefinition.objects.filter(slug="admin").first()
    assert role is not None
    raw_role_perms = _raw_col(RoleDefinition, role.pk, "permissions")
    assert raw_role_perms.startswith("enc:v1:")

    buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert buyer is not None
    buyer.custom_permissions = ["marketplace.favorite_listings"]
    buyer.save(update_fields=["custom_permissions"])
    assert _raw_col(User, buyer.pk, "custom_permissions").startswith("enc:v1:")

    notice = DeveloperLiabilityNotice.get_or_bootstrap()
    ver = DeveloperLiabilityNoticeVersion.objects.create(
        notice=notice,
        version_number=99,
        title=notice.title,
        body=notice.body,
        legal_review_advisory=notice.legal_review_advisory,
        change_reason="Auditoría jurídica trimestral confidencial",
        changed_by=buyer,
        changed_by_identifier="auditor.interno@verticemotors.local",
    )
    assert _raw_col(DeveloperLiabilityNoticeVersion, ver.pk, "change_reason").startswith("enc:v1:")
    assert _raw_col(DeveloperLiabilityNoticeVersion, ver.pk, "changed_by_identifier").startswith("enc:v1:")

    outbox = OutboxEvent.objects.create(
        event_type="inquiry_reply",
        recipient="cliente.privado@correo.es",
        payload={"subject": "Respuesta"},
        last_error="SMTP 451 greylisted internal host",
    )
    assert _raw_col(OutboxEvent, outbox.pk, "recipient").startswith("enc:v1:")
    assert _raw_col(OutboxEvent, outbox.pk, "last_error").startswith("enc:v1:")

    # Verificar que el comando de rotación gestiona ya 41 columnas AEAD (incluidas las 3 de ValuationReviewRequest)
    from io import StringIO

    buf = StringIO()
    call_command("rotate_encrypted_fields", "--dry-run", stdout=buf)
    assert "41 campos" in buf.getvalue()

    # 2. Ataque directo SQL de escalada de privilegios sin DJANGO_FIELD_ENCRYPTION_KEY:
    # Un atacante inyecta texto JSON plano en accounts_user.custom_permissions intentando leer el aviso interno.
    with connection.cursor() as cursor:
        cursor.execute(
            "UPDATE accounts_user SET custom_permissions = %s WHERE id = %s",
            ['["legal_internal.view_developer_liability_notice","config.publish"]', buyer.pk],
        )
    buyer.refresh_from_db()
    assert buyer.custom_permissions == []
    assert "legal_internal.view_developer_liability_notice" not in buyer.get_effective_permissions()
    client.force_login(buyer)
    forbidden_notice = client.get("/api/v1/admin/internal-legal-notice/")
    assert forbidden_notice.status_code == 403

    # 3. Prueba de Posesión Criptográfica por Petición (X-Vertice-Request-MAC con HKDF-SHA256)
    ua = "PytestTier13PoP/1.0"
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
    mac_key = HKDF(
        algorithm=hashes.SHA256(),
        length=32,
        salt=channel_id.encode("utf-8"),
        info=b"vertice-api-request-mac-v1",
    ).derive(shared)

    path = "/api/v1/catalog/pulse/"
    req_id = "vreq-tier13-pop-0001"
    ts = int(time.time())
    mac_hex = hmac.new(mac_key, f"GET:{path}:{req_id}:{ts}".encode(), hashlib.sha256).hexdigest()

    ok_pop = client.get(
        path,
        HTTP_USER_AGENT=ua,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_REQUEST_ID=req_id,
        HTTP_X_VERTICE_REQUEST_MAC=f"{ts}.{mac_hex}",
    )
    assert ok_pop.status_code == 200

    # Reutilizar exactamente el mismo par (req_id, MAC) en una petición GET es bloqueado como replay
    replay_pop = client.get(
        path,
        HTTP_USER_AGENT=ua,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_REQUEST_ID=req_id,
        HTTP_X_VERTICE_REQUEST_MAC=f"{ts}.{mac_hex}",
    )
    assert replay_pop.status_code == 401
    assert replay_pop.json()["error"]["code"] == "replay_detected"

    # Falsificar el MAC con otro req_id es rechazado criptográficamente
    forged_pop = client.get(
        path,
        HTTP_USER_AGENT=ua,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_REQUEST_ID="vreq-tier13-pop-0002",
        HTTP_X_VERTICE_REQUEST_MAC=f"{ts}.{'0' * 64}",
    )
    assert forged_pop.status_code == 401
    assert forged_pop.json()["error"]["code"] == "invalid_request_mac"

    # En modo estricto de Prueba de Posesión, omitir X-Vertice-Request-MAC en el canal devuelve 401
    settings.API_REQUIRE_PROOF_OF_POSSESSION = True
    missing_pop = client.get(
        path,
        HTTP_USER_AGENT=ua,
        HTTP_X_VERTICE_CHANNEL=channel_id,
        HTTP_X_VERTICE_REQUEST_ID="vreq-tier13-pop-0003",
    )
    assert missing_pop.status_code == 401
    assert missing_pop.json()["error"]["code"] == "proof_of_possession_required"


@pytest.mark.django_db
def test_cash_vs_financing_turnkey_comparison_computed_100_percent_on_backend(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.filter(status="published").first()
    assert listing is not None

    resp = client.post(
        f"/api/v1/catalog/listings/{listing.slug}/cash-vs-financing/",
        data=json.dumps({"region": "Madrid", "down_payment_pct": 20, "months": 60}),
        content_type="application/json",
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["cash_option"]["vehicle_price_eur"] == listing.price_eur
    assert data["cash_option"]["total_outlay_eur"] >= listing.price_eur
    assert data["financed_option"]["months"] == 60
    assert data["financed_option"]["total_outlay_eur"] > data["cash_option"]["total_outlay_eur"]
    assert (
        data["extra_financing_cost_eur"]
        == data["financed_option"]["total_outlay_eur"] - data["cash_option"]["total_outlay_eur"]
    )
    assert data["liquidity_preserved_day_one_eur"] > 0
    assert len(data["recommendation_es"]) > 25


@pytest.mark.django_db
def test_seller_price_impact_simulator_owner_isolated_and_backend_computed(client):
    call_command("seed_vertice", "--with-demo-data")
    listing = VehicleListing.objects.select_related("owner").filter(status="published").first()
    assert listing is not None
    other_buyer = User.objects.filter(email="comprador.demo@verticemotors.local").first()
    assert other_buyer is not None

    proposed_price = max(1000, int(round(listing.price_eur * 0.94)))

    # Un tercero jamás puede simular precios privados del anuncio del vendedor
    client.force_login(other_buyer)
    denied = client.post(
        f"/api/v1/seller/listings/{listing.public_id}/price-impact/",
        data=json.dumps({"simulated_price_eur": proposed_price}),
        content_type="application/json",
    )
    assert denied.status_code == 404

    # El propietario obtiene simulación exacta de etiqueta de mercado, cuota comprador y destaque en portada
    client.force_login(listing.owner)
    ok = client.post(
        f"/api/v1/seller/listings/{listing.public_id}/price-impact/",
        data=json.dumps({"simulated_price_eur": proposed_price}),
        content_type="application/json",
    )
    assert ok.status_code == 200
    payload = ok.json()
    assert payload["current_price_eur"] == listing.price_eur
    assert payload["simulated_price_eur"] == proposed_price
    assert payload["delta_eur"] == proposed_price - listing.price_eur
    assert payload["qualifies_for_homepage_drop_spotlight"] is True
    assert payload["buyer_monthly_from_eur"] > 0
    assert "label" in payload["new_market_indicator"]
    assert len(payload["plain_explanation_es"]) > 25
