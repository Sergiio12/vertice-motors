"""
Tier 54 TDD — Eliminación de N+1 masivos en moderación/vendedor/alertas (O(1) SQL),
caché en caliente de CMS cifrado con invalidación por señales y concurrencia Gunicorn gthread.
"""
from __future__ import annotations

from pathlib import Path

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
)
from apps.cms.models import FaqItem, PublicPage
from apps.notifications.models import SavedSearchAlert
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier54_moderation_and_seller_queues_eliminate_n_plus_one_across_15_distinct_sellers(users):
    VehicleListing.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t54@verticemotors.es",
        password="Adm1n!StrongPass#2026",
        full_name="Elena Admin T54",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    for idx in range(15):
        seller = User.objects.create_user(
            email=f"seller.{idx}.t54@verticemotors.es",
            password="Seller!StrongPass#2026",
            full_name=f"Propietario {idx}",
            role_slug="user",
            email_verified=True,
        )
        listing = VehicleListing.objects.create(
            owner=seller,
            category=cat_cars,
            brand=brand_p,
            model_name=f"911 Carrera {idx}",
            title=f"Porsche 911 Carrera {idx}",
            slug=f"porsche-911-t54-{idx}",
            year=2024,
            mileage_km=5000 + idx * 500,
            power_cv=385,
            fuel_type="gasolina",
            transmission="automatico",
            price_eur=125000 + idx * 1000,
            province="Madrid",
            city="Madrid",
            description="Unidad nacional impecable con libro oficial sellado y revisión recién pasada.",
            status="pending_moderation" if idx % 2 == 0 else "published",
        )
        ListingPriceHistory.objects.create(
            listing=listing,
            previous_price_eur=130000 + idx * 1000,
            new_price_eur=125000 + idx * 1000,
        )
        SellerContactRequest.objects.create(
            listing=listing,
            sender_name="Comprador Interesado",
            sender_email="comprador@ejemplo.es",
            topic="Estado",
            message="Querría concertar visita.",
            status="answered",
        )

    admin_client = login_api_client(admin_user, "Adm1n!StrongPass#2026", complete_mfa=True)
    # Calentar configuración publicada en caché antes de medir SQL puro del endpoint
    admin_client.get("/api/v1/config/public/")

    with CaptureQueriesContext(connection) as ctx_mod:
        r_mod = admin_client.get("/api/v1/admin/moderation/listings/")
    assert r_mod.status_code == 200
    assert len(r_mod.json()["results"]) == 15
    assert len(ctx_mod) <= 12, f"Expected O(1) <= 12 SQL queries, got {len(ctx_mod)}"

    with CaptureQueriesContext(connection) as ctx_scope_all:
        r_all = admin_client.get("/api/v1/seller/listings/?scope=all")
    assert r_all.status_code == 200
    assert len(r_all.json()["results"]) == 15
    assert len(ctx_scope_all) <= 14, f"Expected O(1) <= 14 SQL queries, got {len(ctx_scope_all)}"


@pytest.mark.django_db
def test_tier54_saved_alerts_o1_sql_and_cms_warm_zero_sql_with_signal_invalidation(users):
    cache.clear()
    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    buyer = User.objects.create_user(
        email="buyer.t54@verticemotors.es",
        password="Buyer!StrongPass#2026",
        full_name="Lucía Compradora",
        role_slug="user",
        email_verified=True,
    )
    VehicleListing.objects.create(
        owner=buyer,
        category=cat_cars,
        brand=brand_p,
        model_name="Cayman GTS",
        title="Porsche Cayman GTS 4.0",
        slug="porsche-cayman-gts-t54",
        year=2024,
        mileage_km=6000,
        power_cv=400,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=94500,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con paquete Sport Chrono.",
        status="published",
    )

    for idx in range(12):
        SavedSearchAlert.objects.create(
            user=buyer,
            name=f"Alerta Porsche {idx}",
            category_slug="coches",
            brand_slug="porsche",
            fuel_type="gasolina",
            max_price=98000 + idx * 500,
        )

    buyer_client = login_api_client(buyer, "Buyer!StrongPass#2026")
    buyer_client.get("/api/v1/config/public/")

    with CaptureQueriesContext(connection) as ctx_alerts:
        r_alerts = buyer_client.get("/api/v1/alerts/saved-searches/")
    assert r_alerts.status_code == 200
    data_alerts = r_alerts.json()["results"]
    assert len(data_alerts) == 12
    assert data_alerts[0]["live_matches_count"] >= 1
    assert data_alerts[0]["best_match"]["slug"] == "porsche-cayman-gts-t54"
    assert len(ctx_alerts) <= 8, f"Expected O(1) <= 8 SQL queries for 12 alerts, got {len(ctx_alerts)}"

    # Caché caliente de CMS (FAQs y páginas públicas cifradas) -> 0 consultas SQL
    FaqItem.objects.get_or_create(
        question="¿Cómo reservo visita?",
        defaults={"answer": "Desde el botón Solicitar cita en cada ficha.", "category": "compra", "is_visible": True},
    )
    page_obj, _ = PublicPage.objects.update_or_create(
        slug="sobre-nosotros",
        defaults={
            "title": "Sobre VÉRTICE Motors",
            "summary": "Especialistas en selección.",
            "body_markdown": "## Selección curada\nTransparencia total.",
            "is_published": True,
            "is_indexable": True,
        },
    )
    cache.clear()
    anon = APIClient()

    assert anon.get("/api/v1/cms/faqs/").status_code == 200
    assert anon.get("/api/v1/cms/pages/sobre-nosotros/").status_code == 200

    with CaptureQueriesContext(connection) as ctx_faqs:
        r_faqs_warm = anon.get("/api/v1/cms/faqs/")
    assert r_faqs_warm.status_code == 200
    assert len(ctx_faqs) == 0

    with CaptureQueriesContext(connection) as ctx_page:
        r_page_warm = anon.get("/api/v1/cms/pages/sobre-nosotros/")
    assert r_page_warm.status_code == 200
    assert len(ctx_page) == 0

    # Invalidación inmediata por señal al actualizar la página
    page_obj.title = "Sobre VÉRTICE Motors — Edición Actualizada"
    page_obj.save()
    assert anon.get("/api/v1/cms/pages/sobre-nosotros/").json()["title"] == "Sobre VÉRTICE Motors — Edición Actualizada"

    # Verificar concurrencia segura gthread en Dockerfile para no fragmentar LocMemCache
    dockerfile_txt = (Path(__file__).resolve().parents[2] / "backend" / "Dockerfile").read_text(encoding="utf-8")
    assert "--workers 1" in dockerfile_txt and "--threads" in dockerfile_txt
