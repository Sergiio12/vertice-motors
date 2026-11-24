"""Tier 37 TDD: Generador 100 % Backend de borrador de contrato/reserva y calculadora geodésica de entrega/recogida."""
from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.accounts.permissions_catalog import DEFAULT_ROLE_DEFINITIONS
from apps.catalog.models import Brand, VehicleCategory, VehicleListing


@pytest.fixture
def tier37_setup(db):
    for rdef in DEFAULT_ROLE_DEFINITIONS:
        RoleDefinition.objects.update_or_create(
            slug=rdef["slug"],
            defaults={
                "name": rdef["name"],
                "description": rdef["description"],
                "permissions": rdef["permissions"],
                "requires_mfa": rdef["requires_mfa"],
                "is_system": True,
            },
        )
    cat = VehicleCategory.objects.create(slug="coches", name="Coches", is_active=True)
    brand = Brand.objects.create(slug="porsche", name="Porsche", country_origin="Alemania", is_active=True)
    brand.categories.add(cat)

    seller = User.objects.create_user(
        email="seller.t37@vertice.local",
        password="SafeSellerPassword!2026",
        full_name="Carlos Propietario",
        role_slug="user",
    )
    stranger = User.objects.create_user(
        email="stranger.t37@vertice.local",
        password="SafeStrangerPassword!2026",
        full_name="Visitante Externo",
        role_slug="user",
    )

    pub_car = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="911 Carrera S",
        title="Porsche 911 Carrera S PDK",
        slug="porsche-911-carrera-s-t37",
        year=2023,
        mileage_km=14200,
        power_cv=450,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=139500,
        province="Madrid",
        city="Madrid",
        color="Gris Ágata",
        description="Libro oficial completo.",
        status="published",
        published_at=timezone.now(),
    )
    draft_car = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Macan GTS",
        title="Porsche Macan GTS Borrador",
        slug="porsche-macan-gts-borrador-t37",
        year=2024,
        mileage_km=6000,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=96000,
        province="Madrid",
        city="Madrid",
        color="Negro",
        description="Borrador interno.",
        status="draft",
    )
    return {
        "seller": seller,
        "stranger": stranger,
        "pub_car": pub_car,
        "draft_car": draft_car,
    }


@pytest.mark.django_db
class TestTier37ContractDraftAndDeliveryLogistics:
    def test_contract_template_generates_compraventa_and_reserva_with_draft_isolation(self, tier37_setup):
        anon = APIClient()
        pub = tier37_setup["pub_car"]
        draft = tier37_setup["draft_car"]

        # Draft isolation for anonymous & non-owner users
        assert (
            anon.post(
                f"/api/v1/catalog/listings/{draft.slug}/contract-template/",
                {"document_kind": "compraventa"},
                format="json",
            ).status_code
            == 404
        )
        stranger_client = APIClient()
        stranger_client.force_authenticate(user=tier37_setup["stranger"])
        assert (
            stranger_client.post(
                f"/api/v1/catalog/listings/{draft.slug}/contract-template/",
                {"document_kind": "compraventa"},
                format="json",
            ).status_code
            == 404
        )

        # Published sale contract ("compraventa")
        res_sale = anon.post(
            f"/api/v1/catalog/listings/{pub.slug}/contract-template/",
            {
                "document_kind": "compraventa",
                "agreed_price_eur": 136000,
                "region": "Extremadura",
                "buyer_full_name": "Lucía Compradora",
                "buyer_city": "Cáceres",
            },
            format="json",
        )
        assert res_sale.status_code == 200
        sale = res_sale.json()
        assert sale["document_kind"] == "compraventa"
        assert sale["agreed_price_eur"] == 136000
        assert sale["clauses_count"] >= 6
        assert sale["filename"].endswith(".txt")
        assert "Porsche 911 Carrera S PDK" in sale["contract_text_es"]
        assert "136.000 €" in sale["contract_text_es"]
        assert "Lucía Compradora" in sale["contract_text_es"]
        assert "Código Civil" in sale["contract_text_es"]
        assert "DGT" in sale["contract_text_es"]

        # Earnest-money reservation ("senal_reserva")
        res_dep = anon.post(
            f"/api/v1/catalog/listings/{pub.slug}/contract-template/",
            {
                "document_kind": "senal_reserva",
                "agreed_price_eur": 136000,
                "deposit_eur": 3000,
                "reservation_days": 10,
                "region": "Madrid",
            },
            format="json",
        )
        assert res_dep.status_code == 200
        dep = res_dep.json()
        assert dep["document_kind"] == "senal_reserva"
        assert dep["deposit_eur"] == 3000
        assert dep["pending_balance_eur"] == 133000
        assert "133.000 €" in dep["contract_text_es"]

    def test_delivery_estimate_calculates_haversine_pickup_open_and_enclosed_tariffs(self, tier37_setup):
        anon = APIClient()
        pub = tier37_setup["pub_car"]
        draft = tier37_setup["draft_car"]

        # Draft isolation
        assert (
            anon.post(
                f"/api/v1/catalog/listings/{draft.slug}/delivery-estimate/",
                {"destination_city": "Cáceres"},
                format="json",
            ).status_code
            == 404
        )

        # Same city -> 0 km local handover
        res_local = anon.post(
            f"/api/v1/catalog/listings/{pub.slug}/delivery-estimate/",
            {"destination_city": "Madrid"},
            format="json",
        )
        assert res_local.status_code == 200
        local_data = res_local.json()
        assert local_data["distance_km"] == 0
        assert local_data["is_local"] is True

        # Intercity Madrid -> Cáceres
        res_cc = anon.post(
            f"/api/v1/catalog/listings/{pub.slug}/delivery-estimate/",
            {"destination_city": "Cáceres"},
            format="json",
        )
        assert res_cc.status_code == 200
        cc_data = res_cc.json()
        assert cc_data["distance_km"] >= 220
        assert cc_data["is_local"] is False
        assert 0 < cc_data["personal_pickup_eur"] < cc_data["open_carrier_eur"] < cc_data["enclosed_carrier_eur"]
        assert len(cc_data["supported_cities"]) >= 12

        # Balearic island destination includes maritime ferry surcharge
        res_palma = anon.post(
            f"/api/v1/catalog/listings/{pub.slug}/delivery-estimate/",
            {"destination_city": "Palma"},
            format="json",
        )
        assert res_palma.status_code == 200
        palma_data = res_palma.json()
        assert palma_data["open_carrier_eur"] > cc_data["open_carrier_eur"]
