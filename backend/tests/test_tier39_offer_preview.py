"""Tier 39 TDD: Estudio 100 % Backend de Propuesta Económica Formal (aceptabilidad, total llave en mano y mensaje cortés) + aislamiento de borradores."""
from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.accounts.permissions_catalog import DEFAULT_ROLE_DEFINITIONS
from apps.catalog.models import Brand, VehicleCategory, VehicleListing


@pytest.fixture
def tier39_setup(db):
    for rdef in DEFAULT_ROLE_DEFINITIONS:
        RoleDefinition.objects.update_or_create(
            slug=rdef["slug"],
            defaults={
                "name": rdef["name"],
                "permissions": rdef["permissions"],
                "requires_mfa": rdef["requires_mfa"],
            },
        )
    cat = VehicleCategory.objects.create(slug="coches", name="Coches", is_active=True)
    brand = Brand.objects.create(slug="bmw", name="BMW", country_origin="Alemania", is_active=True)
    brand.categories.add(cat)

    seller = User.objects.create_user(
        email="seller.t39@vertice.local",
        password="SafeSellerPassword!2026",
        full_name="Marta Vendedora",
        role_slug="user",
    )
    stranger = User.objects.create_user(
        email="stranger.t39@vertice.local",
        password="SafeStrangerPassword!2026",
        full_name="Jorge Comprador",
        role_slug="user",
    )

    pub_car = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="M340i xDrive",
        title="BMW M340i xDrive Touring",
        slug="bmw-m340i-xdrive-t39",
        year=2023,
        mileage_km=19500,
        power_cv=374,
        fuel_type="hibrido",
        transmission="automatico",
        price_eur=50000,
        province="Madrid",
        city="Madrid",
        color="Verde San Remo",
        description="Revisiones oficiales al día.",
        status="published",
        published_at=timezone.now(),
    )
    draft_car = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="M2 Coupé",
        title="BMW M2 Borrador Privado",
        slug="bmw-m2-borrador-t39",
        year=2024,
        mileage_km=4000,
        power_cv=460,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=74000,
        province="Madrid",
        city="Madrid",
        status="draft",
    )
    return {
        "seller": seller,
        "stranger": stranger,
        "pub_car": pub_car,
        "draft_car": draft_car,
    }


def test_offer_preview_computes_server_turnkey_acceptability_and_courteous_message(tier39_setup):
    client = APIClient()
    pub_car = tier39_setup["pub_car"]

    res = client.post(
        f"/api/v1/catalog/listings/{pub_car.slug}/offer-preview/",
        {
            "offered_price_eur": 48000,
            "payment_method": "cash",
            "region": "Madrid",
            "timeline_days": 5,
        },
        format="json",
    )
    assert res.status_code == 200
    body = res.json()
    assert body["listed_price_eur"] == 50000
    assert body["offered_price_eur"] == 48000
    assert body["delta_eur"] == -2000
    assert body["discount_pct"] == 4.0
    assert body["acceptability_tier"] in ("firm_price", "strong_offer")
    assert body["turnkey_total_eur"] > 48000
    assert body["transfer_taxes_and_fees_eur"] > 0
    assert body["estimated_monthly_60m_eur"] > 0
    assert "48.000 €" in body["courteous_message_es"]
    assert "BMW M340i xDrive Touring" in body["courteous_message_es"]
    assert body["suggested_topic_es"]


def test_offer_preview_flags_lowball_proposals_and_isolates_draft_listings(tier39_setup):
    client = APIClient()
    pub_car = tier39_setup["pub_car"]
    draft_car = tier39_setup["draft_car"]

    low_res = client.post(
        f"/api/v1/catalog/listings/{pub_car.slug}/offer-preview/",
        {
            "offered_price_eur": 34000,
            "payment_method": "financing",
            "region": "Cataluña",
            "timeline_days": 15,
        },
        format="json",
    )
    assert low_res.status_code == 200
    low_body = low_res.json()
    assert low_body["acceptability_tier"] == "low_probability"
    assert low_body["discount_pct"] == 32.0

    # Un usuario ajeno o visitante nunca puede consultar borradores
    draft_res = client.post(
        f"/api/v1/catalog/listings/{draft_car.slug}/offer-preview/",
        {"offered_price_eur": 71000, "payment_method": "cash", "region": "Madrid"},
        format="json",
    )
    assert draft_res.status_code == 404

    client.force_authenticate(user=tier39_setup["stranger"])
    stranger_res = client.post(
        f"/api/v1/catalog/listings/{draft_car.slug}/offer-preview/",
        {"offered_price_eur": 71000, "payment_method": "cash", "region": "Madrid"},
        format="json",
    )
    assert stranger_res.status_code == 404
