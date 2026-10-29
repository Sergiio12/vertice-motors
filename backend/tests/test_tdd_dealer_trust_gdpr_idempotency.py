"""
Suite TDD Ciclo 3 (Red -> Green -> Refactor) — Escalabilidad, Confianza, RGPD e Idempotencia:
1. Directorio público y micrositio de concesionarios verificados (/catalog/dealers/).
2. Reserva de citas previas / pruebas dinámicas con bloqueo anti-solapamiento y confirmación de vendedor.
3. Sistema antifraude de reportes ciudadanos con cuarentena preventiva configurable y cola de moderación.
4. Portabilidad de datos personales RGPD (Art. 15/20) protegida con reautenticación step-up y cero fuga de secretos.
5. Idempotencia transaccional HTTP (X-Idempotency-Key) con detección de colisión de carga útil (409).
6. Agregaciones dinámicas de facetas en catálogo (?include_facets=1) en presupuesto acotado de consultas SQL.
7. Validación de parámetros financieros orientativos (TIN/plazos) y verificación oficial de concesionarios.
"""
from __future__ import annotations

import json
from datetime import timedelta

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


def _create_published_listing(owner: User, *, slug: str = "audi-rs6-avant-performance", price: int = 139000) -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="audi")
    return VehicleListing.objects.create(
        slug=slug,
        owner=owner,
        category=cat,
        brand=brand,
        model_name="RS6 Avant",
        title="Audi RS6 Avant Performance Quattro",
        year=2024,
        price_eur=price,
        mileage_km=8500,
        power_cv=630,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
        description="Unidad nacional certificada con frenos carbocerámicos y historial completo.",
    )


@pytest.mark.django_db
def test_public_dealer_directory_and_showroom_microsite_with_response_metrics(users):
    dealer = users["seller_b"]
    dealer.city = "Madrid"
    dealer.save(update_fields=["city"])
    _create_published_listing(dealer)

    # También existe un vendedor particular cuyo perfil jamás debe aparecer en el directorio de concesionarios
    _create_published_listing(users["seller_a"], slug="bmw-m3-particular", price=89000)

    anon = APIClient()
    dir_resp = anon.get("/api/v1/catalog/dealers/")
    assert dir_resp.status_code == 200
    dealers = dir_resp.json()["results"]
    assert len(dealers) == 1
    d_item = dealers[0]
    assert d_item["company_name"] == "Motor Ibérica S.L."
    assert d_item["published_listings_count"] == 1
    assert "dealer_slug" in d_item
    assert "email" not in d_item  # Jamás exponer email directo de cuenta en directorio público

    detail_resp = anon.get(f"/api/v1/catalog/dealers/{d_item['dealer_slug']}/")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["dealer"]["company_name"] == "Motor Ibérica S.L."
    assert len(detail["listings"]) == 1
    assert "AVISO INTERNO PARA ADMINISTRADORES" not in json.dumps(detail)


@pytest.mark.django_db
def test_viewing_appointment_booking_double_slot_guard_and_seller_confirmation(users):
    listing = _create_published_listing(users["seller_b"])
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    other_buyer = User.objects.create_user(
        email="buyer2@test.local",
        password="SafePassword!2026#Buy2",
        full_name="Carlos Segundo",
        role_slug="buyer",
    )
    other_buyer_client = login_api_client(other_buyer, "SafePassword!2026#Buy2")
    dealer_client = login_api_client(users["seller_b"], "SafePassword!2026#SelB")
    foreign_seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")

    slot_iso = (timezone.now() + timedelta(days=3)).replace(minute=0, second=0, microsecond=0).isoformat()

    book_resp = buyer_client.post(
        f"/api/v1/catalog/listings/{listing.slug}/appointments/",
        {
            "appointment_kind": "prueba_dinamica",
            "scheduled_for": slot_iso,
            "requester_name": "Lucía Compradora",
            "requester_email": "buyer@test.local",
            "requester_phone": "+34 611 222 333",
            "notes": "Deseo revisar estado de neumáticos y frenos.",
        },
        format="json",
    )
    assert book_resp.status_code == 201
    appt_id = book_resp.json()["public_id"]

    # Segundo comprador intentando reservar exactamente el mismo tramo horario sobre el mismo vehículo -> 409
    collision_resp = other_buyer_client.post(
        f"/api/v1/catalog/listings/{listing.slug}/appointments/",
        {
            "appointment_kind": "visita_presencial",
            "scheduled_for": slot_iso,
            "requester_name": "Carlos Segundo",
            "requester_email": "buyer2@test.local",
        },
        format="json",
    )
    assert collision_resp.status_code == 409

    # Otro vendedor ajeno no puede ver ni confirmar la cita
    foreign_patch = foreign_seller_client.patch(
        f"/api/v1/seller/appointments/{appt_id}/",
        {"status": "confirmed", "seller_response": "Intruso"},
        format="json",
    )
    assert foreign_patch.status_code == 404

    # El concesionario propietario confirma la cita -> notifica en app al comprador
    confirm_resp = dealer_client.patch(
        f"/api/v1/seller/appointments/{appt_id}/",
        {"status": "confirmed", "seller_response": "Confirmada en exposición Castellana, box 2."},
        format="json",
    )
    assert confirm_resp.status_code == 200
    assert confirm_resp.json()["status"] == "confirmed"

    notif_resp = buyer_client.get("/api/v1/notifications/")
    assert notif_resp.status_code == 200
    titles = [n["title"] for n in notif_resp.json()["results"]]
    assert any("Cita confirmada" in t for t in titles)


