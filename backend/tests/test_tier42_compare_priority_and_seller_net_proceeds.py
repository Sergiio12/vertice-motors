"""Suite TDD Tier 42: Comparador ponderado por prioridad 100 % Backend y simulador de importe limpio para el vendedor."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.catalog.models import Brand, VehicleCategory, VehicleListing

User = get_user_model()


@pytest.mark.django_db
class TestTier42ComparePriorityAndSellerNetProceeds:
    def _seed_two_listings(self) -> tuple[VehicleListing, VehicleListing]:
        seller = User.objects.create_user(
            email="seller.t42@verticemotors.es",
            password="VerticeSeller#2026!",
            full_name="Elena Propietaria",
            role_slug="user",
            city="Madrid",
        )
        cat, _ = VehicleCategory.objects.get_or_create(
            slug="coches",
            defaults={"name": "Coches", "is_active": True},
        )
        porsche, _ = Brand.objects.get_or_create(
            slug="porsche",
            defaults={"name": "Porsche", "is_active": True},
        )
        bmw, _ = Brand.objects.get_or_create(
            slug="bmw",
            defaults={"name": "BMW", "is_active": True},
        )
        porsche.categories.add(cat)
        bmw.categories.add(cat)

        ev_unit = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=porsche,
            model_name="Taycan",
            title="Porsche Taycan Performance",
            slug="porsche-taycan-t42",
            year=2025,
            mileage_km=8000,
            power_cv=408,
            fuel_type="electrico",
            transmission="automatico",
            price_eur=64000,
            province="Madrid",
            city="Madrid",
            color="Blanco Hielo",
            description="Unidad 100 % eléctrica con etiqueta CERO e historial oficial.",
            status="published",
        )
        gt_unit = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=bmw,
            model_name="M4 Competition",
            title="BMW M4 Competition Coupé",
            slug="bmw-m4-comp-t42",
            year=2023,
            mileage_km=22000,
            power_cv=510,
            fuel_type="gasolina",
            transmission="automatico",
            price_eur=82000,
            province="Madrid",
            city="Madrid",
            color="Verde Isla de Man",
            description="Deportivo biturbo de 510 CV en estado impecable.",
            status="published",
        )
        return ev_unit, gt_unit

    def test_compare_priority_profile_changes_winner_and_scores_on_server(self):
        ev_unit, gt_unit = self._seed_two_listings()
        client = APIClient()

        eco_res = client.post(
            "/api/v1/catalog/compare/",
            {
                "public_ids": [str(ev_unit.public_id), str(gt_unit.public_id)],
                "region": "Madrid",
                "annual_km": 15000,
                "horizon_years": 5,
                "priority_profile": "urban_eco",
            },
            format="json",
        )
        assert eco_res.status_code == 200
        eco_hl = eco_res.json()["highlights"]
        assert eco_hl["priority_profile"] == "urban_eco"
        assert eco_hl["recommended_winner_public_id"] == str(ev_unit.public_id)
        assert eco_hl["profile_scores_pct"][str(ev_unit.public_id)] > eco_hl["profile_scores_pct"][str(gt_unit.public_id)]
        assert "Porsche Taycan Performance" in eco_hl["recommended_reason_es"]

        perf_res = client.post(
            "/api/v1/catalog/compare/",
            {
                "public_ids": [str(ev_unit.public_id), str(gt_unit.public_id)],
                "region": "Madrid",
                "annual_km": 15000,
                "horizon_years": 5,
                "priority_profile": "performance",
            },
            format="json",
        )
        assert perf_res.status_code == 200
        perf_hl = perf_res.json()["highlights"]
        assert perf_hl["priority_profile"] == "performance"
        assert perf_hl["recommended_winner_public_id"] == str(gt_unit.public_id)
        assert perf_hl["profile_scores_pct"][str(gt_unit.public_id)] > perf_hl["profile_scores_pct"][str(ev_unit.public_id)]

    def test_seller_net_proceeds_and_valuation_monthly_installment_work_on_server(self):
        client = APIClient()

        net_res = client.post(
            "/api/v1/catalog/seller-net-proceeds/",
            {
                "asking_price_eur": 48900,
                "outstanding_loan_eur": 12400,
                "pre_sale_prep_eur": 350,
                "region": "Madrid",
            },
            format="json",
        )
        assert net_res.status_code == 200
        body = net_res.json()
        assert body["net_in_pocket_eur"] == 36150
        assert body["buyer_monthly_from_eur"] > 0
        assert body["buyer_turnkey_eur"] > 48900
        assert body["has_loan_payoff"] is True
        assert "36.150" in body["summary_es"]

        val_res = client.post(
            "/api/v1/catalog/valuation-estimate/",
            {
                "category_slug": "coches",
                "brand_slug": "porsche",
                "model_name": "Taycan",
                "year": 2024,
                "mileage_km": 12000,
                "power_cv": 408,
                "fuel_type": "electrico",
            },
            format="json",
        )
        assert val_res.status_code == 200
        assert val_res.json()["estimated_buyer_monthly_eur"] > 0
