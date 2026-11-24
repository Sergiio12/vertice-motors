from datetime import timedelta

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User, UserSession
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import InAppNotification
from apps.platform_config.services import get_published_bundle


@pytest.fixture
def tier61_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    seller_secret = pyotp.random_base32()
    buyer_secret = pyotp.random_base32()
    admin_secret = pyotp.random_base32()

    seller = User.objects.create_user(
        email="seller61@verticemotors.es",
        password="SellerPassword61!Secure",
        full_name="Carlos Vendedor",
        role_slug="user",
        email_verified=True,
        mfa_secret=seller_secret,
        phone="+34600111222",
    )
    buyer = User.objects.create_user(
        email="buyer61@verticemotors.es",
        password="BuyerPassword61!Secure",
        full_name="Lucia Compradora",
        role_slug="user",
        email_verified=True,
        mfa_secret=buyer_secret,
        phone="+34600333444",
    )
    other_seller = User.objects.create_user(
        email="other61@verticemotors.es",
        password="OtherPassword61!Secure",
        full_name="Otro Vendedor",
        role_slug="user",
        email_verified=True,
    )
    admin = User.objects.create_user(
        email="admin61@verticemotors.es",
        password="AdminPassword61!Secure",
        full_name="Elena Admin",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret=admin_secret,
        is_staff=True,
    )

    v1 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=porsche,
        title="Porsche 911 GT3 Touring",
        slug="porsche-911-gt3-t61",
        model_name="911 GT3",
        year=2024,
        mileage_km=6200,
        power_cv=510,
        fuel_type="gasolina",
        transmission="manual",
        province="Madrid",
        city="Madrid",
        price_eur=189000,
        status="published",
        description="Unidad nacional impecable con historial completo.",
        moderation_notes="Nota confidencial interna.",
    )
    v2 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=bmw,
        title="BMW M3 Touring",
        slug="bmw-m3-touring-t61",
        model_name="M3 Touring",
        year=2024,
        mileage_km=9400,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        province="Barcelona",
        city="Barcelona",
        price_eur=109500,
        status="published",
        description="Unidad xDrive con paquete M Carbon.",
        moderation_notes="Segunda nota interna.",
    )
    v_other = VehicleListing.objects.create(
        owner=other_seller,
        category=cat,
        brand=bmw,
        title="BMW i4 M50 Ajeno",
        slug="bmw-i4-m50-other-t61",
        model_name="i4 M50",
        year=2024,
        mileage_km=8000,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        province="Valencia",
        city="Valencia",
        price_eur=64900,
        status="published",
    )

    get_published_bundle()
    return {
        "seller": seller,
        "buyer": buyer,
        "other_seller": other_seller,
        "admin": admin,
        "admin_secret": admin_secret,
        "v1": v1,
        "v2": v2,
        "v_other": v_other,
    }


def _login_session_client(*, email: str, password: str, totp_secret: str | None = None, ua: str = "Tier61Agent/1.0") -> APIClient:
    client = APIClient(HTTP_USER_AGENT=ua)
    res = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")
    assert res.status_code == 200, res.content
    body = res.json()
    if body.get("mfaRequired") or body.get("mfa_required"):
        assert totp_secret is not None
        code = pyotp.TOTP(totp_secret).now()
        mfa_res = client.post("/api/v1/auth/mfa/verify/", {"code": code}, format="json")
        assert mfa_res.status_code == 200, mfa_res.content
    return client


