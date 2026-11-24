"""
Suite TDD Tier 46 — Alias y Media de Catálogo, Aislamiento Draft + Diferencial en Similares y Resumen de Favoritos:
1. GET /api/v1/catalog/listings/ normaliza alias de enlace profundo (max_km, dgt_badge, ordering=-power_cv) y entrega avg_eur en facets.price_range.
2. GET /api/v1/catalog/listings/<slug>/similar/ devuelve 404 estricto sobre borradores para no propietarios/no moderadores y adjunta comparison_delta 100 % en servidor.
3. GET /api/v1/favorites/ adjunta portfolio_summary 100 % en servidor (saved_count, min_monthly_from_eur, eco_zero_count, price_drops_count, max_price_drop_eur, headline_es).
"""
from __future__ import annotations

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    Favorite,
    ListingPriceHistory,
    VehicleCategory,
    VehicleListing,
)
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_catalog_aliases_avg_facet_similar_draft_isolation_and_favorites_portfolio(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")

    seller = User.objects.create_user(
        email="seller.t46@test.local",
        password="SafeSeller!2026#T46",
        full_name="Vendedor T46",
        role_slug="user",
    )
    buyer_pw = "SafeBuyer!2026#T46"
    buyer = User.objects.create_user(
        email="buyer.t46@test.local",
        password=buyer_pw,
        full_name="Comprador T46",
        role_slug="user",
    )

    pub_base = VehicleListing.objects.create(
        slug="porsche-macan-t46-base",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Macan",
        title="Porsche Macan S T46",
        year=2024,
        mileage_km=12000,
        power_cv=380,
        fuel_type="hibrido",
        transmission="automatico",
        price_eur=82000,
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
        description="SUV híbrido con mantenimiento oficial completo y único propietario.",
    )
    pub_alt = VehicleListing.objects.create(
        slug="porsche-macan-t46-alt",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Macan",
        title="Porsche Macan GTS T46",
        year=2023,
        mileage_km=28000,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=74000,
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
        description="Suspensión neumática deportiva y escape activo de fábrica.",
    )
    draft_item = VehicleListing.objects.create(
        slug="porsche-draft-secret-t46",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="911",
        title="Porsche 911 Borrador T46",
        year=2024,
        mileage_km=4000,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=145000,
        province="Madrid",
        city="Madrid",
        status="draft",
        description="Borrador privado que jamás debe filtrarse públicamente.",
    )

    ListingPriceHistory.objects.create(
        listing=pub_base,
        previous_price_eur=86500,
        new_price_eur=82000,
        changed_by=seller,
    )

    anon = APIClient()

    # 1. Alias query params + avg_eur in facets.price_range
    cat_resp = anon.get(
        "/api/v1/catalog/listings/?dgt_badge=ECO&max_km=15000&ordering=-power_cv&include_facets=1"
    )
    assert cat_resp.status_code == 200
    cat_body = cat_resp.json()
    assert cat_body["count"] == 1
    assert cat_body["results"][0]["slug"] == "porsche-macan-t46-base"
    assert cat_body["facets"]["price_range"]["avg_eur"] == 82000

    # 2. Strict 404 on draft for /similar/, and comparison_delta on published /similar/
    draft_sim = anon.get(f"/api/v1/catalog/listings/{draft_item.slug}/similar/")
    assert draft_sim.status_code == 404

    pub_sim = anon.get(f"/api/v1/catalog/listings/{pub_base.slug}/similar/")
    assert pub_sim.status_code == 200
    sim_results = pub_sim.json()["results"]
    assert len(sim_results) >= 1
    alt_row = next(r for r in sim_results if r["slug"] == pub_alt.slug)
    assert alt_row["comparison_delta"]["price_diff_eur"] == -8000
    assert "8.000 € menos" in alt_row["comparison_delta"]["delta_badge_es"]

    # 3. Buyer Saved Garage portfolio_summary on GET /api/v1/favorites/
    Favorite.objects.create(user=buyer, listing=pub_base)
    Favorite.objects.create(user=buyer, listing=pub_alt)

    buyer_client = login_api_client(buyer, buyer_pw)
    fav_resp = buyer_client.get("/api/v1/favorites/")
    assert fav_resp.status_code == 200
    fav_body = fav_resp.json()
    summary = fav_body["portfolio_summary"]
    assert summary["saved_count"] == 2
    assert summary["min_price_eur"] == 74000
    assert summary["max_price_eur"] == 82000
    assert summary["eco_zero_count"] >= 1
    assert summary["price_drops_count"] == 1
    assert summary["max_price_drop_eur"] == 4500
    assert "rebaja" in summary["headline_es"].lower() or "guardad" in summary["headline_es"].lower()
