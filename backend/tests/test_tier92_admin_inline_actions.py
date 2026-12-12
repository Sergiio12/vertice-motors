"""Tier 92: administración sin consultas propias, publicación directa y gestión inline."""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


def _published_listing(owner, *, slug: str, model_name: str = "911 Carrera") -> VehicleListing:
    return VehicleListing.objects.create(
        slug=slug,
        owner=owner,
        category=VehicleCategory.objects.get(slug="coches"),
        brand=Brand.objects.get(slug="porsche"),
        model_name=model_name,
        title="Porsche " + model_name,
        year=2022,
        price_eur=120000,
        mileage_km=18000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Vehículo en perfecto estado para probar las acciones de administración.",
        status="published",
        published_at=timezone.now(),
    )


@pytest.mark.django_db
def test_admin_cannot_send_inquiries_about_vehicles(users):
    listing = _published_listing(users["seller_a"], slug="porsche-911-admin-inquiry-block")
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")

    denied = admin_client.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        {
            "sender_name": "Sofía Admin",
            "sender_email": users["admin"].email,
            "sender_phone": "600000000",
            "topic": "Solicitud de información",
            "message": "Quiero información sobre este vehículo.",
        },
        format="json",
    )

    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "admin_inquiry_not_allowed"
    assert not SellerContactRequest.objects.filter(listing=listing).exists()


@pytest.mark.django_db
def test_admin_publishes_directly_and_manages_listing_inline(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")

    created = admin_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "Taycan Turbo S",
            "title": "Porsche Taycan Turbo S de administración",
            "year": 2025,
            "price_eur": 185000,
            "mileage_km": 1200,
            "power_cv": 761,
            "fuel_type": "electrico",
            "transmission": "automatico",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Vehículo publicado directamente por administración sin revisión previa.",
            "dynamic_attributes": {"carroceria": "Coupé", "etiqueta_dgt": "0 Emisiones"},
        },
        format="json",
    )
    assert created.status_code == 201, created.json()
    payload = created.json()
    assert payload["status"] == "published"

    listing = VehicleListing.objects.get(public_id=payload["public_id"])
    assert listing.status == "published"
    assert listing.published_at is not None

    paused = admin_client.post(
        f"/api/v1/seller/listings/{listing.public_id}/transition/",
        {"action": "pause"},
        format="json",
    )
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    featured = admin_client.patch(
        f"/api/v1/admin/moderation/listings/{listing.public_id}/feature/",
        {"is_featured": True},
        format="json",
    )
    assert featured.status_code == 200
    assert featured.json()["is_featured"] is True

    republished = admin_client.post(
        f"/api/v1/seller/listings/{listing.public_id}/transition/",
        {"action": "approve"},
        format="json",
    )
    assert republished.status_code == 200
    assert republished.json()["status"] == "published"

    deleted = admin_client.delete(f"/api/v1/seller/listings/{listing.public_id}/")
    assert deleted.status_code == 204
    assert not VehicleListing.objects.filter(public_id=listing.public_id).exists()
