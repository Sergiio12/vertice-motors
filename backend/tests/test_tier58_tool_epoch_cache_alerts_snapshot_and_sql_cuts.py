"""Tier 58 TDD — 0-SQL Warm Vehicle Tool Epoch Cache, O(1) Alert Snapshot Cache & Notification/Favorites SQL Cuts."""
from __future__ import annotations

import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, Favorite, VehicleCategory, VehicleListing
from apps.notifications.models import InAppNotification, SavedSearchAlert


@pytest.mark.django_db
def test_tier58_vehicle_tool_endpoints_zero_sql_warm_cache_and_epoch_invalidation():
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(
        slug="coches",
        defaults={"name": "Coches", "is_active": True},
    )
    brand, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche"})
    brand.categories.add(cat)
    seller = User.objects.create_user(
        email="seller.t58@verticemotors.es",
        password="PasswordSegura!2026A",
        full_name="Seller T58",
        role_slug="user",
        account_status="active",
        email_verified=True,
        phone="600123987",
    )
    listing = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        slug="porsche-911-t58",
        title="Porsche 911 Carrera GTS T58",
        model_name="911 Carrera GTS",
        year=2024,
        price_eur=145000,
        mileage_km=6200,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con historial oficial.",
        moderation_notes="Aprobado internamente.",
        status="published",
    )

    anon = APIClient()
    tool_paths = [
        f"/api/v1/catalog/listings/{listing.slug}/financing-scenarios/",
        f"/api/v1/catalog/listings/{listing.slug}/inspection-guide/",
        f"/api/v1/catalog/listings/{listing.slug}/summary-sheet/",
        f"/api/v1/catalog/listings/{listing.slug}/regional-transfer-matrix/",
    ]

    # Cold warm-up + verify encrypted columns deferred on summary-sheet
    with CaptureQueriesContext(connection) as summary_cold_ctx:
        resp_sum = anon.get(f"/api/v1/catalog/listings/{listing.slug}/summary-sheet/")
        assert resp_sum.status_code == 200
    for q in summary_cold_ctx.captured_queries:
        sql = q["sql"]
        if '"catalog_vehiclelisting"' in sql:
            select_clause = sql.split(" FROM ", 1)[0]
            assert '"catalog_vehiclelisting"."description"' not in select_clause
            assert '"catalog_vehiclelisting"."moderation_notes"' not in select_clause
            assert '"mfa_secret"' not in select_clause

    for path in tool_paths:
        assert anon.get(path).status_code == 200

    # Warm requests -> 0 SQL queries on all 4 read-only vehicle tool endpoints
    for path in tool_paths:
        with CaptureQueriesContext(connection) as warm_ctx:
            warm_resp = anon.get(path)
        assert warm_resp.status_code == 200
        assert len(warm_ctx) == 0, f"Expected 0 SQL warm on {path}, got {len(warm_ctx)}"

    # Updating listing price bumps catalog epoch -> summary-sheet immediately reflects new price
    listing.price_eur = 139000
    listing.save(update_fields=["price_eur", "updated_at"])

    refreshed_sum = anon.get(f"/api/v1/catalog/listings/{listing.slug}/summary-sheet/")
    assert refreshed_sum.status_code == 200
    assert refreshed_sum.json()["highlights"]["price_eur"] == 139000


