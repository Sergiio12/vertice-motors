"""Tier 62 — arranque de página en una sola petición y transiciones masivas del vendedor."""

import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.catalog.models import Brand, VehicleCategory, VehicleListing, get_catalog_cache_epoch
from apps.cms.models import FaqItem
from apps.platform_config.services import get_published_bundle


@pytest.fixture
def tier62_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    from apps.accounts.models import User

    seller = User.objects.create_user(
        email="seller62@verticemotors.es",
        password="SellerPassword62!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
        phone="+34600555666",
    )
    other_seller = User.objects.create_user(
        email="other62@verticemotors.es",
        password="OtherPassword62!Secure",
        full_name="Otro Vendedor",
        role_slug="user",
        email_verified=True,
    )

    v1 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=porsche,
        title="Porsche Macan GTS",
        slug="porsche-macan-gts-t62",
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
        moderation_notes="Nota interna confidencial.",
    )
    v2 = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=bmw,
        title="BMW X5 xDrive40d",
        slug="bmw-x5-xdrive40d-t62",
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
        moderation_notes="Otra nota interna.",
    )
    v_other = VehicleListing.objects.create(
        owner=other_seller,
        category=cat,
        brand=bmw,
        title="BMW Serie 4 Coupé ajeno",
        slug="bmw-serie-4-coupe-other-t62",
        model_name="Serie 4",
        year=2022,
        mileage_km=31000,
        power_cv=190,
        fuel_type="gasolina",
        transmission="automatico",
        province="Valencia",
        city="Valencia",
        price_eur=46900,
        status="published",
    )

    FaqItem.objects.create(
        question="¿Cómo se verifica el historial del vehículo?",
        answer="Validamos ITV, libro de mantenimiento y titularidad antes de publicar.",
        category="compras",
        display_order=1,
        is_visible=True,
    )
    FaqItem.objects.create(
        question="Pregunta retirada del sitio",
        answer="Este contenido no debe exponerse públicamente.",
        category="interno",
        display_order=99,
        is_visible=False,
    )

    get_published_bundle()
    return {
        "seller": seller,
        "other_seller": other_seller,
        "v1": v1,
        "v2": v2,
        "v_other": v_other,
    }


def _login_session_client(*, email: str, password: str) -> APIClient:
    client = APIClient(HTTP_USER_AGENT="Tier62Agent/1.0")
    res = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")
    assert res.status_code == 200, res.content
    return client


@pytest.mark.django_db
def test_tier62_home_curated_bootstraps_faqs_in_single_request(tier62_setup):
    client = APIClient(HTTP_USER_AGENT="Tier62Agent/1.0")
    cache.clear()
    get_published_bundle()

    res = client.get("/api/v1/catalog/home-curated/")
    assert res.status_code == 200
    body = res.json()
    assert "faqs" in body, "La portada debe hidratar las preguntas frecuentes en la misma respuesta"
    assert len(body["faqs"]) == 1
    assert body["faqs"][0]["question"].startswith("¿Cómo se verifica")
    assert "Validamos ITV" in body["faqs"][0]["answer"]
    assert all(faq["is_visible"] for faq in body["faqs"])

    # Segunda visita: todo servido desde caché (0 SQL) y con faqs incluidas.
    with CaptureQueriesContext(connection) as warm_ctx:
        warm_res = client.get("/api/v1/catalog/home-curated/")
    assert warm_res.status_code == 200
    assert warm_res.json()["faqs"] == body["faqs"]
    assert len(warm_ctx.captured_queries) == 0, (
        f"La portada en caliente debe resolverse sin SQL, hubo {len(warm_ctx.captured_queries)} consultas"
    )


@pytest.mark.django_db
def test_tier62_catalog_listing_bootstrap_includes_pulse_without_extra_sql(tier62_setup):
    client = APIClient(HTTP_USER_AGENT="Tier62Agent/1.0")
    cache.clear()
    get_published_bundle()

    pulse_res = client.get("/api/v1/catalog/pulse/")
    assert pulse_res.status_code == 200
    pulse_body = pulse_res.json()
    assert pulse_body["published_total"] == 3

    list_only = client.get("/api/v1/catalog/listings/?page_size=6")
    assert list_only.status_code == 200
    assert "pulse" not in list_only.json()

    cache.clear()
    get_published_bundle()
    with CaptureQueriesContext(connection) as plain_ctx:
        plain = client.get("/api/v1/catalog/listings/?page_size=6")
    assert plain.status_code == 200
    assert "pulse" not in plain.json()
    plain_queries = len(plain_ctx.captured_queries)

    cache.clear()
    get_published_bundle()
    client.get("/api/v1/catalog/pulse/")  # pulso templado

    with CaptureQueriesContext(connection) as combined_ctx:
        combined = client.get("/api/v1/catalog/listings/?page_size=6&include_pulse=1")
    assert combined.status_code == 200
    combined_body = combined.json()
    assert "results" in combined_body and "count" in combined_body
    assert combined_body["pulse"]["published_total"] == 3
    assert combined_body["pulse"]["categories_summary"], "El pulso debe traer el resumen por categoría"
    combined_queries = len(combined_ctx.captured_queries)

    assert combined_queries == plain_queries, (
        "Incluir el pulso no debe añadir SQL al listado: "
        f"{combined_queries} vs {plain_queries} consultas"
    )

    # En caliente, el listado con pulso se sirve íntegramente desde caché.
    with CaptureQueriesContext(connection) as warm_ctx:
        warm = client.get("/api/v1/catalog/listings/?page_size=6&include_pulse=1")
    assert warm.status_code == 200
    assert warm.json()["pulse"]["published_total"] == 3
    assert len(warm_ctx.captured_queries) == 0, (
        f"El catálogo con pulso en caliente debe ser 0 SQL, hubo {len(warm_ctx.captured_queries)}"
    )


