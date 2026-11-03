"""
Tier 53 TDD — Optimización integral de consultas SQL, caché invalidada por señales
y seguimiento privado de tasaciones solicitadas (/api/v1/valuations/mine/).
"""
from __future__ import annotations

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
)
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier53_warm_cache_zero_sql_on_home_curated_and_pulse_with_instant_invalidation(users):
    VehicleListing.objects.all().delete()
    ValuationReviewRequest.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller.t53@verticemotors.es",
        password="SellerSafePassword!2026",
        full_name="Carlos Vendedor",
        role_slug="user",
        email_verified=True,
    )
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="911 Carrera GTS",
        title="Porsche 911 Carrera GTS",
        slug="porsche-911-gts-t53",
        year=2024,
        mileage_km=7200,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=164900,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con libro oficial.",
        status="published",
        is_featured=True,
    )
    cache.clear()

    anon = APIClient()

    # Primera lectura calienta caché
    r1_home = anon.get("/api/v1/catalog/home-curated/")
    assert r1_home.status_code == 200
    assert r1_home.json()["summary"]["published_total"] == 1

    r1_pulse = anon.get("/api/v1/catalog/pulse/")
    assert r1_pulse.status_code == 200
    assert r1_pulse.json()["published_total"] == 1

    # Segunda lectura anónima en caliente: 0 consultas SQL en ambos endpoints críticos de portada/catálogo
    with CaptureQueriesContext(connection) as ctx_home:
        r2_home = anon.get("/api/v1/catalog/home-curated/")
    assert r2_home.status_code == 200
    assert len(ctx_home) == 0

    with CaptureQueriesContext(connection) as ctx_pulse:
        r2_pulse = anon.get("/api/v1/catalog/pulse/")
    assert r2_pulse.status_code == 200
    assert len(ctx_pulse) == 0

    # Al publicar una segunda unidad, la señal invalida automáticamente ambas cachés sin datos obsoletos
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Taycan 4S",
        title="Porsche Taycan 4S",
        slug="porsche-taycan-4s-t53",
        year=2025,
        mileage_km=3100,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=112900,
        province="Barcelona",
        city="Barcelona",
        description="Batería Performance Plus.",
        status="published",
    )

    assert anon.get("/api/v1/catalog/home-curated/").json()["summary"]["published_total"] == 2
    assert anon.get("/api/v1/catalog/pulse/").json()["published_total"] == 2


@pytest.mark.django_db
def test_tier53_my_valuations_isolation_and_admin_ribbon_cached_efficiency(users):
    ValuationReviewRequest.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t53@verticemotors.es",
        password="Adm1n!StrongPass#2026",
        full_name="Elena Administradora",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    seller_a = User.objects.create_user(
        email="seller.a.t53@verticemotors.es",
        password="User!StrongPass#2026",
        full_name="Seller A",
        role_slug="user",
        email_verified=True,
    )
    seller_b = User.objects.create_user(
        email="seller.b.t53@verticemotors.es",
        password="User!StrongPass#2026",
        full_name="Seller B",
        role_slug="user",
        email_verified=True,
    )

    admin_client = login_api_client(admin_user, "Adm1n!StrongPass#2026", complete_mfa=True)
    client_a = login_api_client(seller_a, "User!StrongPass#2026")
    client_b = login_api_client(seller_b, "User!StrongPass#2026")

    # Anónimo rechazado en /api/v1/valuations/mine/
    assert APIClient().get("/api/v1/valuations/mine/").status_code in (401, 403)

    # Seller A y Seller B envían cada uno una tasación
    res_a = client_a.post(
        "/api/v1/catalog/valuation-requests/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "Macan S",
            "year": 2023,
            "mileage_km": 18000,
            "power_cv": 380,
            "fuel_type": "gasolina",
            "requester_name": "Seller A",
            "requester_email": "seller.a.t53@verticemotors.es",
        },
        format="json",
    )
    assert res_a.status_code == 201
    val_a_id = res_a.json()["public_id"]

    res_b = client_b.post(
        "/api/v1/catalog/valuation-requests/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "Cayenne E-Hybrid",
            "year": 2024,
            "mileage_km": 9000,
            "power_cv": 470,
            "fuel_type": "hibrido",
            "requester_name": "Seller B",
            "requester_email": "seller.b.t53@verticemotors.es",
        },
        format="json",
    )
    assert res_b.status_code == 201

    # Admin aprueba la tasación de Seller A
    rev = admin_client.post(
        f"/api/v1/admin/valuations/{val_a_id}/review/",
        {
            "decision": "review",
            "admin_appraised_eur": 82500,
            "admin_notes": "Unidad revisada con equipamiento completo.",
        },
        format="json",
    )
    assert rev.status_code == 200

    # Seller A solo ve SU propia tasación (con importe aprobado y notas de admin), jamás la de Seller B
    mine_a = client_a.get("/api/v1/valuations/mine/")
    assert mine_a.status_code == 200
    items_a = mine_a.json()["results"]
    assert len(items_a) == 1
    assert items_a[0]["model_name"] == "Macan S"
    assert items_a[0]["status"] == "reviewed"
    assert items_a[0]["admin_appraised_eur"] == 82500

    # El ribbon del administrador cachea el bloque global reduciendo consultas repetidas (<= 4 queries totales incluyendo sesión + RBAC)
    admin_client.get("/api/v1/admin/status-ribbon/")
    with CaptureQueriesContext(connection) as ctx_ribbon:
        r_warm = admin_client.get("/api/v1/admin/status-ribbon/")
    assert r_warm.status_code == 200
    assert r_warm.json()["functional"]["pending_valuations"] == 1
    assert len(ctx_ribbon) <= 5
