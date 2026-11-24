"""Tier 63 — arranque unificado de configuración/metadatos, panel del vendedor en una petición y rebaja masiva."""

from datetime import timedelta

import pyotp
import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import (
    Brand,
    Favorite,
    ListingPriceHistory,
    SellerContactRequest,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import SavedSearchAlert
from apps.platform_config.services import get_published_bundle


@pytest.fixture
def tier63_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    seller_secret = pyotp.random_base32()
    seller = User.objects.create_user(
        email="seller63@verticemotors.es",
        password="SellerPassword63!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
        mfa_secret=seller_secret,
        phone="+34600777888",
    )
    buyer = User.objects.create_user(
        email="buyer63@verticemotors.es",
        password="BuyerPassword63!Secure",
        full_name="Lucia Compradora",
        role_slug="user",
        email_verified=True,
    )

    v1 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=porsche,
        title="Porsche Macan GTS",
        slug="porsche-macan-gts-t63",
        model_name="Macan GTS",
        year=2023,
        mileage_km=18400,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        price_eur=89900,
        status="published",
        description="Unidad con mantenimiento oficial al día.",
    )
    v2 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=bmw,
        title="BMW X5 xDrive40d",
        slug="bmw-x5-xdrive40d-t63",
        model_name="X5 xDrive40d",
        year=2023,
        mileage_km=26500,
        power_cv=340,
        fuel_type="diesel",
        transmission="automatico",
        province="Barcelona",
        city="Barcelona",
        price_eur=74900,
        status="published",
        description="Unidad nacional con garantía de fábrica restante.",
    )
    v3 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=porsche,
        title="Porsche Taycan GTS",
        slug="porsche-taycan-gts-t63",
        model_name="Taycan GTS",
        year=2024,
        mileage_km=9200,
        power_cv=598,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        price_eur=139500,
        status="published",
        description="Deportivo eléctrico con historial verificado.",
    )

    Favorite.objects.create(user=buyer, listing=v1)
    SellerContactRequest.objects.create(
        listing=v1,
        sender_user=buyer,
        sender_name="Lucia Compradora",
        sender_email=buyer.email,
        topic="Disponibilidad",
        message="¿Sigue disponible el Macan?",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=v2,
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
        status="pending",
    )
    ValuationReviewRequest.objects.create(
        requester_user=seller,
        requester_name="Marta Vendedora",
        requester_email=seller.email,
        category_slug="coches",
        brand_slug="porsche",
        model_name="Macan GTS",
        year=2023,
        mileage_km=18400,
        fuel_type="gasolina",
        transmission="automatico",
        status="pending",
        estimated_min_eur=81000,
        estimated_ideal_eur=87000,
        estimated_max_eur=93000,
    )
    SavedSearchAlert.objects.create(
        user=buyer,
        name="Macan GTS hasta 90.000 €",
        brand_slug="porsche",
        max_price=90000,
        is_active=True,
    )

    get_published_bundle()
    return {"seller": seller, "buyer": buyer, "v1": v1, "v2": v2, "v3": v3}


def _login_session_client(*, email: str, password: str) -> APIClient:
    client = APIClient(HTTP_USER_AGENT="Tier63Agent/1.0")
    res = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")
    assert res.status_code == 200, res.content
    return client


@pytest.mark.django_db
def test_tier63_public_config_can_bootstrap_catalog_metadata_in_one_request(tier63_setup):
    client = APIClient(HTTP_USER_AGENT="Tier63Agent/1.0")
    cache.clear()
    get_published_bundle()

    plain = client.get("/api/v1/config/public/")
    assert plain.status_code == 200
    assert "catalog_metadata" not in plain.json()

    cache.clear()
    get_published_bundle()
    combined = client.get("/api/v1/config/public/?include_catalog_metadata=1")
    assert combined.status_code == 200
    body = combined.json()
    assert body["sections"]["visual_identity"]["brand_name"]
    metadata = body["catalog_metadata"]
    assert {b["slug"] for b in metadata["brands"]} >= {"porsche", "bmw"}
    assert any(c["slug"] == "coches" for c in metadata["categories"])
    assert isinstance(metadata["dynamicAttributes"], list)

    # En caliente: configuración + metadatos sin ninguna consulta SQL adicional.
    with CaptureQueriesContext(connection) as warm_ctx:
        warm = client.get("/api/v1/config/public/?include_catalog_metadata=1")
    assert warm.status_code == 200
    assert len(warm.json()["catalog_metadata"]["brands"]) == len(metadata["brands"])
    assert len(warm_ctx.captured_queries) == 0, (
        f"El arranque combinado en caliente debe ser 0 SQL, hubo {len(warm_ctx.captured_queries)}"
    )

    # El ETag depende solo de la configuración: los cambios de stock no invalidan la caché del cliente.
    etag = combined["ETag"]
    listed_catalogue = client.get("/api/v1/config/public/?include_catalog_metadata=1")
    assert listed_catalogue["ETag"] == etag
    not_modified = client.get(
        "/api/v1/config/public/?include_catalog_metadata=1",
        HTTP_IF_NONE_MATCH=etag,
    )
    assert not_modified.status_code == 304


