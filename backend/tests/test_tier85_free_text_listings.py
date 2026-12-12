"""Tier 85: alta y filtrado con categorías, marcas, combustibles y atributos de texto libre."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import Brand, VehicleCategory
from tests.conftest import login_api_client


def _payload(**overrides):
    data = {
        "category_name": "Furgonetas",
        "brand_name": "Ford",
        "model_name": "Transit Custom",
        "title": "Ford Transit Custom",
        "year": 2024,
        "price_eur": 35000,
        "mileage_km": 12000,
        "power_cv": 170,
        "fuel_type": "Gasolina 95",
        "transmission": "Automática ZF",
        "province": "Madrid",
        "city": "Madrid",
        "description": "Furgoneta de pruebas con configuración libre y descripción suficientemente larga.",
        "status": "published",
        "dynamic_attributes": {},
    }
    data.update(overrides)
    return data


@pytest.mark.django_db
def test_admin_can_create_listing_with_free_text_category_brand_fuel_and_transmission(users):
    client = login_api_client(users["admin"], "SafePassword!2026#Adm")

    response = client.post("/api/v1/seller/listings/", _payload(), format="json")

    assert response.status_code == 201, response.json()
    body = response.json()
    assert body["category_name"] == "Furgonetas"
    assert body["brand_name"] == "Ford"
    assert body["fuel_type"] == "Gasolina 95"
    assert body["transmission"] == "Automática ZF"
    assert VehicleCategory.objects.filter(name="Furgonetas").exists()
    assert Brand.objects.filter(name="Ford").exists()


@pytest.mark.django_db
def test_public_catalog_filters_match_free_text_category_brand_fuel_and_transmission(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
    created = admin_client.post("/api/v1/seller/listings/", _payload(), format="json")
    assert created.status_code == 201, created.json()

    public = APIClient()
    response = public.get(
        "/api/v1/catalog/listings/?category=furgonetas&brand=ford"
        "&fuel_type=gasolina&transmission=autom"
    )
    assert response.status_code == 200
    titles = [item["title"] for item in response.json()["results"]]
    assert "Ford Transit Custom" in titles


@pytest.mark.django_db
def test_dynamic_select_attributes_accept_free_text(users):
    client = login_api_client(users["admin"], "SafePassword!2026#Adm")
    payload = _payload(
        category_name="Coches",
        brand_name="Porsche",
        model_name="911 Pickup",
        title="Porsche 911 Pickup de prueba",
        fuel_type="Gasolina",
        transmission="Manual",
        dynamic_attributes={"carroceria": "Pickup", "etiqueta_dgt": "Cero"},
    )

    response = client.post("/api/v1/seller/listings/", payload, format="json")

    assert response.status_code == 201, response.json()
    assert response.json()["dynamic_attributes"]["carroceria"] == "Pickup"
    assert response.json()["dynamic_attributes"]["etiqueta_dgt"] == "Cero"
