"""Tier 87: una consulta y una solicitud de publicación por vehículo y usuario."""

from __future__ import annotations

import pytest

from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


def _publication_payload(**overrides):
    data = {
        "category_slug": "coches",
        "brand_slug": "porsche",
        "model_name": "911 Solicitud Única",
        "title": "Porsche 911 Solicitud Única",
        "year": 2022,
        "price_eur": 125000,
        "mileage_km": 18000,
        "power_cv": 385,
        "fuel_type": "gasolina",
        "transmission": "automatico",
        "province": "Madrid",
        "city": "Madrid",
        "description": "Vehículo de prueba para validar la solicitud única de publicación.",
        "dynamic_attributes": {"carroceria": "Coupé", "etiqueta_dgt": "Cero"},
    }
    data.update(overrides)
    return data


@pytest.mark.django_db
def test_information_request_is_unique_per_user_and_vehicle(users):
    listing = VehicleListing.objects.create(
        owner=users["seller_a"],
        category=VehicleCategory.objects.get(slug="coches"),
        brand=Brand.objects.get(slug="porsche"),
        model_name="911 Consulta Única",
        title="Porsche 911 Consulta Única",
        status="published",
        year=2022,
        price_eur=125000,
        mileage_km=18000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Vehículo publicado para validar la consulta única por usuario.",
    )
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    payload = {
        "sender_name": users["buyer"].full_name,
        "sender_email": users["buyer"].email,
        "topic": "Solicitud de información",
        "message": "¿Sigue disponible el vehículo? Me gustaría verlo esta semana.",
    }
    url = f"/api/v1/catalog/listings/{listing.slug}/contact/"

    first = client.post(url, payload, format="json")
    assert first.status_code == 201, first.json()

    second = client.post(url, payload, format="json")
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "duplicate_inquiry"
    assert SellerContactRequest.objects.filter(listing=listing, sender_user=users["buyer"]).count() == 1

    detail = client.get(f"/api/v1/catalog/listings/{listing.slug}/")
    assert detail.status_code == 200
    assert detail.json()["viewer_has_inquired"] is True


@pytest.mark.django_db
def test_publication_request_is_unique_per_user_and_vehicle(users):
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    payload = _publication_payload()

    first = client.post("/api/v1/seller/listings/", payload, format="json")
    assert first.status_code == 201, first.json()
    assert first.json()["status"] == "pending_moderation"

    second = client.post("/api/v1/seller/listings/", payload, format="json")
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "duplicate_publication_request"
    assert (
        VehicleListing.objects.filter(
            owner=users["buyer"], model_name__iexact=payload["model_name"]
        ).count()
        == 1
    )

    different_vehicle = client.post(
        "/api/v1/seller/listings/",
        _publication_payload(model_name="911 Otra Unidad", title="Porsche 911 Otra Unidad"),
        format="json",
    )
    assert different_vehicle.status_code == 201, different_vehicle.json()