@pytest.mark.django_db
def test_anti_fraud_abuse_report_auto_quarantine_and_moderator_resolution(users):
    listing = _create_published_listing(users["seller_a"], slug="vehiculo-sospechoso-test")
    b1 = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    u2 = User.objects.create_user(email="rep2@test.local", password="SafePassword!2026#R2", full_name="Rep Dos")
    u3 = User.objects.create_user(email="rep3@test.local", password="SafePassword!2026#R3", full_name="Rep Tres")
    b2 = login_api_client(u2, "SafePassword!2026#R2")
    b3 = login_api_client(u3, "SafePassword!2026#R3")
    mod_client = login_api_client(users["moderator"], "SafePassword!2026#Mod")

    r1 = b1.post(
        f"/api/v1/catalog/listings/{listing.slug}/report/",
        {"reason": "kilometraje_manipulado", "details": "No coincide con informe DGT reciente."},
        format="json",
    )
    assert r1.status_code == 201

    # Duplicado del mismo usuario autenticado -> 409
    dup = b1.post(
        f"/api/v1/catalog/listings/{listing.slug}/report/",
        {"reason": "precio_enganoso", "details": "Intento duplicado."},
        format="json",
    )
    assert dup.status_code == 409

    assert b2.post(
        f"/api/v1/catalog/listings/{listing.slug}/report/",
        {"reason": "precio_enganoso", "details": "Pide señal externa fuera de contrato."},
        format="json",
    ).status_code == 201

    # Tercer reporte independiente alcanza umbral por defecto (3) -> cuarentena preventiva automática
    r3 = b3.post(
        f"/api/v1/catalog/listings/{listing.slug}/report/",
        {"reason": "suplantacion", "details": "Las fotos pertenecen a otro anuncio."},
        format="json",
    )
    assert r3.status_code == 201

    listing.refresh_from_db()
    assert listing.status == "pending_moderation"

    # Compradores no tienen acceso a la cola antifraude
    assert b1.get("/api/v1/admin/moderation/reports/").status_code == 403

    # Moderador revisa y resuelve los reportes
    queue_resp = mod_client.get("/api/v1/admin/moderation/reports/")
    assert queue_resp.status_code == 200
    reports = queue_resp.json()["results"]
    assert len(reports) >= 3

    resolve_resp = mod_client.patch(
        f"/api/v1/admin/moderation/reports/{reports[0]['public_id']}/",
        {"status": "upheld", "resolution_notes": "Anuncio retenido solicitando ficha técnica e ITV."},
        format="json",
    )
    assert resolve_resp.status_code == 200
    assert resolve_resp.json()["status"] == "upheld"
    assert verify_audit_chain_integrity()["valid"] is True


