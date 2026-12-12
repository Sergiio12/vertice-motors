"""Tier 82: modo simple y bandeja administrativa de consultas con datos completos."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from apps.platform_config.services import get_published_section
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_simple_mode_is_enabled_by_default_and_admin_inbox_exposes_contact_details(users):
    assert get_published_section("modules_features").get("simple_mode") is True
    assert get_published_section("modules_features").get("require_login") is True

    category = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    listing = VehicleListing.objects.create(
        owner=users["admin"],
        category=category,
        brand=brand,
        model_name="911 Carrera",
        title="Porsche 911 Carrera",
        year=2022,
        price_eur=120000,
        mileage_km=18000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Vehículo en perfecto estado para probar la bandeja de consultas.",
        status="published",
    )

    # Sin sesión no se puede contactar: la acción exige cuenta.
    anonymous = APIClient()
    denied = anonymous.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        {
            "sender_name": "Anónimo",
            "sender_email": "anonimo@example.com",
            "topic": "Solicitud de información",
            "message": "Quiero información sin iniciar sesión.",
        },
        format="json",
    )
    assert denied.status_code == 401
    assert denied.json()["error"]["code"] == "login_required"
    assert SellerContactRequest.objects.filter(listing=listing).count() == 0

    buyer = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    allowed = buyer.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        {
            "sender_name": "Ana Pérez",
            "sender_email": "ana@example.com",
            "sender_phone": "600123123",
            "topic": "Solicitud de información",
            "message": "¿Sigue disponible?",
        },
        format="json",
    )
    assert allowed.status_code == 201
    inquiry = SellerContactRequest.objects.get(listing=listing)

    client = login_api_client(users["admin"], "SafePassword!2026#Adm")
    response = client.get("/api/v1/admin/operations/communications/?limit=200&include_summary=1")
    assert response.status_code == 200
    payload = response.json()
    assert payload["summary"]["new_count"] == 1
    assert payload["summary"]["pending_count"] == 1

    row = next(item for item in payload["inquiries"] if item["id"] == inquiry.pk)
    assert row["sender_name"] == "Ana Pérez"
    assert row["sender_email"] == users["buyer"].email
    assert row["sender_phone"] == "600123123"
    assert row["message"] == "¿Sigue disponible?"
    assert row["admin_status_label"] == "Nueva"
    assert row["listing_public_id"] == str(listing.public_id)
    assert row["listing_slug"] == listing.slug

    updated = client.patch(
        f"/api/v1/admin/operations/inquiries/{inquiry.pk}/",
        {"status": "answered"},
        format="json",
    )
    assert updated.status_code == 200
    assert updated.json()["status"] == "answered"
