"""Tier 68 — Revalidación condicional (ETag/304) de lecturas públicas y presupuesto de consultas de la portada."""

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Brand, ListingImage, VehicleCategory, VehicleListing
from tests.conftest import login_api_client

DESCRIPTION = (
    "Unidad nacional con libro de mantenimiento sellado en red oficial y garantía de fábrica restante."
)


@pytest.fixture
def tier68_catalog(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    brand, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    seller = User.objects.create_user(
        email="seller68@verticemotors.es",
        password="SellerPassword68!Secure",
        full_name="Lucía Vendedora",
        role_slug="user",
        email_verified=True,
    )
    admin = User.objects.create_user(
        email="admin68@verticemotors.es",
        password="AdminPassword68!Secure",
        full_name="Marta Administradora",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    created = []
    for idx in range(4):
        listing = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            model_name="Macan GTS",
            title=f"Porsche Macan GTS {idx}",
            slug=f"porsche-macan-gts-t68-{idx}",
            year=2023,
            mileage_km=18000 + idx,
            power_cv=440,
            fuel_type="gasolina",
            transmission="automatico",
            price_eur=89000 + idx * 500,
            province="Madrid",
            city="Madrid",
            description=DESCRIPTION,
            is_featured=idx == 0,
            status="published",
        )
        ListingImage.objects.create(
            listing=listing,
            image_url=f"/media/t68/{idx}-a.jpg",
            alt_text=listing.title,
            display_order=0,
        )
        ListingImage.objects.create(
            listing=listing,
            image_url=f"/media/t68/{idx}-b.jpg",
            alt_text=listing.title,
            display_order=1,
        )
        created.append(listing)
    cache.clear()
    return {"admin": admin, "seller": seller, "listings": created}


@pytest.mark.django_db
def test_tier68_public_reads_are_conditionally_revalidated(tier68_catalog):
    client = APIClient()
    first = client.get("/api/v1/catalog/home-curated/")
    assert first.status_code == 200
    etag = first.headers.get("ETag")
    assert etag and etag.startswith('"')
    assert first.headers.get("Cache-Control") == "public, max-age=0, must-revalidate"

    # La copia del navegador se revalida sin reenviar el JSON completo (0 bytes).
    cached = client.get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH=etag)
    assert cached.status_code == 304
    assert cached.content == b""

    # Lista de ETags / comodín también reconocidos.
    multi = client.get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH=f'"otro", {etag}')
    assert multi.status_code == 304
    wildcard = client.get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH="*")
    assert wildcard.status_code == 304

    # Cualquier cambio de catálogo invalida la huella: nunca se sirve una portada obsoleta validada.
    VehicleListing.objects.filter(pk=tier68_catalog["listings"][0].pk).update(is_featured=False)
    cache.clear()
    fresh = client.get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH=etag)
    assert fresh.status_code == 200
    assert fresh.headers.get("ETag") != etag

    # Otros endpoints públicos también revalidan; los privados jamás exponen ETag.
    metadata = client.get("/api/v1/catalog/metadata/")
    assert metadata.headers.get("ETag")
    assert metadata.headers.get("Cache-Control") == "public, max-age=0, must-revalidate"

    admin_client = login_api_client(tier68_catalog["admin"], "AdminPassword68!Secure")
    private = admin_client.get("/api/v1/catalog/home-curated/")
    assert private.status_code == 200
    assert private.headers.get("ETag") is None
    assert "no-store" in private.headers.get("Cache-Control", "")


@pytest.mark.django_db
def test_tier68_curated_home_uses_a_single_image_query_and_a_bounded_statement_budget(tier68_catalog):
    cache.clear()
    client = APIClient()
    with CaptureQueriesContext(connection) as ctx:
        response = client.get("/api/v1/catalog/home-curated/")
    assert response.status_code == 200

    image_queries = [q for q in ctx.captured_queries if "catalog_listingimage" in q["sql"]]
    # Todas las colecciones editoriales comparten una única consulta de imágenes.
    assert len(image_queries) == 1
    statements = [
        q
        for q in ctx.captured_queries
        if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT", "ROLLBACK"))
    ]
    # Instalación recién creada: la primera petición paga el alta del estado de configuración
    # (una lectura anotada que no encuentra fila, el alta y su versión base) además del render.
    assert len(statements) <= 17

    # A partir de ahí el estado ya existe y la lectura en frío (caché vacía) baja a 16: Tier 79
    # resolvió estado + historial de versiones en una sola consulta.
    cache.clear()
    with CaptureQueriesContext(connection) as ctx_warm_boot:
        steady = client.get("/api/v1/catalog/home-curated/")
    assert steady.status_code == 200
    assert len(
        [
            q
            for q in ctx_warm_boot.captured_queries
            if not q["sql"].startswith(("SAVEPOINT", "RELEASE SAVEPOINT", "ROLLBACK"))
        ]
    ) <= 16

    payload = response.json()
    cards = [
        *(payload.get("featured_vehicles") or []),
        *(payload.get("latest_arrivals") or []),
        *(payload.get("premium_suvs") or []),
    ]
    assert cards
    # Las tarjetas siguen mostrando la galería real resuelta por la consulta única.
    assert any(len(card.get("gallery_preview_urls") or []) >= 2 for card in cards)
    assert all(card.get("primary_image") for card in cards)

    # Con la caché de portada caliente no se ejecuta ninguna consulta.
    cache.clear()
    client.get("/api/v1/catalog/home-curated/")
    with CaptureQueriesContext(connection) as warm_ctx:
        warm = client.get("/api/v1/catalog/home-curated/")
    assert warm.status_code == 200
    assert len(warm_ctx.captured_queries) == 0
