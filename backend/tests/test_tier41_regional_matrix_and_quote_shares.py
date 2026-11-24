"""Suite TDD Tier 41: Matriz comparativa autonómica de transferencia 100 % Backend y reparto de cuota sin aritmética frontend."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.catalog.models import Brand, VehicleCategory, VehicleListing

User = get_user_model()


@pytest.mark.django_db
class TestTier41RegionalMatrixAndQuoteShares:
    def _create_listing(self, *, status_val: str = "published") -> VehicleListing:
        seller = User.objects.create_user(
            email=f"seller.{status_val}.t41@verticemotors.es",
            password="VerticeSeller#2026!",
            full_name="Carlos Propietario",
            role_slug="user",
            city="Madrid",
        )
        cat, _ = VehicleCategory.objects.get_or_create(
            slug="coches",
            defaults={"name": "Coches", "is_active": True},
        )
        brand, _ = Brand.objects.get_or_create(
            slug="bmw",
            defaults={"name": "BMW", "is_active": True},
        )
        brand.categories.add(cat)
        return VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            model_name="M340i",
            title="BMW M340i xDrive Touring",
            slug=f"bmw-m340i-{status_val}-t41",
            year=2024,
            mileage_km=12000,
            power_cv=374,
            fuel_type="hibrido",
            transmission="automatico",
            price_eur=50000,
            province="Madrid",
            city="Madrid",
            color="Azul Tanzanita",
            description="Estado impecable y libro oficial al día.",
            status=status_val,
        )

    def test_quote_includes_server_computed_composition_shares_and_regional_matrix_works(self):
        listing = self._create_listing(status_val="published")
        client = APIClient()

        quote_res = client.post(
            f"/api/v1/catalog/listings/{listing.slug}/quote/",
            {"down_payment_pct": 20, "months": 60, "region": "Madrid"},
            format="json",
        )
        assert quote_res.status_code == 200
        shares = quote_res.json()["financing"]["composition_shares_pct"]
        total_pct = (
            shares["down_payment_share_pct"]
            + shares["principal_share_pct"]
            + shares["interest_and_fees_share_pct"]
        )
        assert 99.8 <= total_pct <= 100.2
        assert shares["down_payment_share_pct"] > 0
        assert shares["principal_share_pct"] > shares["down_payment_share_pct"]

        matrix_res = client.get(
            f"/api/v1/catalog/listings/{listing.slug}/regional-transfer-matrix/?sale_mode=private"
        )
        assert matrix_res.status_code == 200
        payload = matrix_res.json()
        assert len(payload["regions"]) >= 5
        assert payload["max_regional_saving_eur"] > 0
        madrid_row = next(r for r in payload["regions"] if r["region"] == "Madrid")
        galicia_row = next(r for r in payload["regions"] if r["region"] == "Galicia")
        assert galicia_row["total_acquisition_eur"] > madrid_row["total_acquisition_eur"]
        assert madrid_row["saving_vs_highest_eur"] > 0

    def test_regional_matrix_hides_draft_listings_from_public(self):
        draft = self._create_listing(status_val="draft")
        client = APIClient()
        res = client.get(f"/api/v1/catalog/listings/{draft.slug}/regional-transfer-matrix/")
        assert res.status_code == 404
