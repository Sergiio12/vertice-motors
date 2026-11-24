"""Tier 45 TDD — Optimizador inverso de cuota objetivo + amortización anticipada y triaje de precio en moderación."""
from __future__ import annotations

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_target_installment_optimizer_draft_isolation_and_moderation_price_triage():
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
    brand_bmw, _ = Brand.objects.get_or_create(
        slug="bmw", defaults={"name": "BMW", "country_origin": "Alemania", "is_active": True}
    )
    brand_bmw.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="seller-t45@verticemotors.es",
        password="SafePassword!2026#1",
        full_name="Vendedor T45",
        role_slug="user",
    )
    admin_user = User.objects.create_user(
        email="admin-t45@verticemotors.es",
        password="SafePassword!2026#2",
        full_name="Admin T45",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    published_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_bmw,
        model_name="M3 Touring",
        title="BMW M3 Competition Touring",
        year=2024,
        mileage_km=8200,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=96000,
        province="Madrid",
        city="Madrid",
        color="Verde",
        description="Unidad nacional con mantenimiento oficial incluido.",
        status="published",
        published_at=timezone.now(),
    )
    suspicious_pending = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_bmw,
        model_name="M4",
        title="BMW M4 Competition Sospechoso",
        year=2024,
        mileage_km=5000,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=14000,  # Muy por debajo de mercado -> alerta antifraude/error tipográfico
        province="Madrid",
        city="Madrid",
        color="Negro",
        description="Texto corto.",
        status="pending_moderation",
    )
    draft_car = VehicleListing.objects.create(
        owner=admin_user,
        category=cat_cars,
        brand=brand_bmw,
        model_name="i4",
        title="BMW i4 M50 Borrador",
        year=2024,
        mileage_km=4000,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=68000,
        province="Madrid",
        city="Madrid",
        status="draft",
    )

    anon = APIClient()
    # 1. Optimizador de cuota objetivo + amortización anticipada 100 % Backend
    opt_res = anon.post(
        f"/api/v1/catalog/listings/{published_car.slug}/target-installment/",
        {
            "target_monthly_eur": 1150,
            "months": 60,
            "extra_prepayment_eur": 8000,
        },
        format="json",
    )
    assert opt_res.status_code == 200
    opt_body = opt_res.json()
    assert opt_body["required_down_payment_eur"] > 0
    assert 0 <= opt_body["recommended_slider_pct"] <= 70
    assert opt_body["resulting_monthly_eur"] > 0
    assert opt_body["interest_saved_with_prepayment_eur"] > 0
    assert opt_body["months_reduced_with_prepayment"] >= 1
    assert "€" in opt_body["summary_es"]

    # 2. Aislamiento estricto de draft (404 para anónimo y otro usuario)
    assert (
        anon.post(
            f"/api/v1/catalog/listings/{draft_car.slug}/target-installment/",
            {"target_monthly_eur": 800, "months": 60},
            format="json",
        ).status_code
        == 404
    )

    # 3. Cola de moderación administrativa incluye triaje antifraude de precio y plantillas rápidas
    admin_client = login_api_client(admin_user, "SafePassword!2026#2", complete_mfa=True)
    mod_res = admin_client.get("/api/v1/admin/moderation/listings/?status=pending_moderation")
    assert mod_res.status_code == 200
    mod_items = mod_res.json()["results"]
    target_row = next(r for r in mod_items if r["public_id"] == str(suspicious_pending.public_id))
    assert "price_triage" in target_row
    assert target_row["price_triage"]["is_anomalous"] is True
    assert len(target_row["price_triage"]["anomaly_warning_es"]) > 10
    assert len(target_row["quick_review_templates_es"]) >= 2
