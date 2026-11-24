import pytest
from django.core.cache import cache
from django.db import connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from apps.accounts.models import User, UserSession
from apps.audit.models import AuditLog
from apps.audit.services import record_audit_event, verify_audit_chain_integrity
from apps.catalog.models import (
    Brand,
    ListingPriceHistory,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
)
from apps.notifications.models import InAppNotification
from apps.platform_config.services import get_published_bundle


@pytest.fixture
def tier60_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})
    audi, _ = Brand.objects.get_or_create(slug="audi", defaults={"name": "Audi", "is_active": True})
    bmw, _ = Brand.objects.get_or_create(slug="bmw", defaults={"name": "BMW", "is_active": True})

    seller = User.objects.create_user(
        email="seller60@verticemotors.es",
        password="SellerPassword60!Secure",
        full_name="Carlos Vendedor",
        role_slug="user",
        email_verified=True,
        mfa_secret="JBSWY3DPEHPK3PXP",
        phone="+34600998877",
    )
    admin = User.objects.create_user(
        email="admin60@verticemotors.es",
        password="AdminPassword60!Secure",
        full_name="Elena Admin",
        role_slug="admin",
        email_verified=True,
        mfa_enabled=True,
        mfa_secret="JBSWY3DPEHPK3PXQ",
    )

    listings = []
    for slug, brand, model, price in [
        ("porsche-911-t60", porsche, "911 Carrera", 129000),
        ("audi-rs6-t60", audi, "RS6 Avant", 124500),
        ("bmw-m3-t60", bmw, "M3 Touring", 108900),
    ]:
        v = VehicleListing.objects.create(
            owner=seller,
            category=cat,
            brand=brand,
            title=f"{brand.name} {model}",
            slug=slug,
            model_name=model,
            year=2024,
            mileage_km=9500,
            power_cv=510,
            fuel_type="gasolina",
            transmission="automatico",
            province="Madrid",
            city="Madrid",
            price_eur=price,
            status="published",
            description="Unidad nacional con libro oficial completo y estado impecable.",
            moderation_notes="Nota interna de moderación confidencial.",
        )
        ListingPriceHistory.objects.create(
            listing=v,
            previous_price_eur=price + 4000,
            new_price_eur=price,
        )
        listings.append(v)

    get_published_bundle()
    return {"seller": seller, "admin": admin, "listings": listings}


@pytest.mark.django_db
def test_tier60_compare_view_eliminates_price_history_n_plus_1_defers_secrets_and_caches_warm(tier60_setup):
    client = APIClient()
    slugs = [v.slug for v in tier60_setup["listings"]]

    cache.clear()
    get_published_bundle()

    with CaptureQueriesContext(connection) as cold_ctx:
        res_cold = client.post(
            "/api/v1/catalog/compare/",
            {"slugs": slugs, "region": "Madrid", "annual_km": 15000, "horizon_years": 5, "priority_profile": "balanced"},
            format="json",
        )
    assert res_cold.status_code == 200
    body_cold = res_cold.json()
    assert len(body_cold["vehicles"]) == 3
    assert body_cold["vehicles"][0]["price_evolution_summary"]["has_history"] is True

    # Must batch price_history in prefetch (<= 6 queries total instead of N+1) and defer moderation_notes + mfa_secret
    assert len(cold_ctx.captured_queries) <= 6, (
        f"Expected <= 6 cold SQL queries in PublicVehicleCompareView, got {len(cold_ctx.captured_queries)}"
    )
    joined_sql = "\n".join(q["sql"] for q in cold_ctx.captured_queries)
    assert '"catalog_vehiclelisting"."moderation_notes"' not in joined_sql
    assert '"accounts_user"."mfa_secret"' not in joined_sql

    # Warm anonymous compare request must execute 0 SQL queries
    with CaptureQueriesContext(connection) as warm_ctx:
        res_warm = client.post(
            "/api/v1/catalog/compare/",
            {"slugs": slugs, "region": "Madrid", "annual_km": 15000, "horizon_years": 5, "priority_profile": "balanced"},
            format="json",
        )
    assert res_warm.status_code == 200
    assert len(warm_ctx.captured_queries) == 0, (
        f"Expected 0 warm SQL queries in PublicVehicleCompareView, got {len(warm_ctx.captured_queries)}"
    )

    # Mutating a listing price must bump catalog epoch and reflect updated price immediately
    v0 = tier60_setup["listings"][0]
    v0.price_eur = 123000
    v0.save(update_fields=["price_eur", "updated_at"])

    res_after = client.post(
        "/api/v1/catalog/compare/",
        {"slugs": slugs, "region": "Madrid", "annual_km": 15000, "horizon_years": 5, "priority_profile": "balanced"},
        format="json",
    )
    assert res_after.status_code == 200
    assert res_after.json()["vehicles"][0]["price_eur"] == 123000


