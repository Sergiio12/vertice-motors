"""TDD Tier 56 — Caché anónima 0-SQL por época en ficha/similares, consolidación SQL de colas admin y defer criptográfico."""
from __future__ import annotations

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    ListingImage,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
)
from rest_framework.test import APIClient
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier56_public_detail_and_similar_zero_sql_warm_cache_and_epoch_invalidation():
    VehicleListing.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller.t56@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Carlos Propietario T56",
        role_slug="user",
        email_verified=True,
    )

    main_listing = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="911 Carrera GTS",
        title="Porsche 911 Carrera GTS T56",
        slug="porsche-911-gts-t56",
        year=2024,
        mileage_km=7200,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=148000,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con historial completo y libro sellado.",
        status="published",
    )
    ListingImage.objects.create(
        listing=main_listing,
        image_url="/media/vehicles/porsche-911-gt.jpg",
        alt_text="Porsche 911 GTS",
        width=1200,
        height=800,
        display_order=0,
    )

    sim_listing = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="911 Carrera S",
        title="Porsche 911 Carrera S T56",
        slug="porsche-911-s-t56",
        year=2023,
        mileage_km=12500,
        power_cv=450,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=136000,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional en estado de colección.",
        status="published",
    )
    ListingImage.objects.create(
        listing=sim_listing,
        image_url="/media/vehicles/porsche-911-gt.jpg",
        alt_text="Porsche 911 S",
        width=1200,
        height=800,
        display_order=0,
    )

    anon = APIClient()
    # Precalentar configuración pública para medir estrictamente los endpoints de ficha y similares
    anon.get("/api/v1/config/public/")

    r_cold_detail = anon.get("/api/v1/catalog/listings/porsche-911-gts-t56/")
    assert r_cold_detail.status_code == 200
    assert r_cold_detail.json()["price_eur"] == 148000

    with CaptureQueriesContext(connection) as ctx_warm_detail:
        r_warm_detail = anon.get("/api/v1/catalog/listings/porsche-911-gts-t56/")
    assert r_warm_detail.status_code == 200
    assert len(ctx_warm_detail) == 0, (
        f"Expected 0 SQL queries on warm anonymous listing detail, got {len(ctx_warm_detail)}"
    )

    r_cold_sim = anon.get("/api/v1/catalog/listings/porsche-911-gts-t56/similar/")
    assert r_cold_sim.status_code == 200
    assert len(r_cold_sim.json()["results"]) == 1

    with CaptureQueriesContext(connection) as ctx_warm_sim:
        r_warm_sim = anon.get("/api/v1/catalog/listings/porsche-911-gts-t56/similar/")
    assert r_warm_sim.status_code == 200
    assert len(ctx_warm_sim) == 0, (
        f"Expected 0 SQL queries on warm anonymous similar listings, got {len(ctx_warm_sim)}"
    )

    # Cambiar el precio invalida automáticamente por señal la época del catálogo sin servir datos obsoletos
    main_listing.price_eur = 144500
    main_listing.save(update_fields=["price_eur", "updated_at"])

    r_after_update = anon.get("/api/v1/catalog/listings/porsche-911-gts-t56/")
    assert r_after_update.status_code == 200
    assert r_after_update.json()["price_eur"] == 144500


@pytest.mark.django_db
def test_tier56_admin_reports_and_valuations_queues_sql_aggregation_beyond_200_cap():
    ListingAbuseReport.objects.all().delete()
    ValuationReviewRequest.objects.all().delete()
    cache.clear()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    porsche, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    porsche.categories.add(cat_cars)

    admin_user = User.objects.create_user(
        email="admin.t56@verticemotors.es",
        password="Adm1n!Strong#2026",
        full_name="Elena Admin T56",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    seller = User.objects.create_user(
        email="owner.t56@verticemotors.es",
        password="Sell3r!Strong#2026",
        full_name="Propietario T56",
        role_slug="user",
        email_verified=True,
    )
    listing = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=porsche,
        model_name="Cayenne E-Hybrid",
        title="Porsche Cayenne E-Hybrid T56",
        slug="porsche-cayenne-t56",
        year=2024,
        mileage_km=11000,
        power_cv=470,
        fuel_type="hibrido",
        transmission="automatico",
        price_eur=109000,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con libro oficial.",
        status="published",
    )

    ListingAbuseReport.objects.bulk_create(
        [
            ListingAbuseReport(
                listing=listing,
                reason="suplantacion" if i < 5 else "datos_incorrectos",
                details=f"Detalle {i}",
                status="open" if i < 15 else "dismissed",
            )
            for i in range(210)
        ]
    )
    ValuationReviewRequest.objects.bulk_create(
        [
            ValuationReviewRequest(
                category_slug="coches",
                brand_slug="porsche",
                brand_name="Porsche",
                model_name="Macan",
                year=2023,
                mileage_km=20000,
                power_cv=265,
                fuel_type="gasolina",
                transmission="automatico",
                requester_name="Solicitante",
                requester_email=f"u{i}@ejemplo.es",
                estimated_min_eur=62000,
                estimated_ideal_eur=66000,
                estimated_max_eur=70000,
                status="pending" if i < 12 else "reviewed",
            )
            for i in range(210)
        ]
    )

    admin_client = login_api_client(admin_user, "Adm1n!Strong#2026", complete_mfa=True)
    admin_client.get("/api/v1/config/public/")

    with CaptureQueriesContext(connection) as ctx_rep:
        r_rep = admin_client.get("/api/v1/admin/moderation/reports/?status=open")
    assert r_rep.status_code == 200
    rep_json = r_rep.json()
    # Antes estaba truncado a 200 por hidratación Python; con SQL aggregate refleja los 210 reales
    assert rep_json["summary"]["total_count"] == 210
    assert rep_json["summary"]["open_count"] == 15
    assert rep_json["summary"]["high_priority_open_count"] == 5
    assert len(rep_json["results"]) == 15
    assert len(ctx_rep) <= 7, f"Expected <= 7 SQL queries on reports queue, got {len(ctx_rep)}"

    with CaptureQueriesContext(connection) as ctx_val:
        r_val = admin_client.get("/api/v1/admin/valuations/?status=pending")
    assert r_val.status_code == 200
    val_json = r_val.json()
    assert val_json["summary"]["total_count"] == 210
    assert val_json["summary"]["pending_count"] == 12
    assert val_json["summary"]["reviewed_count"] == 198
    assert len(val_json["results"]) == 12
    assert len(ctx_val) <= 6, f"Expected <= 6 SQL queries on valuations queue, got {len(ctx_val)}"
