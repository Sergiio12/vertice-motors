"""Tier 67 — Publicación en 1 clic de anuncios completos y carrusel de portada sin re-render de tarjetas."""

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Brand, ListingImage, VehicleCategory, VehicleListing
from apps.notifications.models import InAppNotification
from apps.platform_config.services import get_published_bundle
from tests.conftest import login_api_client

GOOD_DESCRIPTION = (
    "Unidad nacional con libro de mantenimiento sellado, neumáticos al día y garantía de fábrica restante."
)


@pytest.fixture
def tier67_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})

    admin = User.objects.create_user(
        email="admin67@verticemotors.es",
        password="AdminPassword67!Secure",
        full_name="Ana Administradora",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
        phone="+34600111444",
    )
    seller = User.objects.create_user(
        email="seller67@verticemotors.es",
        password="SellerPassword67!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
    )

    base = dict(
        owner=seller,
        category=cat,
        brand=porsche,
        model_name="Macan GTS",
        year=2023,
        mileage_km=18400,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="pending_moderation",
    )

    def make(slug: str, *, price: int, description: str, photos: int) -> VehicleListing:
        listing = VehicleListing.objects.create(
            title=f"Porsche Macan GTS {slug}", slug=slug, price_eur=price, description=description, **base
        )
        for idx in range(photos):
            ListingImage.objects.create(
                listing=listing,
                image_url=f"/media/vehicles/{slug}-{idx}.jpg",
                alt_text=listing.title,
                display_order=idx,
            )
        return listing

    ready_a = make("ready-a-t67", price=92000, description=GOOD_DESCRIPTION, photos=2)
    ready_b = make("ready-b-t67", price=88000, description=GOOD_DESCRIPTION, photos=1)
    no_photos = make("no-photos-t67", price=91000, description=GOOD_DESCRIPTION, photos=0)
    short_desc = make("short-desc-t67", price=90000, description="Breve.", photos=2)
    anomalous = make("anomalous-t67", price=1200000, description=GOOD_DESCRIPTION, photos=3)

    get_published_bundle()
    return {
        "admin": admin,
        "seller": seller,
        "ready": [ready_a, ready_b],
        "blocked": [no_photos, short_desc, anomalous],
    }


@pytest.mark.django_db
def test_tier67_approve_ready_publishes_only_complete_listings(tier67_setup):
    admin_client = login_api_client(tier67_setup["admin"], "AdminPassword67!Secure", complete_mfa=True)

    queue = admin_client.get("/api/v1/admin/moderation/listings/?status=pending_moderation")
    assert queue.status_code == 200
    ready_from_api = [
        row["public_id"]
        for row in queue.json()["results"]
        if row["moderation_readiness_es"] == "Listo para publicar"
        and not bool((row.get("price_triage") or {}).get("is_anomalous"))
    ]
    assert len(ready_from_api) == 2

    res = admin_client.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["processed_count"] == 2
    assert body["skipped_count"] == 3
    assert body["pending_remaining"] == 3
    assert sorted(body["processed_ids"]) == sorted(ready_from_api)

    for listing in tier67_setup["ready"]:
        listing.refresh_from_db()
        assert listing.status == "published"
        assert listing.published_at is not None
    for listing in tier67_setup["blocked"]:
        listing.refresh_from_db()
        assert listing.status == "pending_moderation"

    assert AuditLog.objects.filter(action="admin_listings_approved_ready").exists()
    # El vendedor recibe su aviso de publicación (uno por anuncio).
    seller = tier67_setup["seller"]
    assert InAppNotification.objects.filter(recipient=seller).count() == 2

    # Segunda pasada: nada nuevo que publicar y sin auditoría duplicada.
    again = admin_client.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json")
    assert again.status_code == 200
    assert again.json()["processed_count"] == 0
    assert AuditLog.objects.filter(action="admin_listings_approved_ready").count() == 1


@pytest.mark.django_db
def test_tier67_approve_ready_requires_admin_permissions(tier67_setup):
    seller_client = login_api_client(tier67_setup["seller"], "SellerPassword67!Secure")
    res = seller_client.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json")
    assert res.status_code in (401, 403)

    anon = APIClient()
    assert anon.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json").status_code in (
        401,
        403,
    )
    # Nada se ha publicado con las peticiones denegadas.
    assert VehicleListing.objects.filter(status="pending_moderation").count() == 5
    assert VehicleListing.objects.filter(status="published").count() == 0


@pytest.mark.django_db
def test_tier67_approve_ready_is_a_single_atomic_operation(tier67_setup):
    """Una sola llamada del administrador resuelve toda la cola completa."""
    admin_client = login_api_client(tier67_setup["admin"], "AdminPassword67!Secure", complete_mfa=True)
    cache.clear()
    get_published_bundle()

    with CaptureQueriesContext(connection) as ctx:
        res = admin_client.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json")
    assert res.status_code == 200
    assert res.json()["processed_count"] == 2
    # Acotado: middleware + cola + transiciones + auditoría, sin una petición por anuncio.
    assert len(ctx.captured_queries) <= 60, f"Demasiadas consultas: {len(ctx.captured_queries)}"


@pytest.mark.django_db
def test_tier67_triage_ready_count_only_counts_the_pending_queue(tier67_setup):
    """El contador del botón debe reflejar exactamente lo que publicará el endpoint en 1 clic."""
    ready_a = tier67_setup["ready"][0]
    # Dos anuncios ya publicados y completos: no deben inflar el contador del triaje.
    for idx in range(2):
        published = VehicleListing.objects.create(
            owner=ready_a.owner,
            category=ready_a.category,
            brand=ready_a.brand,
            title=f"Porsche Macan GTS publicado {idx}",
            slug=f"published-complete-t67-{idx}",
            model_name="Macan GTS",
            year=2023,
            mileage_km=18400,
            power_cv=440,
            fuel_type="gasolina",
            transmission="automatico",
            province="Madrid",
            city="Madrid",
            price_eur=90000 + idx,
            description=GOOD_DESCRIPTION,
            status="published",
        )
        ListingImage.objects.create(
            listing=published, image_url=f"/media/vehicles/pub-{idx}.jpg", alt_text=published.title, display_order=0
        )

    admin_client = login_api_client(
        tier67_setup["admin"], "AdminPassword67!Secure", complete_mfa=True
    )
    queue_res = admin_client.get("/api/v1/admin/moderation/listings/")
    assert queue_res.status_code == 200
    triage = queue_res.json()["triage_summary"]
    assert triage["ready_to_publish_count"] == 2
    assert triage["visible_count"] == 7  # 5 pendientes + 2 publicados

    approve_res = admin_client.post("/api/v1/admin/moderation/listings/approve-ready/", {}, format="json")
    assert approve_res.status_code == 200
    body = approve_res.json()
    assert body["processed_count"] == triage["ready_to_publish_count"]
    assert body["skipped_count"] == 3

    after_triage = admin_client.get("/api/v1/admin/moderation/listings/").json()["triage_summary"]
    assert after_triage["ready_to_publish_count"] == 0
