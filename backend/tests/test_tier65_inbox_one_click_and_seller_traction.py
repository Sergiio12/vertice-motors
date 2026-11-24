"""Tier 65 — Cierre de la bandeja comercial en 1 clic y panel del vendedor con menos consultas."""

from datetime import timedelta

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import (
    Brand,
    Favorite,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.catalog.serializers import build_bulk_seller_stats_cache
from apps.notifications.models import InAppNotification, SavedSearchAlert
from apps.platform_config.services import get_published_bundle
from tests.conftest import login_api_client


@pytest.fixture
def tier65_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    admin = User.objects.create_user(
        email="admin65@verticemotors.es",
        password="AdminPassword65!Secure",
        full_name="Ana Administradora",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
        phone="+34600111333",
    )
    seller = User.objects.create_user(
        email="seller65@verticemotors.es",
        password="SellerPassword65!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="buyer65@verticemotors.es",
        password="BuyerPassword65!Secure",
        full_name="Lucia Compradora",
        role_slug="user",
        email_verified=True,
    )

    base = dict(
        owner=seller,
        category=cat,
        model_name="Macan GTS",
        year=2023,
        mileage_km=18400,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
        description="Unidad con mantenimiento oficial al día y libro de revisiones completo.",
    )
    listings = []
    for idx in range(4):
        v = VehicleListing.objects.create(
            brand=porsche if idx % 2 == 0 else bmw,
            title=f"Porsche Macan GTS #{idx}",
            slug=f"porsche-macan-gts-t65-{idx}",
            price_eur=89900 + idx * 1000,
            **base,
        )
        ListingPriceHistory.objects.create(
            listing=v,
            previous_price_eur=v.price_eur + 3000,
            new_price_eur=v.price_eur,
        )
        listings.append(v)

    for v in listings[:2]:
        Favorite.objects.create(user=buyer, listing=v)

    for v in listings[:3]:
        SellerContactRequest.objects.create(
            listing=v,
            sender_user=buyer,
            sender_name="Lucia Compradora",
            sender_email=buyer.email,
            topic="Disponibilidad",
            message="¿Sigue disponible?",
            status="new",
        )
    SellerContactRequest.objects.create(
        listing=listings[0],
        sender_user=buyer,
        sender_name="Pablo Interesado",
        sender_email="pablo65@verticemotors.es",
        topic="Historial",
        message="¿Tiene libro de mantenimiento?",
        status="answered",
        replied_at=timezone.now(),
    )
    for v in listings[:2]:
        ViewingAppointment.objects.create(
            listing=v,
            requester_user=buyer,
            requester_name="Lucia Compradora",
            requester_email=buyer.email,
            requester_phone="+34600333444",
            appointment_kind="visita_presencial",
            scheduled_for=timezone.now() + timedelta(days=2),
            status="pending",
        )
    ViewingAppointment.objects.create(
        listing=listings[2],
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="videollamada",
        scheduled_for=timezone.now() + timedelta(days=5),
        status="confirmed",
    )
    SavedSearchAlert.objects.create(user=buyer, name="Macan hasta 95.000 €", brand_slug="porsche", max_price=95000)

    get_published_bundle()
    return {"admin": admin, "seller": seller, "buyer": buyer, "listings": listings}


@pytest.mark.django_db
def test_tier65_admin_can_answer_whole_inbox_in_one_click(tier65_setup):
    admin_client = login_api_client(tier65_setup["admin"], "AdminPassword65!Secure", complete_mfa=True)

    inbox = admin_client.get("/api/v1/admin/operations/communications/")
    assert inbox.status_code == 200
    pending_ids = [row["id"] for row in inbox.json()["inquiries"] if row["status"] == "new"]
    assert len(pending_ids) == 3

    res = admin_client.post("/api/v1/admin/operations/inquiries/bulk-answer/", {}, format="json")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["answered_count"] == 3
    assert body["pending_remaining"] == 0

    assert SellerContactRequest.objects.filter(status__in=("new", "read")).count() == 0
    assert SellerContactRequest.objects.filter(status="answered", replied_at__isnull=False).count() == 4
    assert AuditLog.objects.filter(action="admin_inquiries_bulk_answered").exists()

    # Idempotente: repetir la acción no altera nada ni duplica auditoría.
    again = admin_client.post("/api/v1/admin/operations/inquiries/bulk-answer/", {}, format="json")
    assert again.status_code == 200
    assert again.json()["answered_count"] == 0
    assert AuditLog.objects.filter(action="admin_inquiries_bulk_answered").count() == 1


@pytest.mark.django_db
def test_tier65_bulk_answer_selection_and_validation(tier65_setup):
    admin_client = login_api_client(tier65_setup["admin"], "AdminPassword65!Secure", complete_mfa=True)
    first = SellerContactRequest.objects.filter(status="new").order_by("id").first()
    assert first is not None

    selected = admin_client.post(
        "/api/v1/admin/operations/inquiries/bulk-answer/", {"ids": [first.pk]}, format="json"
    )
    assert selected.status_code == 200
    assert selected.json()["answered_count"] == 1
    assert selected.json()["pending_remaining"] == 2

    empty = admin_client.post("/api/v1/admin/operations/inquiries/bulk-answer/", {"ids": []}, format="json")
    assert empty.status_code == 400
    assert empty.json()["error"]["code"] == "invalid_bulk_selection"

    broken = admin_client.post(
        "/api/v1/admin/operations/inquiries/bulk-answer/", {"ids": ["abc"]}, format="json"
    )
    assert broken.status_code == 400
    assert broken.json()["error"]["code"] == "invalid_bulk_selection"


@pytest.mark.django_db
def test_tier65_bulk_answer_requires_admin_permission(tier65_setup):
    seller_client = login_api_client(tier65_setup["seller"], "SellerPassword65!Secure")
    res = seller_client.post("/api/v1/admin/operations/inquiries/bulk-answer/", {}, format="json")
    assert res.status_code in (401, 403)
    assert SellerContactRequest.objects.filter(status="new").count() == 3

    anon = APIClient()
    assert anon.post("/api/v1/admin/operations/inquiries/bulk-answer/", {}, format="json").status_code in (401, 403)


@pytest.mark.django_db
def test_tier65_admin_confirms_pending_appointments_in_one_click(tier65_setup):
    admin_client = login_api_client(tier65_setup["admin"], "AdminPassword65!Secure", complete_mfa=True)
    buyer = tier65_setup["buyer"]

    res = admin_client.post("/api/v1/admin/operations/appointments/bulk-confirm/", {}, format="json")
    assert res.status_code == 200, res.content
    assert res.json() == {"confirmed_count": 2, "pending_remaining": 0}
    assert ViewingAppointment.objects.filter(status="pending").count() == 0

    # Cada solicitante recibe su aviso, sin duplicados ni notificaciones cruzadas.
    notifications = InAppNotification.objects.filter(recipient=buyer)
    assert notifications.count() == 2
    assert all("Cita confirmada" in n.title for n in notifications)
    assert AuditLog.objects.filter(action="admin_appointments_bulk_confirmed").exists()

    # Las citas ya confirmadas no se ven afectadas por una segunda pasada.
    again = admin_client.post("/api/v1/admin/operations/appointments/bulk-confirm/", {}, format="json")
    assert again.status_code == 200
    assert again.json()["confirmed_count"] == 0
    assert ViewingAppointment.objects.filter(status="confirmed").count() == 3


@pytest.mark.django_db
def test_tier65_seller_panel_needs_fewer_queries(tier65_setup):
    """La tracción y los favoritos del panel del vendedor se resuelven dentro del propio SELECT."""
    seller_client = login_api_client(tier65_setup["seller"], "SellerPassword65!Secure")
    cache.clear()
    get_published_bundle()
    seller_client.get("/api/v1/seller/listings/?include_summary=1")  # calienta caché de configuración

    with CaptureQueriesContext(connection) as ctx:
        res = seller_client.get("/api/v1/seller/listings/?include_summary=1")
    assert res.status_code == 200
    body = res.json()
    assert len(body["results"]) == 4
    # 3 de middleware + listado, imágenes, historial, métricas del vendedor y tasaciones.
    assert len(ctx.captured_queries) <= 11, f"Panel del vendedor demasiado costoso: {len(ctx.captured_queries)}"

    traction = {row["slug"]: row["seller_traction"] for row in body["results"]}
    assert traction["porsche-macan-gts-t65-0"]["favorites_count"] == 1
    assert traction["porsche-macan-gts-t65-0"]["inquiries_count"] == 2
    assert traction["porsche-macan-gts-t65-0"]["unanswered_inquiries_count"] == 1
    assert traction["porsche-macan-gts-t65-0"]["appointments_count"] == 1
    assert traction["porsche-macan-gts-t65-3"]["favorites_count"] == 0
    assert traction["porsche-macan-gts-t65-3"]["appointments_count"] == 0

    assert body["summary"]["published_count"] == 4
    assert body["summary"]["unanswered_inquiries_count"] == 3
    assert body["summary"]["pending_appointments_count"] == 2
    assert body["summary"]["favorites_received_count"] == 2
    # Los favoritos se resuelven como subconsultas dentro del propio SELECT del listado
    # (no como una consulta aparte por cada petición del panel).
    statements_with_favs = [q["sql"] for q in ctx.captured_queries if "catalog_favorite" in q["sql"]]
    assert 0 < len(statements_with_favs) <= 2, statements_with_favs
    assert not any(q["sql"].startswith('SELECT "catalog_favorite"."listing_id" AS') for q in ctx.captured_queries)


@pytest.mark.django_db
def test_tier65_seller_listing_flags_viewer_favorite_without_extra_query(tier65_setup):
    buyer = tier65_setup["buyer"]
    Favorite.objects.create(user=buyer, listing=tier65_setup["listings"][3])

    # El vendedor ve sus anuncios: ninguno marcado como favorito propio.
    seller_client = login_api_client(tier65_setup["seller"], "SellerPassword65!Secure")
    seller_rows = seller_client.get("/api/v1/seller/listings/").json()["results"]
    assert all(row["is_favorited"] is False for row in seller_rows)

    # El comprador ve en su panel de favoritos exactamente las unidades que guardó.
    buyer_client = login_api_client(buyer, "BuyerPassword65!Secure")
    fav_rows = buyer_client.get("/api/v1/favorites/").json()["results"]
    assert len(fav_rows) == 3
    assert all(row["is_favorited"] is True for row in fav_rows)


@pytest.mark.django_db
def test_tier65_favorites_price_drop_uses_annotated_aggregate(tier65_setup):
    buyer_client = login_api_client(tier65_setup["buyer"], "BuyerPassword65!Secure")
    body = buyer_client.get("/api/v1/favorites/?include_alerts=1").json()
    drops = {row["slug"]: row["has_recent_price_drop"] for row in body["results"]}
    assert drops["porsche-macan-gts-t65-0"] is True
    assert body["portfolio_summary"]["price_drops_count"] == 2
    assert body["portfolio_summary"]["max_price_drop_eur"] == 3000


@pytest.mark.django_db
def test_tier65_bulk_seller_stats_cache_keeps_public_numbers(tier65_setup):
    listings = list(VehicleListing.objects.select_related("owner").filter(status="published")[:4])
    stats = build_bulk_seller_stats_cache(listings)
    seller = tier65_setup["seller"]
    assert set(stats.keys()) == {seller.pk}
    row = stats[seller.pk]
    assert row["published_listings_count"] == 4
    assert row["sold_listings_count"] == 0
    assert row["response_rate_pct"] == 25
    assert row["response_badge_es"]
