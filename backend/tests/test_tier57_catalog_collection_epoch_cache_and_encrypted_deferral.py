"""
Tier 57 TDD Suite:
1. Caché anónima por época (`0` consultas SQL en caliente) en `GET /api/v1/catalog/listings/`
   (incluyendo `include_facets=1`, ordenación y filtros), con aislamiento por huella canónica de query
   e invalidación instantánea `O(1)` al mutar precio, fotos o estado.
2. Diferido estricto de columnas cifradas (`EncryptedTextField`: `description`, `moderation_notes`,
   `mfa_secret`, `metadata`) y consolidación SQL en bandejas de consultas/citas, directorio administrativo
   (`AdminUserListView`) y postura de seguridad (`AdminSecurityPostureView`).
"""
from __future__ import annotations

import pyotp
import pytest
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.catalog.models import (
    Brand,
    ListingImage,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from tests.conftest import login_api_client

User = get_user_model()


@pytest.mark.django_db
def test_tier57_public_catalog_collection_and_facets_zero_sql_warm_cache_and_invalidation():
    VehicleListing.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller.t57@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Carlos Propietario T57",
        role_slug="user",
        email_verified=True,
    )

    v1 = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="911 Carrera GTS",
        title="Porsche 911 Carrera GTS T57",
        slug="porsche-911-gts-t57",
        year=2024,
        mileage_km=5200,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=150000,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con libro oficial.",
        status="published",
    )
    ListingImage.objects.create(
        listing=v1,
        image_url="/media/vehicles/porsche-911-gt.jpg",
        alt_text="Porsche 911 GTS",
        width=1200,
        height=800,
        display_order=0,
    )

    v2 = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="Taycan 4S",
        title="Porsche Taycan 4S T57",
        slug="porsche-taycan-4s-t57",
        year=2024,
        mileage_km=8900,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=110000,
        province="Barcelona",
        city="Barcelona",
        description="Configuración Performance Plus.",
        status="published",
    )
    ListingImage.objects.create(
        listing=v2,
        image_url="/media/vehicles/porsche-911-gt.jpg",
        alt_text="Porsche Taycan 4S",
        width=1200,
        height=800,
        display_order=0,
    )

    anon = APIClient()
    anon.get("/api/v1/config/public/")

    url_facets = "/api/v1/catalog/listings/?category=coches&include_facets=1"
    r_cold = anon.get(url_facets)
    assert r_cold.status_code == 200
    cold_json = r_cold.json()
    assert cold_json["count"] == 2
    assert cold_json["facets"]["price_range"]["max_eur"] == 150000

    with CaptureQueriesContext(connection) as ctx_warm:
        r_warm = anon.get(url_facets)
    assert r_warm.status_code == 200
    assert len(ctx_warm) == 0, (
        f"Expected 0 SQL queries on warm anonymous catalog + facets load, got {len(ctx_warm)}"
    )
    assert r_warm.json()["facets"]["price_range"]["max_eur"] == 150000

    # Distinta ordenación no colisiona con la clave anterior
    r_sorted = anon.get("/api/v1/catalog/listings/?category=coches&sort=price_asc")
    assert r_sorted.status_code == 200
    assert [row["slug"] for row in r_sorted.json()["results"]] == [
        "porsche-taycan-4s-t57",
        "porsche-911-gts-t57",
    ]

    # Mutación de precio invalida en O(1) tanto el listado como la horquilla de facetas
    v1.price_eur = 142000
    v1.save(update_fields=["price_eur", "updated_at"])

    r_after = anon.get(url_facets)
    assert r_after.status_code == 200
    assert r_after.json()["facets"]["price_range"]["max_eur"] == 142000


@pytest.mark.django_db
def test_tier57_inquiries_appointments_and_admin_directory_posture_sql_and_defer_bounds():
    cache.clear()
    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t57@verticemotors.es",
        password="Adm1n!Strong#2026",
        full_name="Elena Admin T57",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    seller = User.objects.create_user(
        email="seller2.t57@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Vendedor T57",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="buyer.t57@verticemotors.es",
        password="Buy3r!Strong#2026",
        full_name="Comprador T57",
        role_slug="user",
        email_verified=True,
    )

    for idx in range(20):
        User.objects.create_user(
            email=f"extra.{idx}.t57@verticemotors.es",
            password="Extr4!Strong#2026",
            full_name=f"Usuario Extra {idx}",
            role_slug="user",
            email_verified=True,
            mfa_secret=pyotp.random_base32(),
        )

    listing = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="Macan GTS",
        title="Porsche Macan GTS T57",
        slug="porsche-macan-gts-t57",
        year=2023,
        mileage_km=16000,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=86000,
        province="Madrid",
        city="Madrid",
        description="Descripción extensa cifrada que no debe hidratarse en bandejas.",
        moderation_notes="Nota interna cifrada que tampoco debe hidratarse.",
        status="published",
    )

    SellerContactRequest.objects.create(
        listing=listing,
        sender_user=buyer,
        sender_name="Comprador T57",
        sender_email="buyer.t57@verticemotors.es",
        topic="Disponibilidad",
        message="¿Sigue disponible para verlo esta semana?",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=listing,
        requester_user=buyer,
        requester_name="Comprador T57",
        requester_email="buyer.t57@verticemotors.es",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timezone.timedelta(days=2),
        status="pending",
    )

    seller_client = login_api_client(seller, "Sell3r!Strong#2026")
    buyer_client = login_api_client(buyer, "Buy3r!Strong#2026")

    for client, endpoint in (
        (seller_client, "/api/v1/seller/inquiries/"),
        (seller_client, "/api/v1/seller/appointments/"),
        (buyer_client, "/api/v1/inquiries/mine/"),
        (buyer_client, "/api/v1/appointments/mine/"),
    ):
        with CaptureQueriesContext(connection) as ctx_box:
            resp = client.get(endpoint)
        assert resp.status_code == 200
        listing_sqls = [
            q["sql"]
            for q in ctx_box.captured_queries
            if "catalog_vehiclelisting" in q["sql"]
        ]
        assert listing_sqls, f"Expected listing join on {endpoint}"
        for sql in listing_sqls:
            assert '"description"' not in sql, f"Unnecessary description hydration on {endpoint}: {sql}"
            assert '"moderation_notes"' not in sql, f"Unnecessary moderation_notes hydration on {endpoint}: {sql}"

    admin_client = login_api_client(admin_user, "Adm1n!Strong#2026", complete_mfa=True)
    admin_client.get("/api/v1/config/public/")

    with CaptureQueriesContext(connection) as ctx_users:
        r_users = admin_client.get("/api/v1/admin/users/")
    assert r_users.status_code == 200
    assert r_users.json()["summary"]["total_accounts"] >= 23
    assert len(ctx_users) <= 8, f"Expected <= 8 SQL queries on /admin/users/, got {len(ctx_users)}"
    user_list_sqls = [
        q["sql"]
        for q in ctx_users.captured_queries
        if 'FROM "accounts_user"' in q["sql"] and "ORDER BY" in q["sql"]
    ]
    assert user_list_sqls
    assert '"mfa_secret"' not in user_list_sqls[0]

    with CaptureQueriesContext(connection) as ctx_posture:
        r_posture = admin_client.get("/api/v1/admin/security/posture/")
    assert r_posture.status_code == 200
    assert len(ctx_posture) <= 10, (
        f"Expected <= 10 SQL queries on /admin/security/posture/, got {len(ctx_posture)}"
    )
