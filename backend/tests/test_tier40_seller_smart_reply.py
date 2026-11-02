"""Suite TDD Tier 40: Asistente 100 % Backend de respuesta comercial inteligente para anunciantes."""

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.catalog.models import Brand, SellerContactRequest, VehicleCategory, VehicleListing

User = get_user_model()


@pytest.mark.django_db
class TestTier40SellerSmartReply:
    def _setup_inquiry(self):
        seller = User.objects.create_user(
            email="seller.t40@verticemotors.es",
            password="VerticeSeller#2026!",
            full_name="Lucía Propietaria",
            role_slug="user",
            city="Madrid",
        )
        intruder = User.objects.create_user(
            email="intruder.t40@verticemotors.es",
            password="VerticeIntruder#2026!",
            full_name="Otro Usuario",
            role_slug="user",
            city="Sevilla",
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
        listing = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            model_name="Macan S",
            title="Porsche Macan S AWD 2024",
            year=2024,
            mileage_km=14200,
            power_cv=380,
            fuel_type="gasolina",
            transmission="automatico",
            price_eur=68000,
            province="Madrid",
            city="Madrid",
            color="Gris Vulcano",
            description="Unidad nacional impecable con libro oficial al día.",
            status="published",
        )
        inquiry = SellerContactRequest.objects.create(
            listing=listing,
            sender_name="Javier Comprador",
            sender_email="javier@ejemplo.es",
            topic="Propuesta de compra",
            message="Hola Lucía, ¿podríamos cerrar la operación en 64.500 € esta semana?",
            status="new",
        )
        return seller, intruder, listing, inquiry

    def test_smart_reply_generates_contextual_spanish_templates_on_server(self):
        seller, _, listing, inquiry = self._setup_inquiry()
        client = APIClient()
        client.force_authenticate(user=seller)

        res_counter = client.post(
            f"/api/v1/seller/inquiries/{inquiry.pk}/smart-reply/",
            {"intent": "counteroffer", "counter_price_eur": 66500},
            format="json",
        )
        assert res_counter.status_code == 200
        payload = res_counter.json()
        assert payload["intent"] == "counteroffer"
        assert payload["counter_price_eur"] == 66500
        assert "Javier Comprador" in payload["reply_text_es"]
        assert "66.500 €" in payload["reply_text_es"]
        assert listing.title in payload["reply_text_es"]

        res_visit = client.post(
            f"/api/v1/seller/inquiries/{inquiry.pk}/smart-reply/",
            {"intent": "schedule_visit"},
            format="json",
        )
        assert res_visit.status_code == 200
        assert "Madrid" in res_visit.json()["reply_text_es"]

    def test_smart_reply_enforces_strict_listing_owner_isolation(self):
        _, intruder, _, inquiry = self._setup_inquiry()
        client = APIClient()
        client.force_authenticate(user=intruder)

        res = client.post(
            f"/api/v1/seller/inquiries/{inquiry.pk}/smart-reply/",
            {"intent": "accept"},
            format="json",
        )
        assert res.status_code == 404
