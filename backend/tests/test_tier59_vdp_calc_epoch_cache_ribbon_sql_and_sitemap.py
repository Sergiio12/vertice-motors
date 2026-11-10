"""
Tier 59 TDD Suite:
1. 0-SQL warm epoch caches + AES-256-GCM encrypted-column deferral across VDP calculators & slots:
   - GET  /api/v1/catalog/listings/<slug>/available-slots/ (invalidated immediately on ViewingAppointment create)
   - POST /api/v1/catalog/listings/<slug>/ownership-cost/
   - POST /api/v1/catalog/listings/<slug>/residual-value/
   - POST /api/v1/catalog/listings/<slug>/cash-vs-financing/
   - POST /api/v1/catalog/listings/<slug>/safe-dossier/
2. PublicListingDetailView encrypted-column deferral (owner.mfa_secret, owner.phone, moderation_notes omitted on anon GET)
   + 0-SQL warm seller public stats cache across different listings of the same owner.
3. Cold AdminStatusRibbonView SQL collapse (<= 2 SQL queries cold: 1 combined global scalar-subquery SELECT + 1 per-admin unread notification COUNT).
4. sitemap.xml 0-SQL warm cache + 0 AES-256-GCM body_markdown / moderation_notes column fetches on cold build, invalidated on PublicPage update.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    SellerContactRequest,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.cms.models import PublicPage
from apps.platform_config.services import get_published_bundle, get_published_section


def _seed_roles() -> None:
    RoleDefinition.objects.get_or_create(
        slug="admin",
        defaults={"name": "Administrador", "is_system": True, "permissions": ["*"]},
    )
    RoleDefinition.objects.get_or_create(
        slug="user",
        defaults={"name": "Usuario", "is_system": True, "permissions": []},
    )


@pytest.mark.django_db
def test_vdp_calculators_and_slots_zero_sql_warm_and_defer_encrypted_fields():
    cache.clear()
    _seed_roles()
    get_published_bundle()
    get_published_section("regional")

    cat, _ = VehicleCategory.objects.get_or_create(
        slug="coches",
        defaults={"name": "Coches", "is_active": True},
    )
    brand, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "DE", "is_active": True},
    )
    brand.categories.add(cat)

    seller = User.objects.create_user(
        email="seller.t59@verticemotors.es",
        password="PasswordSegura!2026A",
        full_name="Seller T59",
        role_slug="user",
        account_status="active",
        email_verified=True,
        phone="600999111",
        mfa_secret="JBSWY3DPEHPK3PXP",
    )
    listing_a = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        slug="porsche-taycan-gts-t59",
        title="Porsche Taycan GTS T59",
        model_name="Taycan GTS",
        year=2024,
        price_eur=112000,
        mileage_km=8500,
        power_cv=598,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Taycan GTS nacional con batería Performance Plus.",
        moderation_notes="Nota cifrada interna A.",
        status="published",
    )
    listing_b = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        slug="porsche-macan-4-t59",
        title="Porsche Macan 4 Electric T59",
        model_name="Macan 4",
        year=2025,
        price_eur=89500,
        mileage_km=3100,
        power_cv=408,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Macan eléctrico impecable.",
        moderation_notes="Nota cifrada interna B.",
        status="published",
    )

    anon = APIClient()

    # 1. Cold VDP detail must defer owner.mfa_secret, owner.phone, and moderation_notes for anonymous visitors
    with CaptureQueriesContext(connection) as vdp_a_ctx:
        res_a = anon.get(f"/api/v1/catalog/listings/{listing_a.slug}/")
        assert res_a.status_code == 200
    for q in vdp_a_ctx.captured_queries:
        sql = q["sql"]
        if '"catalog_vehiclelisting"' in sql and " FROM " in sql:
            select_clause = sql.split(" FROM ", 1)[0]
            assert '"moderation_notes"' not in select_clause
            assert '"mfa_secret"' not in select_clause
            assert '"phone"' not in select_clause

    # Second listing by SAME seller -> seller public stats must hit warm epoch cache (0 SellerContactRequest queries)
    with CaptureQueriesContext(connection) as vdp_b_ctx:
        res_b = anon.get(f"/api/v1/catalog/listings/{listing_b.slug}/")
        assert res_b.status_code == 200
    assert not any(
        '"catalog_sellercontactrequest"' in q["sql"] for q in vdp_b_ctx.captured_queries
    ), f"Expected 0 seller inquiry stats queries on second listing of same owner, got: {[q['sql'] for q in vdp_b_ctx.captured_queries]}"

    # 2. Cold + Warm 0-SQL checks across available-slots and POST VDP calculators
    slots_url = f"/api/v1/catalog/listings/{listing_a.slug}/available-slots/"
    post_endpoints = [
        (f"/api/v1/catalog/listings/{listing_a.slug}/ownership-cost/", {"annual_km": 15000}),
        (f"/api/v1/catalog/listings/{listing_a.slug}/residual-value/", {"annual_km": 15000, "horizon_years": 5}),
        (
            f"/api/v1/catalog/listings/{listing_a.slug}/cash-vs-financing/",
            {"region": "Madrid", "down_payment_pct": 20, "months": 60},
        ),
        (
            f"/api/v1/catalog/listings/{listing_a.slug}/dossier/",
            {"region": "Madrid", "down_payment_pct": 20, "months": 60},
        ),
    ]

    assert anon.get(slots_url).status_code == 200
    for url, body in post_endpoints:
        with CaptureQueriesContext(connection) as cold_calc_ctx:
            r = anon.post(url, body, format="json")
            assert r.status_code == 200
        for q in cold_calc_ctx.captured_queries:
            sql = q["sql"]
            if '"catalog_vehiclelisting"' in sql and " FROM " in sql:
                select_clause = sql.split(" FROM ", 1)[0]
                assert '"catalog_vehiclelisting"."description"' not in select_clause
                assert '"moderation_notes"' not in select_clause
                assert '"mfa_secret"' not in select_clause

    # Warm calls -> 0 SQL queries!
    with CaptureQueriesContext(connection) as warm_slots_ctx:
        warm_slots_res = anon.get(slots_url)
        assert warm_slots_res.status_code == 200
    assert len(warm_slots_ctx.captured_queries) == 0
    first_slot_dt = warm_slots_res.json()["slots"][0]["datetime_local"]

    for url, body in post_endpoints:
        with CaptureQueriesContext(connection) as warm_calc_ctx:
            wr = anon.post(url, body, format="json")
            assert wr.status_code == 200
        assert len(warm_calc_ctx.captured_queries) == 0, f"Expected 0 warm SQL on {url}"

    # Creating a ViewingAppointment on first_slot_dt must immediately invalidate available-slots cache!
    ViewingAppointment.objects.create(
        listing=listing_a,
        requester_name="Comprador Puntual",
        requester_email="puntual@cliente.es",
        requester_phone="+34 611000222",
        scheduled_for=timezone.make_aware(timezone.datetime.fromisoformat(first_slot_dt))
        if timezone.is_naive(timezone.datetime.fromisoformat(first_slot_dt))
        else timezone.datetime.fromisoformat(first_slot_dt),
        appointment_kind="visita_presencial",
        status="pending",
    )
    refreshed_slots = [s["datetime_local"] for s in anon.get(slots_url).json()["slots"]]
    assert first_slot_dt not in refreshed_slots


@pytest.mark.django_db
def test_admin_ribbon_cold_sql_collapse_and_sitemap_zero_decrypt_epoch_cache():
    cache.clear()
    _seed_roles()
    get_published_bundle()

    admin_user = User.objects.create_user(
        email="admin.t59@verticemotors.es",
        password="AdminStrong!2026T59",
        full_name="Admin T59",
        role_slug="admin",
        account_status="active",
        email_verified=True,
        is_staff=True,
        mfa_enabled=True,
        mfa_secret="JBSWY3DPEHPK3PXP",
    )
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    brand, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "country_origin": "DE", "is_active": True})
    brand.categories.add(cat)

    pending_car = VehicleListing.objects.create(
        owner=admin_user,
        category=cat,
        brand=brand,
        slug="bmw-m4-pending-t59",
        title="BMW M4 Competition",
        model_name="M4",
        year=2024,
        price_eur=98000,
        mileage_km=7000,
        power_cv=510,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Pendiente.",
        status="pending_moderation",
    )
    pub_car = VehicleListing.objects.create(
        owner=admin_user,
        category=cat,
        brand=brand,
        slug="bmw-i4-pub-t59",
        title="BMW i4 M50",
        model_name="i4 M50",
        year=2024,
        price_eur=64000,
        mileage_km=11000,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Publicado.",
        moderation_notes="Nota secreta.",
        status="published",
    )
    SellerContactRequest.objects.create(
        listing=pub_car,
        sender_name="Cliente",
        sender_email="c@ejemplo.es",
        message="Consulta",
        status="new",
    )
    ListingAbuseReport.objects.create(
        listing=pub_car,
        reason="precio_enganoso",
        details="Prueba",
        status="open",
    )
    ValuationReviewRequest.objects.create(
        requester_name="Propietario",
        requester_email="p@ejemplo.es",
        category_slug="coches",
        brand_name="BMW",
        brand_slug="bmw",
        model_name="X5",
        year=2022,
        mileage_km=40000,
        power_cv=340,
        fuel_type="hibrido",
        transmission="automatico",
        estimated_min_eur=55000,
        estimated_ideal_eur=59000,
        estimated_max_eur=63000,
        status="pending",
    )
    ViewingAppointment.objects.create(
        listing=pub_car,
        requester_name="Visitante",
        requester_email="v@ejemplo.es",
        scheduled_for=timezone.now() + timedelta(days=2),
        appointment_kind="visita_presencial",
        status="pending",
    )
    page_obj = PublicPage.objects.create(
        slug="guia-compra-t59",
        title="Guía T59",
        body_markdown="# Contenido cifrado largo",
        is_published=True,
        is_indexable=True,
    )

    # Force cold ribbon cache while keeping published config bundle warm
    cache.delete("vertice:admin_ribbon_global:v1")
    get_published_bundle()

    client = APIClient()
    client.force_authenticate(user=admin_user)
    s = client.session
    s["vm_mfa_verified"] = True
    s.save()

    with CaptureQueriesContext(connection) as cold_ribbon_ctx:
        rib_res = client.get("/api/v1/admin/status-ribbon/")
        assert rib_res.status_code == 200
    fn = rib_res.json()["functional"]
    assert fn["pending_requests"] == 1
    assert fn["published_listings"] == 1
    assert fn["pending_valuations"] == 1
    assert fn["open_reports"] == 1
    assert fn["unread_inquiries"] == 1
    assert fn["pending_appointments"] == 1
    # Cold ribbon should run at most 2 SQL queries (1 combined scalar-subquery SELECT + 1 per-admin notification COUNT)
    assert len(cold_ribbon_ctx.captured_queries) <= 2, (
        f"Expected <= 2 SQL queries on cold AdminStatusRibbonView, got {len(cold_ribbon_ctx.captured_queries)}: "
        f"{[q['sql'] for q in cold_ribbon_ctx.captured_queries]}"
    )

    # Sitemap cold: 0 encrypted body_markdown or moderation_notes column fetches; warm: 0 SQL queries
    anon = APIClient()
    cache.delete_many([k for k in ["vertice:sitemap_xml:v1"]])
    with CaptureQueriesContext(connection) as cold_map_ctx:
        sm_res = anon.get("/sitemap.xml")
        assert sm_res.status_code == 200
        xml_body = sm_res.content.decode("utf-8")
        assert "/p/guia-compra-t59" in xml_body
        assert f"/vehiculo/{pub_car.slug}" in xml_body
        assert pending_car.slug not in xml_body
    for q in cold_map_ctx.captured_queries:
        sql = q["sql"]
        if " FROM " in sql:
            sel = sql.split(" FROM ", 1)[0]
            assert '"body_markdown"' not in sel
            assert '"moderation_notes"' not in sel

    with CaptureQueriesContext(connection) as warm_map_ctx:
        sm_warm = anon.get("/sitemap.xml")
        assert sm_warm.status_code == 200
    assert len(warm_map_ctx.captured_queries) == 0

    # Unpublishing page_obj must immediately drop it from /sitemap.xml
    page_obj.is_published = False
    page_obj.save(update_fields=["is_published"])
    sm_after = anon.get("/sitemap.xml").content.decode("utf-8")
    assert "/p/guia-compra-t59" not in sm_after
