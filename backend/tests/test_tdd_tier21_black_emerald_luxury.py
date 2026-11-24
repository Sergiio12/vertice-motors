"""Suite TDD Tier 21: Transformación Black Emerald Luxury, Home Curada 12 Secciones, Buscador Geodésico/Avanzado 100 % Backend, Tarjetas Editoriales y Comparador de Consumo/Equipamiento."""
from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.catalog.models import Brand, ListingImage, ListingPriceHistory, VehicleCategory, VehicleListing
from apps.platform_config.defaults import DEFAULT_PLATFORM_CONFIG


@pytest.mark.django_db
class TestTier21BlackEmeraldLuxuryBackend:
    def test_official_black_emerald_luxury_palette_defaults(self):
        vis = DEFAULT_PLATFORM_CONFIG["visual_identity"]
        assert vis["bg_primary"] == "#050706"
        assert vis["bg_surface"] == "#090D0A"
        assert vis["bg_elevated"] == "#19231D"
        assert vis["brand_forest"] == "#103D2B"
        assert vis["brand_accent"] == "#35C879"
        assert vis["text_on_accent"] == "#050706"
        assert vis["text_primary"] == "#EDF3EF"
        assert vis["text_secondary"] == "#A3ADA6"
        assert vis["allow_user_theme_toggle"] is False

    def test_home_curated_collections_advanced_geodesic_filters_editorial_cards_and_compare_matrix(
        self, seeded_db, users
    ):
        api_client = APIClient()
        seller = users["seller_a"]
        cat_cars, _ = VehicleCategory.objects.get_or_create(
            slug="coches",
            defaults={"name": "Coches", "singular_name": "Coche"},
        )
        porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche"})
        mercedes, _ = Brand.objects.get_or_create(slug="mercedes-benz", defaults={"name": "Mercedes-Benz"})
        land_rover, _ = Brand.objects.get_or_create(slug="land-rover", defaults={"name": "Land Rover"})
        for b in (porsche, mercedes, land_rover):
            b.categories.add(cat_cars)

        now = timezone.now()

        gt_coupe = VehicleListing.objects.create(
            owner=seller,
            category=cat_cars,
            brand=porsche,
            model_name="911 Carrera GTS",
            title="Porsche 911 Carrera GTS Coupé PDK",
            year=2024,
            price_eur=168900,
            mileage_km=9400,
            power_cv=480,
            fuel_type="gasolina",
            transmission="automatico",
            color="Verde Esmeralda Metalizado",
            province="Madrid",
            city="Madrid",
            description="Coupé deportivo de altas prestaciones con historial oficial completo y frenos PCCB.",
            commercial_tags=["Único propietario", "Entrega inmediata"],
            dynamic_attributes={
                "version": "3.0 Biturbo PDK Sport Chrono",
                "carroceria": "Coupé",
                "etiqueta_dgt": "C",
                "estado_vehiculo": "Reestreno",
                "consumo_wltp": "10,4 l/100 km",
                "equipamiento": ["Frenos carbocerámicos", "Escape deportivo activo", "Sonido Bose Surround"],
            },
            cover_image_url="/media/vehicles/porsche-911-gt.jpg",
            is_featured=True,
            status="published",
            published_at=now,
        )
        ListingImage.objects.create(
            listing=gt_coupe,
            image_url="/media/vehicles/porsche-911-gt.jpg",
            alt_text="Vista frontal",
            display_order=1,
        )
        ListingImage.objects.create(
            listing=gt_coupe,
            image_url="/media/vehicles/taycan-performance.jpg",
            alt_text="Vista lateral",
            display_order=2,
        )
        ListingPriceHistory.objects.create(
            listing=gt_coupe,
            previous_price_eur=175000,
            new_price_eur=168900,
            changed_by=seller,
        )

        ev_sedan = VehicleListing.objects.create(
            owner=seller,
            category=cat_cars,
            brand=mercedes,
            model_name="AMG EQE 53",
            title="Mercedes-AMG EQE 53 4MATIC+ Berlina Ejecutiva",
            year=2025,
            price_eur=118500,
            mileage_km=4100,
            power_cv=625,
            fuel_type="electrico",
            transmission="automatico",
            color="Negro Obsidiana",
            province="Cáceres",
            city="Cáceres",
            description="Berlina ejecutiva 100 % eléctrica con eje trasero direccional y sonido Burmester 3D.",
            commercial_tags=["IVA deducible"],
            dynamic_attributes={
                "version": "4MATIC+ Dynamic Plus 90,6 kWh",
                "carroceria": "Berlina",
                "etiqueta_dgt": "0 Emisiones",
                "estado_vehiculo": "Seminuevo",
                "consumo_wltp": "20,2 kWh/100 km",
                "equipamiento": ["Suspensión neumática", "Techo panorámico", "Sonido Burmester 3D"],
            },
            cover_image_url="/media/vehicles/taycan-performance.jpg",
            is_featured=True,
            status="published",
            published_at=now,
        )

        suv_hybrid = VehicleListing.objects.create(
            owner=seller,
            category=cat_cars,
            brand=land_rover,
            model_name="Range Rover Sport P550e",
            title="Range Rover Sport P550e Autobiography PHEV",
            year=2025,
            price_eur=124800,
            mileage_km=12800,
            power_cv=550,
            fuel_type="hibrido",
            transmission="automatico",
            color="Verde Bosque",
            province="Barcelona",
            city="Barcelona",
            description="SUV de representación híbrido enchufable con acabado Autobiography.",
            commercial_tags=["Historial verificado"],
            dynamic_attributes={
                "version": "Autobiography AWD PHEV",
                "carroceria": "SUV",
                "etiqueta_dgt": "0 Emisiones",
                "estado_vehiculo": "Reestreno",
                "consumo_wltp": "1,6 l/100 km",
                "equipamiento": ["Suspensión neumática", "Techo panorámico", "Cuero Windsor"],
            },
            cover_image_url="/media/vehicles/suv-executive.jpg",
            is_featured=True,
            status="published",
            published_at=now,
        )

        # 1. Endpoint curado 100 % Backend para las secciones de inicio Black Emerald Luxury
        home_resp = api_client.get("/api/v1/catalog/home-curated/")
        assert home_resp.status_code == 200
        home_data = home_resp.json()
        for key in (
            "featured_vehicles",
            "latest_arrivals",
            "exclusive_opportunities",
            "most_searched_brands",
            "sports_vehicles",
            "premium_suvs",
            "executive_sedans",
            "hybrid_electric_vehicles",
            "editorial_selection",
            "summary",
        ):
            assert key in home_data, f"Falta colección curada en servidor: {key}"
        assert len(home_data["sports_vehicles"]) >= 1
        assert len(home_data["premium_suvs"]) >= 1
        assert len(home_data["executive_sedans"]) >= 1
        assert len(home_data["hybrid_electric_vehicles"]) >= 2
        assert len(home_data["most_searched_brands"]) >= 2

        # 2. Tarjeta editorial enriquecida con versión, galería y equipamiento
        first_card = home_data["featured_vehicles"][0]
        assert "version_label" in first_card
        assert "gallery_preview_urls" in first_card
        assert "image_count" in first_card
        assert "condition_label" in first_card
        assert "equipment_preview" in first_card

        # 3. Buscador avanzado 100 % Backend: modelo, carrocería, equipamiento, estado y radio geodésico Haversine
        berlina_resp = api_client.get("/api/v1/catalog/listings/?body_style=Berlina")
        assert berlina_resp.status_code == 200
        assert berlina_resp.json()["count"] == 1
        assert berlina_resp.json()["results"][0]["slug"] == ev_sedan.slug

        equip_resp = api_client.get("/api/v1/catalog/listings/?equipment=carbocer%C3%A1micos")
        assert equip_resp.status_code == 200
        assert equip_resp.json()["count"] == 1
        assert equip_resp.json()["results"][0]["slug"] == gt_coupe.slug

        cond_resp = api_client.get("/api/v1/catalog/listings/?vehicle_condition=Seminuevo")
        assert cond_resp.status_code == 200
        assert cond_resp.json()["count"] == 1
        assert cond_resp.json()["results"][0]["slug"] == ev_sedan.slug

        # Distancia geodésica desde Madrid en radio 320 km: incluye Madrid (0 km) y Cáceres (~250 km), excluye Barcelona (~505 km)
        geo_resp = api_client.get("/api/v1/catalog/listings/?origin_city=Madrid&distance_km=320")
        assert geo_resp.status_code == 200
        geo_slugs = {r["slug"] for r in geo_resp.json()["results"]}
        assert gt_coupe.slug in geo_slugs
        assert ev_sedan.slug in geo_slugs
        assert suv_hybrid.slug not in geo_slugs
        for item in geo_resp.json()["results"]:
            assert item["distance_km_from_origin"] is not None

        # 4. Comparador enriquecido con consumo WLTP y equipamiento diferencial 100 % en servidor
        cmp_resp = api_client.post(
            "/api/v1/catalog/compare/",
            {"public_ids": [str(gt_coupe.public_id), str(ev_sedan.public_id)], "region": "Madrid"},
            format="json",
        )
        assert cmp_resp.status_code == 200
        cmp_vehicles = cmp_resp.json()["vehicles"]
        assert len(cmp_vehicles) == 2
        assert cmp_vehicles[0]["consumption_label_es"]
        assert isinstance(cmp_vehicles[0]["equipment_list"], list)
        assert len(cmp_vehicles[0]["equipment_list"]) >= 2
        assert "differential_equipment" in cmp_resp.json()["highlights"]