@pytest.mark.django_db
def test_tier60_incremental_audit_chain_and_security_posture_sql_collapse(tier60_setup, monkeypatch):
    admin = tier60_setup["admin"]
    for idx in range(20):
        record_audit_event(
            domain="security",
            action="session_check",
            summary=f"Verificación periódica #{idx}",
            actor=admin,
            metadata={"idx": idx, "ok": True},
        )

    client = APIClient()
    client.force_authenticate(user=admin)
    sess = client.session
    sess["vm_mfa_verified"] = True
    sess.save()
    from django.utils import timezone

    UserSession.objects.create(
        user=admin,
        django_session_key=sess.session_key or "s-admin-60",
        user_agent="Mozilla/5.0",
        mfa_verified=True,
        expires_at=timezone.now() + timezone.timedelta(hours=4),
    )

    # Cold call establishes the audit chain checkpoint
    first_res = client.get("/api/v1/admin/security/posture/")
    assert first_res.status_code == 200
    assert first_res.json()["auditHealth"]["valid"] is True
    checked_initial = first_res.json()["auditHealth"]["checkedCount"]
    assert checked_initial >= 20

    # Warm call must execute <= 4 SQL queries and 0 AES-256-GCM decryptions of AuditLog.metadata
    from vertice_config import crypto as vc_crypto

    decrypt_calls = []
    orig_decrypt = vc_crypto.decrypt_field_value

    def spy_decrypt(stored: str, *, context: str = "default") -> str:
        if context == "audit_metadata":
            decrypt_calls.append(stored)
        return orig_decrypt(stored, context=context)

    monkeypatch.setattr(vc_crypto, "decrypt_field_value", spy_decrypt)

    with CaptureQueriesContext(connection) as warm_posture_ctx:
        warm_res = client.get("/api/v1/admin/security/posture/")
    assert warm_res.status_code == 200
    assert warm_res.json()["auditHealth"]["valid"] is True
    assert warm_res.json()["auditHealth"]["checkedCount"] == checked_initial
    assert len(warm_posture_ctx.captured_queries) <= 4, (
        f"Expected <= 4 warm SQL queries in AdminSecurityPostureView, got {len(warm_posture_ctx.captured_queries)}"
    )
    assert len(decrypt_calls) == 0, f"Expected 0 AES-256-GCM decryptions on warm posture check, got {len(decrypt_calls)}"

    # Appending 1 new audit log entry must incrementally decrypt ONLY that 1 new entry (not all 21+)
    record_audit_event(
        domain="security",
        action="post_checkpoint_event",
        summary="Nuevo evento tras checkpoint",
        actor=admin,
        metadata={"delta": 1},
    )
    decrypt_calls.clear()
    delta_res = client.get("/api/v1/admin/security/posture/")
    assert delta_res.status_code == 200
    assert delta_res.json()["auditHealth"]["valid"] is True
    assert delta_res.json()["auditHealth"]["checkedCount"] == checked_initial + 1
    assert len(decrypt_calls) == 1, f"Expected 1 incremental decryption, got {len(decrypt_calls)}"

    # Full manual verification still detects mid-chain tampering
    mid_entry = AuditLog.objects.order_by("id")[5]
    AuditLog.objects.filter(pk=mid_entry.pk).update(summary="Manipulado externamente")
    full_verify = verify_audit_chain_integrity()
    assert full_verify["valid"] is False


@pytest.mark.django_db
def test_tier60_bulk_valuation_review_endpoint_and_owner_secret_deferral(tier60_setup):
    seller = tier60_setup["seller"]
    admin = tier60_setup["admin"]

    vals = [
        ValuationReviewRequest.objects.create(
            requester_user=seller,
            category_slug="coches",
            brand_name="Porsche",
            brand_slug="porsche",
            model_name=f"Macan {i}",
            year=2023,
            mileage_km=18000 + i * 1000,
            power_cv=380,
            fuel_type="gasolina",
            transmission="automatico",
            estimated_min_eur=65000,
            estimated_ideal_eur=70000 + i * 1000,
            estimated_max_eur=75000,
            requester_name="Carlos Vendedor",
            requester_email=seller.email,
            status="pending",
        )
        for i in range(3)
    ]

    # Standard user cannot invoke bulk valuation review
    user_client = APIClient()
    user_client.force_authenticate(user=seller)
    forbidden = user_client.post(
        "/api/v1/admin/valuations/bulk-review/",
        {"public_ids": [str(v.public_id) for v in vals], "decision": "review"},
        format="json",
    )
    assert forbidden.status_code == 403

    # SellerListingListCreateView defers owner secrets
    with CaptureQueriesContext(connection) as seller_ctx:
        s_res = user_client.get("/api/v1/seller/listings/")
    assert s_res.status_code == 200
    seller_sql = "\n".join(q["sql"] for q in seller_ctx.captured_queries)
    assert '"accounts_user"."mfa_secret"' not in seller_sql

    # Admin can bulk-approve all 3 pending valuations at optimal point in 1 request
    admin_client = APIClient()
    admin_client.force_authenticate(user=admin)
    sess = admin_client.session
    sess["vm_mfa_verified"] = True
    sess.save()

    with CaptureQueriesContext(connection) as mod_ctx:
        m_res = admin_client.get("/api/v1/admin/moderation/listings/")
    assert m_res.status_code == 200
    mod_sql = "\n".join(q["sql"] for q in mod_ctx.captured_queries)
    assert '"accounts_user"."mfa_secret"' not in mod_sql

    bulk_res = admin_client.post(
        "/api/v1/admin/valuations/bulk-review/",
        {"public_ids": [str(v.public_id) for v in vals], "decision": "review"},
        format="json",
    )
    assert bulk_res.status_code == 200
    assert bulk_res.json()["processed_count"] == 3

    for idx, v in enumerate(vals):
        v.refresh_from_db()
        assert v.status == "reviewed"
        assert v.admin_appraised_eur == 70000 + idx * 1000
        assert "mercado" in v.admin_notes.lower()

    assert InAppNotification.objects.filter(recipient=seller).count() >= 3
    assert verify_audit_chain_integrity()["valid"] is True
