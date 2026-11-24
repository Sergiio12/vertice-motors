"""Tier 44 TDD — Dossier comparativo exportable, demanda de alertas del vendedor y mix energético admin."""
from __future__ import annotations

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from apps.notifications.models import SavedSearchAlert
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_compare_dossier_seller_demand_alerts_and_admin_market_mix():
    RoleDefinition.objects.get_or_create(
        slug="admin",
        defaults={
            "name": "Administrador",
            "permissions": [
                "config.view_admin",
                "config.edit_settings",
                "moderation.review_listings",
                "catalog.manage_schema",
                "users.manage_accounts",
                "audit.view_logs",
            ],
        },
    )
    RoleDefinition.objects.get_or_create(slug="user", defaults={"name": "Usuario", "permissions": []})

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_porsche, _ = Brand.objects.get_or_create(
        slug="porsche", defaults={"name": "Porsche", "country_origin": "DE", "is_active": True}
    )
    brand_porsche.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller-t44@verticemotors.es",
        password="SafePassword!2026#1",
        full_name="Vendedor T44",
        role_slug="user",
    )
    buyer = User.objects.create_user(
        email="buyer-t44@verticemotors.es",
        password="SafePassword!2026#2",
        full_name="Comprador T44",
        role_slug="user",
    )
    admin_user = User.objects.create_user(
        email="admin-t44@verticemotors.es",
        password="SafePassword!2026#3",
        full_name="Admin T44",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    taycan = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="Taycan",
        title="Porsche Taycan 4S Performance",
        year=2024,
        mileage_km=9500,
        power_cv=476,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=89500,
        province="Madrid",
        city="Madrid",
        color="Gris Hielo",
        description="Unidad nacional con batería Performance Plus y libro oficial completo.",
        status="published",
        published_at=timezone.now(),
    )
    carrera = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="911 Carrera",
        title="Porsche 911 Carrera S",
        year=2023,
        mileage_km=14000,
        power_cv=450,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=134000,
        province="Madrid",
        city="Madrid",
        color="Negro",
        description="Escape deportivo y mantenimiento oficial.",
        status="published",
        published_at=timezone.now(),
    )

    # Alerta compatible de otro comprador (cuenta como demanda real)
    SavedSearchAlert.objects.create(
        user=buyer,
        name="Eléctricos Porsche hasta 95k",
        category_slug="coches",
        brand_slug="porsche",
        fuel_type="electrico",
        max_price=95000,
        is_active=True,
    )
    # Alerta propia del vendedor (NO debe inflar su propia demanda)
    SavedSearchAlert.objects.create(
        user=seller,
        name="Alerta propia",
        category_slug="coches",
        brand_slug="porsche",
        is_active=True,
    )
    SellerContactRequest.objects.create(
        listing=taycan,
        sender_name="Interesado Real",
        sender_email="interesado@example.com",
        topic="Información general",
        message="¿Sigue disponible para ver en Madrid?",
    )

    anon_client = APIClient()
    cmp_res = anon_client.post(
        "/api/v1/catalog/compare/",
        {
            "public_ids": [str(taycan.public_id), str(carrera.public_id)],
            "region": "Madrid",
            "annual_km": 15000,
            "horizon_years": 5,
            "priority_profile": "balanced",
        },
        format="json",
    )
    assert cmp_res.status_code == 200
    hl = cmp_res.json()["highlights"]
    assert hl["horizon_saving_vs_max_eur"] > 0
    assert "Porsche Taycan 4S Performance" in hl["plain_text_comparison_es"]
    assert "Porsche 911 Carrera S" in hl["plain_text_comparison_es"]
    assert hl["comparison_filename"] == "comparativa-vertice-motors.txt"

    # Diagnóstico enriquecido del vendedor
    seller_client = APIClient()
    seller_client.force_authenticate(user=seller)
    q_res = seller_client.get(f"/api/v1/seller/listings/{taycan.public_id}/quality-score/")
    assert q_res.status_code == 200
    q_body = q_res.json()
    assert q_body["matching_saved_alerts_count"] == 1
    assert q_body["inquiries_count"] == 1
    assert q_body["ideal_market_price_eur"] > 0
    assert len(q_body["estimated_sale_window_label_es"]) > 5

    # Usuario regular no puede acceder al mix analítico de administración
    denied = seller_client.get("/api/v1/admin/analytics/overview/")
    assert denied.status_code == 403

    # Administrador con sesión MFA real obtiene mix energético y unidad más solicitada
    admin_client = login_api_client(admin_user, "SafePassword!2026#3", complete_mfa=True)
    adm_res = admin_client.get("/api/v1/admin/analytics/overview/")
    assert adm_res.status_code == 200
    adm_body = adm_res.json()
    assert "marketMix" in adm_body
    assert adm_body["marketMix"]["ecoAndZeroPublished"] == 1
    assert adm_body["marketMix"]["ecoAndZeroSharePct"] == 50
    assert adm_body["marketMix"]["topInquiredListing"]["slug"] == taycan.slug
