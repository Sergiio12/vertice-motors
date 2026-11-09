"""
Tier 55 TDD — Cierre del bucle en tiempo real de alertas «Avísame si baja de precio»
(sin duplicados con favoritos), colapso SQL + caché invalidada por señales en
AdminAnalyticsOverviewView y agregación O(1) en SellerDashboardSummaryView.
"""
from __future__ import annotations

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    Favorite,
    ListingAbuseReport,
    VehicleCategory,
    VehicleListing,
)
from apps.notifications.models import InAppNotification, SavedSearchAlert
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier55_price_drop_notifies_saved_search_alert_watchers_without_duplicate_for_favorites():
    VehicleListing.objects.all().delete()
    InAppNotification.objects.all().delete()
    SavedSearchAlert.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller.t55@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Carlos Vendedor T55",
        role_slug="user",
        email_verified=True,
    )
    buyer_watch = User.objects.create_user(
        email="watch.t55@verticemotors.es",
        password="Buy3r!Strong#2026",
        full_name="Lucia Alerta T55",
        role_slug="user",
        email_verified=True,
    )
    buyer_both = User.objects.create_user(
        email="both.t55@verticemotors.es",
        password="Buy3r!Strong#2026",
        full_name="Mateo Ambos T55",
        role_slug="user",
        email_verified=True,
    )

    listing = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="911 Carrera",
        title="Porsche 911 Carrera",
        slug="porsche-911-t55",
        year=2024,
        mileage_km=6800,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=150000,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con libro oficial sellado y revisión recién pasada.",
        status="published",
    )

    # Buyer 1: solo alerta «Avísame si baja de precio» (max_price = 149.999 €)
    watch_alert = SavedSearchAlert.objects.create(
        user=buyer_watch,
        name="Bajada: Porsche 911 Carrera",
        category_slug="coches",
        brand_slug="porsche",
        query_text="911 Carrera",
        max_price=149999,
        is_active=True,
    )

    # Buyer 2: tanto favorito como alerta de bajada activa (no debe recibir notificación duplicada)
    Favorite.objects.create(user=buyer_both, listing=listing)
    SavedSearchAlert.objects.create(
        user=buyer_both,
        name="Bajada: Porsche 911 Carrera",
        category_slug="coches",
        brand_slug="porsche",
        query_text="911 Carrera",
        max_price=149999,
        is_active=True,
    )

    seller_client = login_api_client(seller, "Sell3r!Strong#2026")

    # 1. El simulador de impacto de precio informa cuántos compradores con seguimiento activo recibirán aviso
    r_sim = seller_client.post(
        f"/api/v1/seller/listings/{listing.public_id}/price-impact/",
        {"simulated_price_eur": 144900},
        format="json",
    )
    assert r_sim.status_code == 200
    sim_data = r_sim.json()
    assert sim_data["newly_notified_watchers_count"] == 2
    assert "seguimiento activo" in sim_data["plain_explanation_es"]

    # 2. Al guardar la rebaja de precio, se notifica a ambos compradores sin duplicar al que tenía ambos
    r_patch = seller_client.patch(
        f"/api/v1/seller/listings/{listing.public_id}/",
        {"price_eur": 144900},
        format="json",
    )
    assert r_patch.status_code == 200

    watch_notifs = list(InAppNotification.objects.filter(recipient=buyer_watch))
    assert len(watch_notifs) == 1
    assert watch_notifs[0].category == "price_drop"
    assert watch_notifs[0].action_url == "/vehiculo/porsche-911-t55"

    both_notifs = list(InAppNotification.objects.filter(recipient=buyer_both))
    assert len(both_notifs) == 1

    watch_alert.refresh_from_db()
    assert watch_alert.matches_count == 1
    assert watch_alert.last_triggered_at is not None


@pytest.mark.django_db
def test_tier55_admin_analytics_overview_warm_cache_signal_invalidation_and_seller_summary_agg():
    VehicleListing.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t55@verticemotors.es",
        password="Adm1n!Strong#2026",
        full_name="Elena Admin T55",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    seller = User.objects.create_user(
        email="seller2.t55@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Propietario Flota T55",
        role_slug="user",
        email_verified=True,
    )

    for idx in range(10):
        v = VehicleListing.objects.create(
            owner=seller,
            category=cat_cars,
            brand=porsche,
            model_name=f"Taycan {idx}",
            title=f"Porsche Taycan {idx}",
            slug=f"porsche-taycan-t55-{idx}",
            year=2024,
            mileage_km=4000 + idx * 300,
            power_cv=408,
            fuel_type="electrico" if idx % 2 == 0 else "hibrido",
            transmission="automatico",
            price_eur=95000 + idx * 1000,
            province="Madrid",
            city="Madrid",
            description="Unidad nacional impecable con batería revisada y libro sellado.",
            status="published",
        )
        if idx == 0:
            ListingAbuseReport.objects.create(
                listing=v,
                reason="datos_incorrectos",
                details="Comprobación rutinaria.",
            )

    admin_client = login_api_client(admin_user, "Adm1n!Strong#2026", complete_mfa=True)
    admin_client.get("/api/v1/config/public/")

    with CaptureQueriesContext(connection) as ctx_cold:
        r_cold = admin_client.get("/api/v1/admin/analytics/overview/")
    assert r_cold.status_code == 200
    assert r_cold.json()["inventory"]["published"] == 10
    assert len(ctx_cold) <= 13, f"Expected <= 13 cold SQL queries on analytics overview, got {len(ctx_cold)}"

    with CaptureQueriesContext(connection) as ctx_warm:
        r_warm = admin_client.get("/api/v1/admin/analytics/overview/")
    assert r_warm.status_code == 200
    assert len(ctx_warm) <= 3, f"Expected <= 3 warm SQL queries on analytics overview, got {len(ctx_warm)}"

    # Nueva solicitud invalida automáticamente la caché por señal
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="Macan Pendiente",
        title="Porsche Macan Pendiente",
        slug="porsche-macan-pend-t55",
        year=2024,
        mileage_km=9000,
        power_cv=265,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=74000,
        province="Madrid",
        city="Madrid",
        description="Solicitud recién enviada.",
        status="pending_moderation",
    )
    r_after = admin_client.get("/api/v1/admin/analytics/overview/")
    assert r_after.status_code == 200
    assert r_after.json()["inventory"]["pendingModeration"] == 1

    # SellerDashboardSummaryView consolidado en <= 6 consultas SQL
    seller_client = login_api_client(seller, "Sell3r!Strong#2026")
    seller_client.get("/api/v1/config/public/")
    with CaptureQueriesContext(connection) as ctx_seller:
        r_sum = seller_client.get("/api/v1/seller/dashboard-summary/")
    assert r_sum.status_code == 200
    assert r_sum.json()["published_count"] == 10
    assert r_sum.json()["pending_moderation_count"] == 1
    assert len(ctx_seller) <= 6, f"Expected <= 6 SQL queries on seller summary, got {len(ctx_seller)}"