@pytest.mark.django_db
def test_tier61_middleware_defers_encrypted_user_agent_on_non_admin_paths_and_enforces_ua_on_admin(tier61_setup):
    buyer_client = _login_session_client(
        email="buyer61@verticemotors.es",
        password="BuyerPassword61!Secure",
        ua="BuyerDesktopBrowser/128.0",
    )
    get_published_bundle()

    with CaptureQueriesContext(connection) as non_admin_ctx:
        fav_res = buyer_client.get("/api/v1/favorites/")
    assert fav_res.status_code == 200

    session_tbl = UserSession._meta.db_table
    session_queries = [q["sql"] for q in non_admin_ctx.captured_queries if session_tbl in q["sql"]]
    assert len(session_queries) == 1
    select_head = session_queries[0].split("FROM")[0].lower()
    assert "user_agent" not in select_head, (
        f"Non-admin authenticated request must defer EncryptedTextField user_agent, got SQL: {session_queries[0]}"
    )

    # Admin path MUST still inspect user_agent and revoke session on anomalous UA mismatch (OWASP A07)
    admin_client = _login_session_client(
        email="admin61@verticemotors.es",
        password="AdminPassword61!Secure",
        totp_secret=tier61_setup["admin_secret"],
        ua="TrustedAdminWorkstation/1.0",
    )
    mismatch_res = admin_client.get(
        "/api/v1/admin/status-ribbon/",
        HTTP_USER_AGENT="HijackedDifferentDevice/9.9",
    )
    assert mismatch_res.status_code == 401
    assert mismatch_res.json()["error"]["code"] == "session_context_mismatch"


@pytest.mark.django_db
def test_tier61_unified_account_communications_overview_and_seller_bulk_appointment_confirm(tier61_setup):
    seller = tier61_setup["seller"]
    buyer = tier61_setup["buyer"]
    v1 = tier61_setup["v1"]
    v2 = tier61_setup["v2"]
    v_other = tier61_setup["v_other"]

    SellerContactRequest.objects.create(
        listing=v1,
        sender_user=buyer,
        sender_name="Lucia Compradora",
        sender_email=buyer.email,
        topic="Disponibilidad",
        message="¿Sigue disponible el GT3?",
        status="new",
    )
    SellerContactRequest.objects.create(
        listing=v_other,
        sender_user=seller,
        sender_name=seller.full_name,
        sender_email=seller.email,
        topic="Consulta propia enviada",
        message="¿Aceptáis coche a cambio?",
        status="new",
    )
    now = timezone.now()
    a1 = ViewingAppointment.objects.create(
        listing=v1,
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="visita_presencial",
        scheduled_for=now + timedelta(days=2),
        status="pending",
    )
    a2 = ViewingAppointment.objects.create(
        listing=v2,
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="videollamada",
        scheduled_for=now + timedelta(days=3),
        status="pending",
    )
    a_other = ViewingAppointment.objects.create(
        listing=v_other,
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        appointment_kind="visita_presencial",
        scheduled_for=now + timedelta(days=4),
        status="pending",
    )
    InAppNotification.objects.create(
        recipient=seller,
        category="inquiry",
        title="Nueva consulta recibida",
        body="Lucia preguntó por el GT3",
    )

    seller_client = _login_session_client(
        email="seller61@verticemotors.es",
        password="SellerPassword61!Secure",
    )
    get_published_bundle()

    with CaptureQueriesContext(connection) as overview_ctx:
        ov_res = seller_client.get("/api/v1/account/communications-overview/")
    assert ov_res.status_code == 200, ov_res.content
    ov = ov_res.json()
    assert ov["unified"] is True
    assert len(ov["sent_inquiries"]["results"]) == 1
    assert len(ov["received_inquiries"]["results"]) == 1
    assert ov["received_inquiries"]["summary"]["pending_count"] == 1
    assert len(ov["received_appointments"]["results"]) == 2
    assert ov["received_appointments"]["summary"]["pending_count"] == 2
    assert ov["notifications"]["unread_count"] == 1
    assert len(overview_ctx.captured_queries) <= 8, (
        f"Expected <= 8 SQL queries for unified communications overview, got {len(overview_ctx.captured_queries)}"
    )
    for q in overview_ctx.captured_queries:
        head = q["sql"].split("FROM")[0].lower()
        assert "moderation_notes" not in head

    # Seller 1-click bulk confirm of own pending appointments
    bulk_res = seller_client.post(
        "/api/v1/seller/appointments/bulk-confirm/",
        {"seller_response": "Confirmada tu visita, te esperamos puntualmente."},
        format="json",
    )
    assert bulk_res.status_code == 200, bulk_res.content
    bulk_body = bulk_res.json()
    assert bulk_body["confirmed_count"] == 2

    a1.refresh_from_db()
    a2.refresh_from_db()
    a_other.refresh_from_db()
    assert a1.status == "confirmed"
    assert a2.status == "confirmed"
    assert "Confirmada tu visita" in a1.seller_response
    # Other seller's appointment MUST remain untouched
    assert a_other.status == "pending"
    assert InAppNotification.objects.filter(recipient=buyer).count() == 2
    assert verify_audit_chain_integrity()["valid"] is True


