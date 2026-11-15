from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingImage,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
)
from apps.notifications.models import SavedSearchAlert
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier49_seller_trust_catalog_facets_saved_alert_best_match_and_moderation_triage(users):
    api_client = APIClient()
    VehicleListing.objects.all().delete()
    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="carlos.vendedor.t49@verticemotors.es",
        password="SellerSafePassword!2026",
        full_name="Carlos Mendoza",
        phone="+34600111222",
        city="Madrid",
        seller_type="private",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="elena.compradora.t49@verticemotors.es",
        password="BuyerSafePassword!2026",
        full_name="Elena Compradora",
        role_slug="user",
        email_verified=True,
    )
    admin = User.objects.create_user(
        email="admin.t49@verticemotors.es",
        password="AdminSafePassword!2026",
        full_name="Admin T49",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    now = timezone.now()
    v_ev = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Macan EV",
        title="Porsche Macan 4 Electric T49",
        slug="porsche-macan-ev-t49",
        year=2025,
        mileage_km=4000,
        power_cv=408,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=88900,
        province="Madrid",
        city="Madrid",
        description="SUV eléctrico impecable con libro oficial completo y neumáticos nuevos.",
        status="published",
        is_featured=True,
        published_at=now,
    )
    ListingImage.objects.create(listing=v_ev, image_url="/media/vehicles/porsche-macan.jpg")

    v_gas = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="911 GTS",
        title="Porsche 911 Carrera GTS T49",
        slug="porsche-911-gts-t49",
        year=2024,
        mileage_km=12000,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=158900,
        province="Madrid",
        city="Madrid",
        description="Configuración Gran Turismo nacional con historial verificado.",
        status="published",
        is_featured=False,
        published_at=now,
    )

    # Draft listing (cheaper than v_ev, MUST never appear in seller count, facets, or saved alert best_match!)
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Taycan Draft",
        title="Porsche Taycan Borrador Oculto T49",
        slug="porsche-taycan-draft-t49",
        year=2025,
        mileage_km=500,
        power_cv=598,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=59000,
        province="Madrid",
        city="Madrid",
        description="Borrador interno.",
        status="draft",
    )

    # Pending moderation listing with anomalous low price & 0 photos for admin triage
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="911 Turbo",
        title="Porsche 911 Anomalía Precio T49",
        slug="porsche-911-anomalia-t49",
        year=2025,
        mileage_km=1500,
        power_cv=580,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=9500,
        province="Madrid",
        city="Madrid",
        description="Breve.",
        status="pending_moderation",
    )

    # Sold listing for seller track record
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Cayman",
        title="Porsche Cayman Vendido T49",
        slug="porsche-cayman-vendido-t49",
        year=2022,
        mileage_km=24000,
        power_cv=300,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=68000,
        province="Madrid",
        city="Madrid",
        description="Unidad vendida.",
        status="sold",
    )

    # Answered inquiry within 25 minutes on seller's listing
    inq = SellerContactRequest.objects.create(
        listing=v_ev,
        sender_user=buyer,
        sender_name="Elena Compradora",
        sender_email=buyer.email,
        topic="estado",
        message="¿Tiene mantenimiento al día?",
        status="answered",
        reply_message="Sí, libro sellado oficial.",
        replied_at=now,
    )
    SellerContactRequest.objects.filter(pk=inq.pk).update(created_at=now - timedelta(minutes=25))

    # 1. Detail endpoint: seller transparency & responsiveness without PII leak or draft leak
    detail_res = api_client.get(f"/api/v1/catalog/listings/{v_ev.slug}/")
    assert detail_res.status_code == 200
    seller_payload = detail_res.json()["seller"]
    assert seller_payload["display_name"] == "Carlos M."
    assert "email" not in seller_payload
    assert "phone" not in seller_payload
    assert seller_payload["member_since_year"] == seller.created_at.year
    assert seller_payload["published_listings_count"] == 2  # excludes draft & pending & sold
    assert seller_payload["sold_listings_count"] == 1
    assert seller_payload["response_rate_pct"] == 100
    assert "Respuesta ágil" in seller_payload["response_badge_es"]

    # 2. Catalog collection facets: avg_mileage_km + eco_zero_count + eco_zero_pct (published only)
    cat_res = api_client.get("/api/v1/catalog/listings/?include_facets=1")
    assert cat_res.status_code == 200
    facets = cat_res.json()["facets"]
    assert facets["avg_mileage_km"] == 8000  # mean of 4000 and 12000 (draft 500 excluded!)
    assert facets["eco_zero_count"] == 1  # v_ev (0) vs v_gas (C); draft excluded!
    assert facets["eco_zero_pct"] == 50

    # 3. Buyer Saved Search Alert: province filter + best_match strictly excludes draft
    buyer_client = login_api_client(buyer, "BuyerSafePassword!2026")
    SavedSearchAlert.objects.create(
        user=buyer,
        name="Porsche en Madrid",
        category_slug="coches",
        brand_slug="porsche",
        province="Madrid",
    )
    alerts_res = buyer_client.get("/api/v1/alerts/saved-searches/")
    assert alerts_res.status_code == 200
    alert_row = alerts_res.json()["results"][0]
    assert alert_row["live_matches_count"] == 2
    assert alert_row["best_match"] is not None
    assert alert_row["best_match"]["slug"] == "porsche-macan-ev-t49"
    assert alert_row["best_match"]["price_eur"] == 88900

    # 4. Admin Moderation Queue: 100%-backend triage_summary
    admin_client = login_api_client(admin, "AdminSafePassword!2026", complete_mfa=True)
    mod_res = admin_client.get("/api/v1/admin/moderation/listings/")
    assert mod_res.status_code == 200
    mod_body = mod_res.json()
    triage = mod_body["triage_summary"]
    assert triage["visible_count"] == 5
    # El contador de "listos" se limita a la cola pendiente: el único pendiente tiene precio
    # anómalo y descripción breve, así que no puede publicarse en 1 clic.
    assert triage["ready_to_publish_count"] == 0
    assert triage["needs_attention_count"] >= 1
    assert triage["price_anomaly_count"] >= 1
    assert triage["featured_count"] == 1