@pytest.mark.django_db
def test_tier58_saved_alerts_snapshot_cache_and_notifications_favorites_sql_cuts():
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(
        slug="coches",
        defaults={"name": "Coches", "is_active": True},
    )
    brand, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW"})
    brand.categories.add(cat)
    buyer = User.objects.create_user(
        email="buyer.t58@verticemotors.es",
        password="PasswordSegura!2026B",
        full_name="Buyer T58",
        role_slug="user",
        account_status="active",
        email_verified=True,
    )
    seller = User.objects.create_user(
        email="owner.t58@verticemotors.es",
        password="PasswordSegura!2026C",
        full_name="Owner T58",
        role_slug="user",
        account_status="active",
        email_verified=True,
    )
    v1 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        slug="bmw-m3-touring-t58",
        title="BMW M3 Competition Touring",
        model_name="M3 Touring",
        year=2024,
        price_eur=108000,
        mileage_km=9400,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad nacional.",
        status="published",
    )
    Favorite.objects.create(user=buyer, listing=v1)
    InAppNotification.objects.create(
        recipient=buyer,
        title="Rebaja verificada",
        body="Una unidad guardada ha ajustado su precio.",
        action_url="/vehiculo/bmw-m3-touring-t58",
        is_read=False,
    )
    InAppNotification.objects.create(
        recipient=buyer,
        title="Bienvenido",
        body="Cuenta activa.",
        is_read=True,
    )

    from apps.platform_config.services import get_published_section

    get_published_section("modules_features")

    client = APIClient()
    client.force_authenticate(user=buyer)

    # 1. Notifications list -> 1 SQL query (no extra COUNT(*) when < 60 items)
    with CaptureQueriesContext(connection) as notif_ctx:
        notif_resp = client.get("/api/v1/notifications/")
    assert notif_resp.status_code == 200
    assert notif_resp.json()["unread_count"] == 1
    assert len(notif_resp.json()["results"]) == 2
    assert len(notif_ctx) == 1, f"Expected 1 SQL query on /api/v1/notifications/, got {len(notif_ctx)}"

    # 2. Favorites list -> no redundant SELECT on catalog_favorite for _user_favorited_ids
    with CaptureQueriesContext(connection) as fav_ctx:
        fav_resp = client.get("/api/v1/favorites/")
    assert fav_resp.status_code == 200
    assert fav_resp.json()["results"][0]["is_favorited"] is True
    fav_selects = [
        q["sql"]
        for q in fav_ctx.captured_queries
        if 'FROM "catalog_favorite"' in q["sql"]
    ]
    assert len(fav_selects) == 0, f"Expected 0 extra catalog_favorite SELECTs, got {len(fav_selects)}"

    # 3. Saved alerts: 0 alerts -> 1 SQL query; warm with >=1 alerts -> 1 SQL query + epoch invalidation
    with CaptureQueriesContext(connection) as empty_alerts_ctx:
        empty_resp = client.get("/api/v1/alerts/saved-searches/")
    assert empty_resp.status_code == 200
    assert empty_resp.json()["results"] == []
    assert len(empty_alerts_ctx) == 1

    SavedSearchAlert.objects.create(
        user=buyer,
        name="BMW gasolina Madrid",
        category_slug="coches",
        brand_slug="bmw",
        fuel_type="gasolina",
        max_price=120000,
    )
    # Prime snapshot cache
    first_alerts = client.get("/api/v1/alerts/saved-searches/")
    assert first_alerts.status_code == 200
    assert first_alerts.json()["results"][0]["live_matches_count"] == 1

    # Warm /api/v1/alerts/saved-searches/ -> 1 SQL query (only SavedSearchAlert)
    with CaptureQueriesContext(connection) as warm_alerts_ctx:
        warm_alerts = client.get("/api/v1/alerts/saved-searches/")
    assert warm_alerts.status_code == 200
    assert warm_alerts.json()["results"][0]["live_matches_count"] == 1
    assert len(warm_alerts_ctx) == 1, f"Expected 1 SQL query warm on /api/v1/alerts/saved-searches/, got {len(warm_alerts_ctx)}"

    # Publishing a second matching BMW invalidates snapshot epoch immediately
    VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        slug="bmw-m2-coupe-t58",
        title="BMW M2 Coupé",
        model_name="M2",
        year=2024,
        price_eur=79000,
        mileage_km=4100,
        power_cv=460,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Segunda unidad.",
        status="published",
    )
    updated_alerts = client.get("/api/v1/alerts/saved-searches/")
    assert updated_alerts.status_code == 200
    assert updated_alerts.json()["results"][0]["live_matches_count"] == 2
    assert updated_alerts.json()["results"][0]["best_match"]["slug"] == "bmw-m2-coupe-t58"