@pytest.mark.django_db
def test_tier61_admin_analytics_sql_consolidation_and_bulk_abuse_report_resolution(tier61_setup):
    admin_client = _login_session_client(
        email="admin61@verticemotors.es",
        password="AdminPassword61!Secure",
        totp_secret=tier61_setup["admin_secret"],
    )
    v1 = tier61_setup["v1"]
    v2 = tier61_setup["v2"]
    buyer = tier61_setup["buyer"]

    r1 = ListingAbuseReport.objects.create(
        listing=v1,
        reporter_user=buyer,
        reason="suplantacion",
        details="Sospecha de fotografías ajenas.",
        status="open",
    )
    r2 = ListingAbuseReport.objects.create(
        listing=v2,
        reporter_user=buyer,
        reason="datos_incorrectos",
        details="Ficha técnica con errata leve.",
        status="open",
    )

    cache.clear()
    get_published_bundle()

    with CaptureQueriesContext(connection) as cold_analytics_ctx:
        an_res = admin_client.get("/api/v1/admin/analytics/overview/")
    assert an_res.status_code == 200
    an_body = an_res.json()
    assert an_body["inventory"]["published"] == 3
    assert an_body["community"]["openAbuseReports"] == 2
    assert len(cold_analytics_ctx.captured_queries) <= 8, (
        f"Expected <= 8 SQL queries on cold AdminAnalyticsOverviewView, got {len(cold_analytics_ctx.captured_queries)}"
    )

    with CaptureQueriesContext(connection) as warm_analytics_ctx:
        an_warm = admin_client.get("/api/v1/admin/analytics/overview/")
    assert an_warm.status_code == 200
    assert len(warm_analytics_ctx.captured_queries) <= 3
    assert not any("catalog_" in q["sql"] for q in warm_analytics_ctx.captured_queries)

    # Bulk dismiss r2 first, then bulk uphold+withdraw r1
    dismiss_res = admin_client.post(
        "/api/v1/admin/moderation/reports/bulk-resolve/",
        {
            "public_ids": [str(r2.public_id)],
            "status": "dismissed",
            "resolution_notes": "Verificado anuncio legítimo sin errata relevante.",
        },
        format="json",
    )
    assert dismiss_res.status_code == 200, dismiss_res.content
    assert dismiss_res.json()["resolved_count"] == 1
    r2.refresh_from_db()
    v2.refresh_from_db()
    assert r2.status == "dismissed"
    assert v2.status == "published"

    uphold_res = admin_client.post(
        "/api/v1/admin/moderation/reports/bulk-resolve/",
        {
            "public_ids": [str(r1.public_id)],
            "status": "upheld",
            "listing_action": "withdraw",
            "resolution_notes": "Retirado cautelarmente tras confirmar incidencia.",
        },
        format="json",
    )
    assert uphold_res.status_code == 200, uphold_res.content
    assert uphold_res.json()["resolved_count"] == 1
    assert uphold_res.json()["affected_listings_count"] == 1
    r1.refresh_from_db()
    v1.refresh_from_db()
    assert r1.status == "upheld"
    assert v1.status == "withdrawn"

    # AdminAnalyticsOverviewView cache must be invalidated automatically -> openAbuseReports == 0
    an_after = admin_client.get("/api/v1/admin/analytics/overview/")
    assert an_after.status_code == 200
    assert an_after.json()["community"]["openAbuseReports"] == 0
    assert verify_audit_chain_integrity()["valid"] is True
