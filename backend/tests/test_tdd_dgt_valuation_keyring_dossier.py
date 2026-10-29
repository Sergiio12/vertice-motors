"""
TDD Ciclo 7 — Rotación de claves AEAD, cifrado de reportes antifraude, distintivo ambiental DGT,
tasación orientativa para vendedores y Hoja Informativa de Compra Segura (100 % Backend).
"""
from __future__ import annotations

import os
from unittest.mock import patch

import pytest
from django.db import connection
from rest_framework.test import APIClient

from apps.catalog.models import Brand, ListingAbuseReport, VehicleCategory, VehicleListing
from vertice_config.crypto import decrypt_field_value, encrypt_field_value


def _create_vehicle(owner, *, slug: str, price: int, year: int, fuel: str, km: int = 15000, cv: int = 300) -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    return VehicleListing.objects.create(
        owner=owner,
        category=cat,
        brand=brand,
        model_name="Taycan 4S" if fuel == "electrico" else "911 Carrera",
        slug=slug,
        title=f"Unidad {slug}",
        year=year,
        price_eur=price,
        mileage_km=km,
        power_cv=cv,
        fuel_type=fuel,
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Vehículo revisado en concesionario oficial con libro completo y factura demostrable.",
        status="published",
    )


@pytest.mark.django_db
def test_aead_keyring_rotation_and_abuse_report_at_rest_encryption(users):
    # 1. Cifrar con clave antigua y rotar a clave nueva manteniendo DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS
    with patch.dict(os.environ, {"DJANGO_FIELD_ENCRYPTION_KEY": "old-master-key-2025-secret-material-long"}):
        legacy_token = encrypt_field_value("+34 600 999 888", context="user_phone")

    with patch.dict(
        os.environ,
        {
            "DJANGO_FIELD_ENCRYPTION_KEY": "new-master-key-2026-rotated-secret-material",
            "DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS": "old-master-key-2025-secret-material-long",
        },
    ):
        recovered = decrypt_field_value(legacy_token, context="user_phone")
        assert recovered == "+34 600 999 888"

    # 2. Reportes antifraude cifrados en reposo en base de datos (AES-256-GCM)
    listing = _create_vehicle(users["seller_b"], slug="unidad-reporte-cifrado", price=65000, year=2024, fuel="hibrido")
    rep = ListingAbuseReport.objects.create(
        listing=listing,
        reporter_user=users["buyer"],
        reason="kilometraje_manipulado",
        details="El bastidor presenta discrepancia confidencial en ITV.",
        resolution_notes="Expediente verificado por auditoría interna.",
    )
    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT details, resolution_notes FROM catalog_listingabusereport WHERE id = %s",
            [rep.pk],
        )
        raw_details, raw_notes = cursor.fetchone()

    assert str(raw_details).startswith("enc:v1:")
    assert str(raw_notes).startswith("enc:v1:")
    assert "bastidor" not in str(raw_details)

    rep_reloaded = ListingAbuseReport.objects.get(pk=rep.pk)
    assert rep_reloaded.details == "El bastidor presenta discrepancia confidencial en ITV."
    assert rep_reloaded.resolution_notes == "Expediente verificado por auditoría interna."


@pytest.mark.django_db
def test_100_percent_backend_dgt_environmental_badge_and_card_monthly_installment(users):
    _create_vehicle(users["seller_b"], slug="taycan-cero-2025", price=96000, year=2025, fuel="electrico")
    _create_vehicle(users["seller_b"], slug="macan-eco-2024", price=78000, year=2024, fuel="hibrido")
    _create_vehicle(users["seller_b"], slug="carrera-etiqueta-c-2022", price=115000, year=2022, fuel="gasolina")

    client = APIClient()
    resp = client.get("/api/v1/catalog/listings/")
    assert resp.status_code == 200
    by_slug = {item["slug"]: item for item in resp.json()["results"]}

    assert by_slug["taycan-cero-2025"]["environmental_badge"]["code"] == "0"
    assert "CERO" in by_slug["taycan-cero-2025"]["environmental_badge"]["label"]
    assert by_slug["taycan-cero-2025"]["monthly_from_eur"] > 800

    assert by_slug["macan-eco-2024"]["environmental_badge"]["code"] == "ECO"
    assert by_slug["carrera-etiqueta-c-2022"]["environmental_badge"]["code"] == "C"


@pytest.mark.django_db
def test_backend_seller_valuation_assistant_and_safe_purchase_dossier(users):
    _create_vehicle(users["seller_b"], slug="ref-porsche-1", price=90000, year=2023, fuel="gasolina", km=20000, cv=385)
    target = _create_vehicle(users["seller_b"], slug="ref-porsche-2", price=94000, year=2024, fuel="gasolina", km=10000, cv=385)

    client = APIClient()

    # 1. Tasación orientativa y sugerencia de título 100 % en servidor
    val_resp = client.post(
        "/api/v1/catalog/valuation-estimate/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "911 Carrera",
            "year": 2024,
            "mileage_km": 12000,
            "power_cv": 385,
            "fuel_type": "gasolina",
            "transmission": "automatico",
        },
        format="json",
    )
    assert val_resp.status_code == 200
    vbody = val_resp.json()
    assert vbody["min_recommended_eur"] < vbody["ideal_recommended_eur"] < vbody["max_recommended_eur"]
    assert vbody["environmental_badge"]["code"] == "C"
    assert "Porsche 911 Carrera" in vbody["suggested_title"]
    assert len(vbody["explanation_es"]) > 20

    # 1b. Etiquetas en español acentuado ("Eléctrico", "Automático") resuelven Etiqueta 0
    val_acc = client.post(
        "/api/v1/catalog/valuation-estimate/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "Taycan 4S",
            "year": 2024,
            "mileage_km": 12000,
            "power_cv": 544,
            "fuel_type": "Eléctrico",
            "transmission": "Automático",
        },
        format="json",
    )
    assert val_acc.status_code == 200
    assert val_acc.json()["environmental_badge"]["code"] == "0"

    # 2. Dossier / Hoja Informativa de Compra Segura procesada íntegramente en servidor
    dos_resp = client.post(
        f"/api/v1/catalog/listings/{target.slug}/dossier/",
        {
            "region": "Extremadura",
            "sale_mode": "private",
            "down_payment_pct": 20,
            "months": 60,
        },
        format="json",
    )
    assert dos_resp.status_code == 200
    dbody = dos_resp.json()
    assert dbody["vehicle"]["slug"] == target.slug
    assert dbody["environmental_badge"]["code"] == "C"
    assert dbody["quote"]["transfer"]["region"] == "Extremadura"
    assert dbody["quote"]["transfer"]["total_acquisition_eur"] > target.price_eur
    assert len(dbody["buyer_checklist"]) >= 5