@pytest.mark.django_db
def test_gdpr_data_portability_export_requires_step_up_reauth_and_excludes_secrets(users):
    _create_published_listing(users["seller_b"])
    no_reauth_client = login_api_client(users["buyer"], "SafePassword!2026#Buy", reauth=False)

    denied = no_reauth_client.get("/api/v1/auth/gdpr/export/")
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "reauth_required"

    reauth_client = login_api_client(users["buyer"], "SafePassword!2026#Buy", reauth=True)
    ok_resp = reauth_client.get("/api/v1/auth/gdpr/export/")
    assert ok_resp.status_code == 200
    payload = ok_resp.json()
    serialized = json.dumps(payload)

    assert payload["regulation"] == "RGPD (UE) 2016/679 Art. 15 y Art. 20 / LOPDGDD"
    assert payload["profile"]["email"] == "buyer@test.local"
    assert "sessions" in payload
    assert "favorites" in payload
    assert "appointments" in payload
    assert "saved_search_alerts" in payload

    # Jamás exponer secretos internos ni texto jurídico reservado a superadministración
    assert "mfa_secret" not in serialized
    assert "password" not in serialized
    assert "AVISO INTERNO PARA ADMINISTRADORES" not in serialized


@pytest.mark.django_db
def test_http_idempotency_key_guarantees_at_most_once_and_rejects_payload_mismatch(users):
    listing = _create_published_listing(users["seller_b"])
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    body = {
        "sender_name": "Lucía Compradora",
        "sender_email": "buyer@test.local",
        "topic": "Solicitud de información general",
        "message": "Estoy interesada en conocer si incluye neumáticos de invierno.",
    }
    first = client.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        body,
        format="json",
        HTTP_X_IDEMPOTENCY_KEY="idem-contact-key-2026-001",
    )
    assert first.status_code == 201
    assert SellerContactRequest.objects.filter(listing=listing).count() == 1

    # Reintento de red con idéntica clave e idéntico payload -> devuelve respuesta cacheada sin duplicar fila
    replay = client.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        body,
        format="json",
        HTTP_X_IDEMPOTENCY_KEY="idem-contact-key-2026-001",
    )
    assert replay.status_code == 201
    assert replay["X-Idempotency-Replayed"] == "true"
    assert SellerContactRequest.objects.filter(listing=listing).count() == 1

    # Reutilización indebida de la misma clave con distinto payload -> 409 Conflict
    mismatch = client.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        {**body, "message": "Mensaje alterado con la misma clave idempotente."},
        format="json",
        HTTP_X_IDEMPOTENCY_KEY="idem-contact-key-2026-001",
    )
    assert mismatch.status_code == 409


@pytest.mark.django_db
def test_catalog_faceted_search_aggregations_and_zero_n_plus_one(users):
    for idx in range(15):
        _create_published_listing(users["seller_b"], slug=f"unidad-faceta-{idx}", price=50000 + idx * 1000)

    anon = APIClient()
    with CaptureQueriesContext(connection) as ctx:
        resp = anon.get("/api/v1/catalog/listings/?include_facets=1")
    assert resp.status_code == 200
    body = resp.json()
    assert "facets" in body
    assert body["facets"]["by_fuel_type"]["gasolina"] >= 15
    assert body["facets"]["by_province"]["Madrid"] >= 15
    assert body["facets"]["price_range"]["min_eur"] <= 50000
    assert len(ctx.captured_queries) <= 12


@pytest.mark.django_db
def test_financing_simulator_config_guardrails_and_dealer_verification_rbac(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", reauth=True)
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    pub_cfg = APIClient().get("/api/v1/config/public/").json()
    assert pub_cfg["sections"]["modules_features"]["financing_simulator"] is True
    assert pub_cfg["sections"]["regional"]["reference_tin_pct"] > 0

    # El servidor rechaza tipos TIN absurdos o negativos en configuración
    bad_tin = admin_client.patch(
        "/api/v1/admin/config/sections/regional/",
        {"values": {**pub_cfg["sections"]["regional"], "reference_tin_pct": 65.0}},
        format="json",
    )
    assert bad_tin.status_code == 400

    # Un comprador no puede auto-verificarse como concesionario oficial
    dealer = users["seller_b"]
    assert buyer_client.patch(
        f"/api/v1/admin/users/{dealer.public_id}/",
        {"dealer_verified": True},
        format="json",
    ).status_code == 403

    # Un administrador con MFA y reautenticación sí puede verificar oficialmente al concesionario
    verify_resp = admin_client.patch(
        f"/api/v1/admin/users/{dealer.public_id}/",
        {"dealer_verified": True},
        format="json",
    )
    assert verify_resp.status_code == 200
    dealer.refresh_from_db()
    assert dealer.dealer_verified is True
