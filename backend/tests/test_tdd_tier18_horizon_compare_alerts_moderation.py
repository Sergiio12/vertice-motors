"""Suite TDD Tier 18: Comparador multi-año personalizado 100 % Backend, alertas inteligentes en español y moderación comercial asistida."""
from __future__ import annotations

import json

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, ListingImage, VehicleCategory, VehicleListing
from apps.notifications.models import SavedSearchAlert
from apps.platform_config.management.commands.seed_vertice import Command as SeedCommand
from tests.conftest import login_api_client


def _api_json(resp):
    raw = resp.content.decode() if resp.content else "{}"
    return json.loads(raw) if raw else {}


@pytest.fixture()
def seeded_env(db):
    SeedCommand().handle(with_demo_data=True)
    superadmin = User.objects.get(email="superadmin.demo@verticemotors.local")
    buyer = User.objects.get(email="comprador.demo@verticemotors.local")
    seller = User.objects.get(email="vendedor.demo@verticemotors.local")
    return {"superadmin": superadmin, "buyer": buyer, "seller": seller}


@pytest.mark.django_db
class TestTier18BackendCapabilities:
    def test_personalized_compare_horizon_computes_turnkey_and_multiyear_outlay_on_backend(
        self, client, seeded_env
    ):
        cat = VehicleCategory.objects.get(slug="coches")
        brand = Brand.objects.filter(categories=cat).first()

        dealer_user = User.objects.create_user(
            email="dealer.t18@verticemotors.local",
            password="VerticeTest!2026#Dealer",
            full_name="Exposición Oficial T18",
            role_slug="seller",
            seller_type="dealer",
            dealer_verified=True,
        )
        private_user = User.objects.create_user(
            email="particular.t18@verticemotors.local",
            password="VerticeTest!2026#Priv",
            full_name="Propietario Particular T18",
            role_slug="seller",
            seller_type="individual",
            dealer_verified=False,
        )

        ev_dealer = VehicleListing.objects.create(
            owner=dealer_user,
            category=cat,
            brand=brand,
            model_name="Taycan 4S",
            title="Porsche Taycan 4S Concesionario",
            slug="porsche-taycan-4s-t18-dealer",
            description="Unidad eléctrica certificada con historial oficial completo y batería garantizada.",
            price_eur=62000,
            year=2024,
            mileage_km=8500,
            power_cv=490,
            fuel_type="electrico",
            transmission="automatico",
            province="Madrid",
            city="Madrid",
            status="published",
        )
        gas_private = VehicleListing.objects.create(
            owner=private_user,
            category=cat,
            brand=brand,
            model_name="Macan GTS",
            title="Porsche Macan GTS Particular",
            slug="porsche-macan-gts-t18-private",
            description="Unidad nacional de único propietario con mantenimiento sellado al día.",
            price_eur=60000,
            year=2023,
            mileage_km=24000,
            power_cv=440,
            fuel_type="gasolina",
            transmission="automatico",
            province="A Coruña",
            city="A Coruña",
            status="published",
        )

        resp = client.post(
            "/api/v1/catalog/compare/",
            data=json.dumps(
                {
                    "public_ids": [str(ev_dealer.public_id), str(gas_private.public_id)],
                    "region": "Galicia",
                    "annual_km": 25000,
                    "horizon_years": 5,
                }
            ),
            content_type="application/json",
            HTTP_X_VERTICE_SKIP_E2E_TEST="0",
        )
        # El middleware puede exigir canal cifrado si está forzado; autenticamos vía APIClient estándar con handshake o lectura JSON
        if resp.status_code == 426:
            from tests.conftest import EncryptedApiTestHelper

            enc_client = EncryptedApiTestHelper(client)
            payload = enc_client.post(
                "/api/v1/catalog/compare/",
                {
                    "public_ids": [str(ev_dealer.public_id), str(gas_private.public_id)],
                    "region": "Galicia",
                    "annual_km": 25000,
                    "horizon_years": 5,
                },
            ).json()
        else:
            assert resp.status_code == 200
            payload = _api_json(resp)

        assert payload["remaining_slots"] == 1
        assert payload["profile"] == {
            "region": "Galicia",
            "annual_km": 25000,
            "horizon_years": 5,
        }
        hl = payload["highlights"]
        ev_id = str(ev_dealer.public_id)
        gas_id = str(gas_private.public_id)

        # El particular en Galicia soporta ITP (8 % sobre base 80 %) + tasa DGT, superando al concesionario exento de ITP
        assert hl["turnkey_price_eur"][gas_id] > gas_private.price_eur + 3000
        assert hl["turnkey_price_eur"][ev_id] == ev_dealer.price_eur + 55
        assert hl["best_turnkey_public_id"] == ev_id

        # Desembolso total a 5 años = llave en mano + 5 * gasto anual a 25.000 km/año
        assert (
            hl["horizon_total_outlay_eur"][ev_id]
            == hl["turnkey_price_eur"][ev_id] + hl["annual_tco_eur"][ev_id] * 5
        )
        assert hl["best_horizon_outlay_public_id"] == ev_id
        assert "5 años" in hl["verdict_es"]
        assert "25.000 km" in hl["verdict_es"]

    def test_saved_search_alerts_return_plain_spanish_summary_live_matches_and_catalog_url(
        self, client, seeded_env
    ):
        buyer = seeded_env["buyer"]
        client.force_login(buyer)
        SavedSearchAlert.objects.create(
            user=buyer,
            name="Deportivo eléctrico en Madrid",
            category_slug="coches",
            brand_slug="porsche",
            fuel_type="electrico",
            province="Madrid",
            max_price=130000,
        )

        resp = client.get("/api/v1/alerts/saved-searches/")
        assert resp.status_code == 200
        data = _api_json(resp)
        results = data["results"]
        assert len(results) >= 1
        alert = next(a for a in results if a["name"] == "Deportivo eléctrico en Madrid")

        assert "Coches" in alert["criteria_summary_es"]
        assert "Porsche" in alert["criteria_summary_es"]
        assert "100 % Eléctrico" in alert["criteria_summary_es"]
        assert "<=" not in alert["criteria_summary_es"]
        assert alert["live_matches_count"] >= 1
        assert alert["catalog_url"].startswith("/catalogo?")
        assert "category=coches" in alert["catalog_url"]

    def test_admin_moderation_queue_enriches_commercial_readiness_without_technical_exposure(
        self, seeded_env
    ):
        super_client = login_api_client(
            seeded_env["superadmin"],
            "VerticeDemo!2026#Sup",
            complete_mfa=True,
        )

        # Añadimos anuncio pendiente con 0 fotos y descripción breve para comprobar sugerencias comerciales
        cat = VehicleCategory.objects.get(slug="motos")
        brand = Brand.objects.filter(categories=cat).first()
        pending = VehicleListing.objects.create(
            owner=seeded_env["seller"],
            category=cat,
            brand=brand,
            model_name="Monster",
            title="Moto pendiente sin fotos",
            slug="moto-pendiente-sin-fotos-t18",
            description="Moto cuidada en garaje particular lista para ver.",
            price_eur=11900,
            year=2023,
            mileage_km=4200,
            power_cv=111,
            fuel_type="gasolina",
            transmission="manual",
            province="Valencia",
            city="Valencia",
            status="pending_moderation",
        )
        assert ListingImage.objects.filter(listing=pending).count() == 0
        assert isinstance(APIClient(), APIClient)

        resp = super_client.get("/api/v1/admin/moderation/listings/?status=pending_moderation")
        assert resp.status_code == 200
        data = resp.json()
        item = next(x for x in data["results"] if x["public_id"] == str(pending.public_id))

        assert item["photo_count"] == 0
        assert item["seller_badge_es"] in ("Vendedor particular", "Concesionario verificado", "Profesional")
        assert isinstance(item["moderation_readiness_es"], str) and len(item["moderation_readiness_es"]) > 5
        assert any("fotograf" in h.lower() for h in item["moderation_hints_es"])
