"""Suite TDD Tier 43: Dictamen interactivo de visita mecánica y calculadora de energía/viaje 100 % en servidor."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.catalog.models import Brand, VehicleCategory, VehicleListing

User = get_user_model()


@pytest.mark.django_db
class TestTier43InspectionScorecardAndTripEnergy:
    def _create_listing(self, *, status_val: str = "published", fuel_type: str = "electrico") -> VehicleListing:
        seller = User.objects.create_user(
            email=f"seller.{status_val}.{fuel_type}.t43@verticemotors.es",
            password="VerticeSeller#2026!",
            full_name="Lucía Propietaria",
            role_slug="user",
            city="Madrid",
        )
        cat, _ = VehicleCategory.objects.get_or_create(
            slug="coches",
            defaults={"name": "Coches", "is_active": True},
        )
        brand, _ = Brand.objects.get_or_create(
            slug="porsche",
            defaults={"name": "Porsche", "is_active": True},
        )
        brand.categories.add(cat)
        return VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            model_name="Taycan",
            title="Porsche Taycan 4S Cross Turismo",
            slug=f"porsche-taycan-{status_val}-{fuel_type}-t43",
            year=2024,
            mileage_km=14000,
            power_cv=490,
            fuel_type=fuel_type,
            transmission="automatico",
            price_eur=89500,
            province="Madrid",
            city="Madrid",
            color="Gris Vulcano",
            description="Estado impecable, libro oficial sellado y neumáticos nuevos.",
            status=status_val,
        )

    def test_inspection_scorecard_and_trip_energy_work_100_percent_on_server(self):
        ev_listing = self._create_listing(status_val="published", fuel_type="electrico")
        gas_listing = self._create_listing(status_val="published", fuel_type="gasolina")
        client = APIClient()

        # 1. Dictamen de revisión con una observación pendiente de aclarar
        score_res = client.post(
            f"/api/v1/catalog/listings/{ev_listing.slug}/inspection-score/",
            {
                "checks": [
                    {"area": "Salud de batería de tracción (SoH)", "status": "ok"},
                    {"area": "Neumáticos y frenos", "status": "attention"},
                    {"area": "Documentación e informe DGT", "status": "ok"},
                ]
            },
            format="json",
        )
        assert score_res.status_code == 200
        score_body = score_res.json()
        assert score_body["completion_pct"] == 100
        assert score_body["attention_count"] == 1
        assert score_body["verdict_level"] == "negotiate_adjustments"
        assert "Neumáticos y frenos" in score_body["followup_message_es"]

        # 2. Gasto energético de trayecto (300 km Madrid–Cáceres) menor en eléctrico que en gasolina de igual potencia
        ev_trip = client.post(
            f"/api/v1/catalog/listings/{ev_listing.slug}/trip-energy-estimate/",
            {"trip_distance_km": 300, "monthly_distance_km": 1200},
            format="json",
        )
        gas_trip = client.post(
            f"/api/v1/catalog/listings/{gas_listing.slug}/trip-energy-estimate/",
            {"trip_distance_km": 300, "monthly_distance_km": 1200},
            format="json",
        )
        assert ev_trip.status_code == 200
        assert gas_trip.status_code == 200
        ev_data = ev_trip.json()
        gas_data = gas_trip.json()
        assert ev_data["trip_one_way_eur"] < gas_data["trip_one_way_eur"]
        assert ev_data["trip_round_trip_eur"] == ev_data["trip_one_way_eur"] * 2 or abs(
            ev_data["trip_round_trip_eur"] - ev_data["trip_one_way_eur"] * 2
        ) <= 2
        assert "kWh/100 km" in ev_data["consumption_label_es"]
        assert "L/100 km" in gas_data["consumption_label_es"]

    def test_draft_listings_return_404_on_new_tier43_endpoints(self):
        draft = self._create_listing(status_val="draft", fuel_type="gasolina")
        client = APIClient()
        r1 = client.post(
            f"/api/v1/catalog/listings/{draft.slug}/inspection-score/",
            {"checks": [{"area": "Motor", "status": "ok"}]},
            format="json",
        )
        r2 = client.post(
            f"/api/v1/catalog/listings/{draft.slug}/trip-energy-estimate/",
            {"trip_distance_km": 300, "monthly_distance_km": 1200},
            format="json",
        )
        assert r1.status_code == 404
        assert r2.status_code == 404