@pytest.mark.django_db
def test_tier62_vehicle_detail_bootstraps_similar_in_single_request(tier62_setup):
    client = APIClient(HTTP_USER_AGENT="Tier62Agent/1.0")
    cache.clear()
    get_published_bundle()

    detail_res = client.get("/api/v1/catalog/listings/porsche-macan-gts-t62/")
    assert detail_res.status_code == 200
    detail_body = detail_res.json()
    assert detail_body["slug"] == "porsche-macan-gts-t62"
    assert "similar" in detail_body, "La ficha debe entregar los afines en la misma respuesta"
    similar_slugs = [item["slug"] for item in detail_body["similar"]["results"]]
    assert "bmw-serie-4-coupe-other-t62" in similar_slugs or "bmw-x5-xdrive40d-t62" in similar_slugs
    assert all(item["comparison_delta"]["delta_badge_es"] for item in detail_body["similar"]["results"])

    # El endpoint dedicado mantiene exactamente el mismo contenido agregado.
    standalone = client.get("/api/v1/catalog/listings/porsche-macan-gts-t62/similar/")
    assert standalone.status_code == 200
    assert [i["slug"] for i in standalone.json()["results"]] == similar_slugs

    with CaptureQueriesContext(connection) as warm_ctx:
        warm = client.get("/api/v1/catalog/listings/porsche-macan-gts-t62/")
    assert warm.status_code == 200
    assert len(warm.json()["similar"]["results"]) == len(similar_slugs)
    assert len(warm_ctx.captured_queries) == 0, (
        f"La ficha con afines en caliente debe ser 0 SQL, hubo {len(warm_ctx.captured_queries)}"
    )


@pytest.mark.django_db
def test_tier62_seller_bulk_transition_only_touches_own_listings(tier62_setup):
    v1 = tier62_setup["v1"]
    v2 = tier62_setup["v2"]
    v_other = tier62_setup["v_other"]

    seller_client = _login_session_client(
        email="seller62@verticemotors.es",
        password="SellerPassword62!Secure",
    )
    epoch_before = get_catalog_cache_epoch()

    pause_res = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {
            "public_ids": [str(v1.public_id), str(v2.public_id), str(v_other.public_id)],
            "action": "pause",
            "notes": "Pausa temporal mientras se renueva el reportaje fotográfico.",
        },
        format="json",
    )
    assert pause_res.status_code == 200, pause_res.content
    pause_body = pause_res.json()
    assert pause_body["action"] == "pause"
    assert pause_body["processed_count"] == 2
    assert pause_body["skipped_count"] == 1
    assert pause_body["statuses"][str(v1.public_id)] == "paused"
    assert pause_body["statuses"][str(v2.public_id)] == "paused"

    v1.refresh_from_db()
    v2.refresh_from_db()
    v_other.refresh_from_db()
    assert v1.status == "paused"
    assert v2.status == "paused"
    assert v_other.status == "published", "Un vendedor nunca puede alterar anuncios ajenos"
    assert get_catalog_cache_epoch() != epoch_before, "La acción masiva debe invalidar la caché del catálogo"

    resume_res = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [str(v1.public_id)], "action": "resume"},
        format="json",
    )
    assert resume_res.status_code == 200, resume_res.content
    assert resume_res.json()["processed_count"] == 1
    v1.refresh_from_db()
    assert v1.status in ("published", "pending_moderation")
    assert v1.status != "paused"

    audits = AuditLog.objects.filter(action="seller_bulk_listing_pause")
    assert audits.exists(), "La transición masiva debe quedar registrada en la cadena de auditoría"
    assert "pause" in audits.first().summary


@pytest.mark.django_db
def test_tier62_seller_bulk_transition_validation_and_authorization(tier62_setup):
    v1 = tier62_setup["v1"]
    v_other = tier62_setup["v_other"]

    anon = APIClient(HTTP_USER_AGENT="Tier62Anon/1.0")
    anon_res = anon.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [str(v1.public_id)], "action": "pause"},
        format="json",
    )
    assert anon_res.status_code in (401, 403)

    seller_client = _login_session_client(
        email="seller62@verticemotors.es",
        password="SellerPassword62!Secure",
    )

    bad_action = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [str(v1.public_id)], "action": "publish_everything"},
        format="json",
    )
    assert bad_action.status_code == 400
    assert bad_action.json()["error"]["code"] == "invalid_bulk_action"

    empty_selection = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [], "action": "pause"},
        format="json",
    )
    assert empty_selection.status_code == 400
    assert empty_selection.json()["error"]["code"] == "invalid_bulk_selection"

    too_many = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [f"00000000-0000-0000-0000-{i:012d}" for i in range(51)], "action": "pause"},
        format="json",
    )
    assert too_many.status_code == 400

    foreign_only = seller_client.post(
        "/api/v1/seller/listings/bulk-transition/",
        {"public_ids": [str(v_other.public_id)], "action": "pause"},
        format="json",
    )
    assert foreign_only.status_code == 200
    assert foreign_only.json()["processed_count"] == 0
    assert foreign_only.json()["skipped_count"] == 1
    v_other.refresh_from_db()
    assert v_other.status == "published"

    assert AuditLog.objects.filter(action="seller_bulk_transition_blocked").exists()
