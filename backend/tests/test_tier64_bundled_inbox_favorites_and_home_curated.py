"""Tier 64 — bandeja comercial embebida en analítica, guardados en una petición, alertas en 1 clic
y portada curada con menos consultas."""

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
from apps.catalog import views as catalog_views
from apps.catalog.models import (
    Brand,
    Favorite,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import SavedSearchAlert
from apps.platform_config.services import get_published_bundle
from tests.conftest import login_api_client


@pytest.fixture
def tier64_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    admin = User.objects.create_user(
        email="admin64@verticemotors.es",
        password="AdminPassword64!Secure",
        full_name="Ana Administradora",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
        phone="+34600111222",
    )
    seller = User.objects.create_user(
        email="seller64@verticemotors.es",
        password="SellerPassword64!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="buyer64@verticemotors.es",
        password="BuyerPassword64!Secure",
        full_name="Lucia Compradora",
        role_slug="user",
        email_verified=True,
    )
    other = User.objects.create_user(
        email="other64@verticemotors.es",
        password="OtherPassword64!Secure",
        full_name="Pablo Tercero",
        role_slug="user",
        email_verified=True,
    )

    base_kwargs = dict(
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
        description="Unidad con mantenimiento oficial al día.",
    )
    v1 = VehicleListing.objects.create(
        brand=porsche, title="Porsche Macan GTS", slug="porsche-macan-gts-t64", price_eur=89900, **base_kwargs
    )
    v2 = VehicleListing.objects.create(
        brand=bmw, title="BMW X5 xDrive40d", slug="bmw-x5-xdrive40d-t64", price_eur=74900, **base_kwargs
    )
    VehicleListing.objects.create(
        brand=porsche, title="Porsche 911 Carrera", slug="porsche-911-carrera-t64", price_eur=149000, **base_kwargs
    )

    Favorite.objects.create(user=buyer, listing=v1)
    Favorite.objects.create(user=buyer, listing=v2)
    Favorite.objects.create(user=other, listing=v1)

    SellerContactRequest.objects.create(
        listing=v1,
        sender_user=buyer,
        sender_name="Lucia Compradora",
        sender_email=buyer.email,
        topic="Disponibilidad",
        message="¿Sigue disponible el Macan?",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=v2,
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
        status="pending",
    )

    for idx, active in enumerate([True, False, True, False]):
        SavedSearchAlert.objects.create(
            user=buyer,
            name=f"Alerta {idx}",
            brand_slug="porsche",
            max_price=90000 + idx,
            is_active=active,
        )
    SavedSearchAlert.objects.create(user=other, name="Alerta ajena", brand_slug="bmw", max_price=50000, is_active=True)

    get_published_bundle()
    return {
        "admin": admin,
        "seller": seller,
        "buyer": buyer,
        "other": other,
        "v1": v1,
        "v2": v2,
    }


def _login_session_client(*, email: str, password: str) -> APIClient:
    client = APIClient(HTTP_USER_AGENT="Tier64Agent/1.0")
    res = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")
    assert res.status_code == 200, res.content
    return client


@pytest.mark.django_db
def test_tier64_analytics_overview_embeds_communications_in_one_request(tier64_setup):
    """El enlace directo «?tab=analytics&inbox=…» se resuelve con una sola petición."""
    client = login_api_client(tier64_setup["admin"], "AdminPassword64!Secure", complete_mfa=True)

    plain = client.get("/api/v1/admin/analytics/overview/")
    assert plain.status_code == 200
    assert "communications" not in plain.json()

    cache.clear()
    combined = client.get("/api/v1/admin/analytics/overview/?include_communications=1")
    assert combined.status_code == 200
    body = combined.json()
    assert body["inventory"]["published"] >= 3
    communications = body["communications"]
    assert len(communications["inquiries"]) == 1
    assert communications["inquiries"][0]["sender_name"] == "Lucia Compradora"
    assert len(communications["appointments"]) == 1
    assert communications["appointments"][0]["status"] == "pending"

    # Misma estructura que el endpoint dedicado (un único constructor compartido).
    dedicated = client.get("/api/v1/admin/operations/communications/")
    assert dedicated.status_code == 200
    assert set(dedicated.json().keys()) == {"inquiries", "appointments"}
    assert len(dedicated.json()["inquiries"]) == len(communications["inquiries"])

    assert catalog_views.build_admin_communications_payload.__module__ == "apps.catalog.views"
    builder = catalog_views.build_admin_communications_payload(inquiry_limit=0, appointment_limit=0)
    assert builder == {"inquiries": [], "appointments": []}


@pytest.mark.django_db
def test_tier64_communications_payload_respects_limits(tier64_setup):
    payload = catalog_views.build_admin_communications_payload(inquiry_limit=0, appointment_limit=1)
    assert payload["inquiries"] == []
    assert len(payload["appointments"]) == 1

    payload_default = catalog_views.build_admin_communications_payload()
    assert len(payload_default["inquiries"]) == 1
    assert set(payload_default["inquiries"][0].keys()) >= {"id", "sender_name", "status", "status_label"}


@pytest.mark.django_db
def test_tier64_favorites_bundle_alerts_without_extra_request(tier64_setup):
    """Pestaña «Guardados»: vehículos + resumen + alertas en 1 petición y SQL acotado."""
    client = _login_session_client(email="buyer64@verticemotors.es", password="BuyerPassword64!Secure")

    plain = client.get("/api/v1/favorites/")
    assert plain.status_code == 200
    assert "saved_alerts" not in plain.json()

    bundled = client.get("/api/v1/favorites/?include_alerts=1")
    assert bundled.status_code == 200
    body = bundled.json()
    assert len(body["results"]) == 2
    assert body["portfolio_summary"]["saved_count"] == 2
    assert len(body["saved_alerts"]) == 4
    assert {a["name"] for a in body["saved_alerts"]} == {"Alerta 0", "Alerta 1", "Alerta 2", "Alerta 3"}

    # Solo las alertas propias, nunca las de otros usuarios.
    assert "Alerta ajena" not in {a["name"] for a in body["saved_alerts"]}

    with CaptureQueriesContext(connection) as ctx:
        client.get("/api/v1/favorites/?include_alerts=1")
    # 3 de middleware/sesión + favoritos + alertas: constante, sin N+1 por alerta guardada.
    assert len(ctx.captured_queries) <= 7, f"Demasiadas consultas: {len(ctx.captured_queries)}"


@pytest.mark.django_db
def test_tier64_bulk_toggle_alerts_activates_and_pauses_all_own_alerts(tier64_setup):
    buyer = tier64_setup["buyer"]
    other = tier64_setup["other"]
    client = _login_session_client(email="buyer64@verticemotors.es", password="BuyerPassword64!Secure")

    paused = client.post("/api/v1/alerts/saved-searches/bulk-toggle/", {"is_active": False}, format="json")
    assert paused.status_code == 200, paused.content
    assert paused.json() == {"is_active": False, "updated_count": 4}
    assert SavedSearchAlert.objects.filter(user=buyer, is_active=True).count() == 0
    # Las alertas de terceros quedan intactas.
    assert SavedSearchAlert.objects.filter(user=other, is_active=True).count() == 1

    activated = client.post("/api/v1/alerts/saved-searches/bulk-toggle/", {"is_active": True}, format="json")
    assert activated.status_code == 200
    assert activated.json()["updated_count"] == 4
    assert SavedSearchAlert.objects.filter(user=buyer, is_active=True).count() == 4

    assert AuditLog.objects.filter(action__icontains="saved_search_bulk_toggled").exists()

    invalid = client.post("/api/v1/alerts/saved-searches/bulk-toggle/", {"is_active": "sí"}, format="json")
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "invalid_state"

    over_limit = client.post(
        "/api/v1/alerts/saved-searches/bulk-toggle/",
        {"is_active": True, "public_ids": [str(i) for i in range(1, 40)]},
        format="json",
    )
    assert over_limit.status_code == 400
    assert over_limit.json()["error"]["code"] == "invalid_bulk_selection"


@pytest.mark.django_db
def test_tier64_bulk_toggle_alerts_selection_is_scoped_to_owner(tier64_setup):
    buyer = tier64_setup["buyer"]
    other = tier64_setup["other"]
    own = SavedSearchAlert.objects.filter(user=buyer).order_by("created_at").first()
    foreign = SavedSearchAlert.objects.filter(user=other).first()
    assert own and foreign

    client = _login_session_client(email="buyer64@verticemotors.es", password="BuyerPassword64!Secure")
    res = client.post(
        "/api/v1/alerts/saved-searches/bulk-toggle/",
        {"is_active": False, "public_ids": [str(own.public_id), str(foreign.public_id)]},
        format="json",
    )
    assert res.status_code == 200
    assert res.json()["updated_count"] == 1
    own.refresh_from_db()
    foreign.refresh_from_db()
    assert own.is_active is False
    assert foreign.is_active is True


@pytest.mark.django_db
def test_tier64_home_curated_uses_single_aggregate_and_hides_nothing(tier64_setup):
    """La portada curada mantiene sus colecciones con menos consultas en frío."""
    client = APIClient(HTTP_USER_AGENT="Tier64Agent/1.0")
    cache.clear()

    with CaptureQueriesContext(connection) as ctx:
        cold = client.get("/api/v1/catalog/home-curated/")
    assert cold.status_code == 200
    body = cold.json()
    assert body["summary"]["published_total"] == 3
    assert body["summary"]["dgt_eco_zero_count"] >= 0
    assert body["featured_vehicles"]
    assert body["latest_arrivals"]
    assert len(ctx.captured_queries) <= 18, f"Portada curada demasiado costosa: {len(ctx.captured_queries)}"

    with CaptureQueriesContext(connection) as warm_ctx:
        warm = client.get("/api/v1/catalog/home-curated/")
    assert warm.status_code == 200
    assert len(warm_ctx.captured_queries) == 0

    # Sin destacados, «Destacados» reutiliza la colección de recién llegados (mismos coches).
    assert [c["slug"] for c in body["featured_vehicles"]] == [c["slug"] for c in body["latest_arrivals"]]


@pytest.mark.django_db
def test_tier64_home_curated_personalizes_favorites_in_one_query(tier64_setup):
    client = _login_session_client(email="buyer64@verticemotors.es", password="BuyerPassword64!Secure")
    cache.clear()

    cold = client.get("/api/v1/catalog/home-curated/")
    assert cold.status_code == 200
    favorited = [
        card["slug"]
        for col in (
            "featured_vehicles",
            "latest_arrivals",
            "exclusive_opportunities",
            "sports_vehicles",
            "premium_suvs",
            "executive_sedans",
            "hybrid_electric_vehicles",
        )
        for card in cold.json().get(col, [])
        if card.get("is_favorited")
    ]
    assert "porsche-macan-gts-t64" in favorited
    assert "bmw-x5-xdrive40d-t64" in favorited

    with CaptureQueriesContext(connection) as ctx:
        warm = client.get("/api/v1/catalog/home-curated/")
    assert warm.status_code == 200
    favorited_warm = [
        card["slug"]
        for col in ("featured_vehicles", "latest_arrivals", "sports_vehicles")
        for card in warm.json().get(col, [])
        if card.get("is_favorited")
    ]
    assert "porsche-macan-gts-t64" in favorited_warm
    # Caché caliente + personalización: solo las consultas de sesión.
    assert len(ctx.captured_queries) <= 4, f"Personalización demasiado costosa: {len(ctx.captured_queries)}"