@pytest.mark.django_db
def test_tier63_seller_listings_can_bootstrap_summary_and_valuations_in_one_request(tier63_setup):
    seller_client = _login_session_client(
        email="seller63@verticemotors.es",
        password="SellerPassword63!Secure",
    )
    get_published_bundle()

    plain = seller_client.get("/api/v1/seller/listings/")
    assert plain.status_code == 200
    plain_body = plain.json()
    assert "summary" not in plain_body
    assert "valuations" not in plain_body
    assert len(plain_body["results"]) == 3

    bundled = seller_client.get("/api/v1/seller/listings/?include_summary=1")
    assert bundled.status_code == 200
    body = bundled.json()
    assert len(body["results"]) == 3
    summary = body["summary"]
    assert summary["published_count"] == 3
    assert summary["favorites_received_count"] == 1
    assert summary["unanswered_inquiries_count"] == 1
    assert summary["pending_appointments_count"] == 1
    assert isinstance(summary["action_tips_es"], list) and summary["action_tips_es"]
    assert len(body["valuations"]) == 1
    assert body["valuations"][0]["estimated_ideal_eur"] == 87000

    # El endpoint dedicado sigue devolviendo exactamente el mismo resumen.
    standalone = seller_client.get("/api/v1/seller/dashboard-summary/")
    assert standalone.status_code == 200
    assert standalone.json()["published_count"] == summary["published_count"]
    assert standalone.json()["favorites_received_count"] == summary["favorites_received_count"]

    valuations_standalone = seller_client.get("/api/v1/valuations/mine/")
    assert valuations_standalone.status_code == 200
    assert len(valuations_standalone.json()["results"]) == len(body["valuations"])

    # El listado unificado no debe introducir N+1: como máximo 3 consultas más que el listado simple.
    with CaptureQueriesContext(connection) as plain_ctx:
        seller_client.get("/api/v1/seller/listings/")
    with CaptureQueriesContext(connection) as bundled_ctx:
        seller_client.get("/api/v1/seller/listings/?include_summary=1")
    delta = len(bundled_ctx.captured_queries) - len(plain_ctx.captured_queries)
    assert delta <= 3, f"El bootstrap del vendedor añadió {delta} consultas (máximo 3)"


@pytest.mark.django_db
def test_tier63_seller_bulk_reprice_applies_discount_and_records_price_history(tier63_setup):
    v1 = tier63_setup["v1"]
    v2 = tier63_setup["v2"]
    v3 = tier63_setup["v3"]
    v1_price, v2_price, v3_price = v1.price_eur, v2.price_eur, v3.price_eur

    seller_client = _login_session_client(
        email="seller63@verticemotors.es",
        password="SellerPassword63!Secure",
    )
    get_published_bundle()

    res = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {
            "public_ids": [str(v1.public_id), str(v2.public_id)],
            "action": "reprice",
            "discount_pct": 5,
        },
        format="json",
    )
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["action"] == "reprice"
    assert body["discount_pct"] == 5
    assert body["processed_count"] == 2
    assert body["skipped_count"] == 0

    v1.refresh_from_db()
    v2.refresh_from_db()
    v3.refresh_from_db()
    expected_v1 = int(round((v1_price * 0.95) / 100.0) * 100)
    expected_v2 = int(round((v2_price * 0.95) / 100.0) * 100)
    assert v1.price_eur == expected_v1
    assert v2.price_eur == expected_v2
    assert v3.price_eur == v3_price, "Los anuncios no seleccionados conservan su precio"

    history = ListingPriceHistory.objects.filter(listing=v1).order_by("-id").first()
    assert history is not None
    assert history.previous_price_eur == v1_price
    assert history.new_price_eur == expected_v1
    assert history.changed_by_id == tier63_setup["seller"].pk

    audit = AuditLog.objects.filter(action="seller_bulk_listing_reprice_5pct").first()
    assert audit is not None
    assert "5 %" in audit.summary


@pytest.mark.django_db
def test_tier63_seller_bulk_reprice_validates_discount_and_ownership(tier63_setup):
    buyer = tier63_setup["buyer"]
    v1 = tier63_setup["v1"]

    seller_client = _login_session_client(
        email="seller63@verticemotors.es",
        password="SellerPassword63!Secure",
    )

    for bad_pct in (0, 16, -5):
        res = seller_client.post(
            "/api/v1/seller/listings/bulk-transition/",
            {"public_ids": [str(v1.public_id)], "action": "reprice", "discount_pct": bad_pct},
            format="json",
        )
        assert res.status_code == 400, f"discount_pct={bad_pct} debe rechazarse"
        assert res.json()["error"]["code"] == "invalid_discount_pct"

    original = v1.price_eur
    before = ListingPriceHistory.objects.filter(listing=v1).count()

    # El comprador no puede rebajar anuncios ajenos.
    buyer_client = _login_session_client(
        email="buyer63@verticemotors.es",
        password="BuyerPassword63!Secure",
    )
    foreign = buyer_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [str(v1.public_id)], "action": "reprice", "discount_pct": 5},
        format="json",
    )
    assert foreign.status_code == 200
    assert foreign.json()["processed_count"] == 0
    assert foreign.json()["skipped_count"] == 1

    v1.refresh_from_db()
    assert v1.price_eur == original
    assert ListingPriceHistory.objects.filter(listing=v1).count() == before
    assert buyer.pk != v1.owner_id
