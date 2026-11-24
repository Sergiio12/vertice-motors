"""
Suite TDD Tier 48 — Enlace Profundo Compartible en Comparador, Triaje Antifraude en Avisos Admin y Telemetría de Gobernanza en Directorio de Usuarios:
1. POST /api/v1/catalog/compare/ resuelve slugs aunque public_ids llegue vacío ([]), filtra estrictamente borradores (status='published') y devuelve share_relative_url 100 % en servidor.
2. GET /api/v1/admin/moderation/reports/ calcula summary ejecutivo 100 % en servidor (open_count, high_priority_open_count, resolved_count, quarantined_listings_count, auto_quarantine_threshold) y severity_tier / open_reports_on_listing por aviso.
3. GET /api/v1/admin/users/ calcula summary de gobernanza 100 % en servidor (total_accounts, admin_count, user_count, suspended_count, mfa_enabled_count, mfa_adoption_pct, active_sessions_count) y contadores por cuenta sin N+1.
"""
from __future__ import annotations

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    VehicleCategory,
    VehicleListing,
)
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_compare_slugs_deeplink_admin_reports_triage_and_users_governance(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")

    admin_pw = "SafeAdmin!2026#T48"
    admin_user = User.objects.create_user(
        email="admin.t48@test.local",
        password=admin_pw,
        full_name="Admin T48",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    seller_pw = "SafeSeller!2026#T48"
    seller = User.objects.create_user(
        email="seller.t48@test.local",
        password=seller_pw,
        full_name="Vendedor T48",
        role_slug="user",
    )

    suspended_user = User.objects.create_user(
        email="susp.t48@test.local",
        password="SafeSusp!2026#T48",
        full_name="Suspendido T48",
        role_slug="user",
        account_status="suspended",
        is_active=False,
    )

    v1 = VehicleListing.objects.create(
        slug="porsche-911-gts-t48",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="911",
        title="Porsche 911 GTS T48",
        year=2024,
        mileage_km=7200,
        fuel_type="gasolina",
        transmission="automatico",
        power_cv=480,
        price_eur=164000,
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
    )
    v2 = VehicleListing.objects.create(
        slug="porsche-macan-ev-t48",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Macan",
        title="Porsche Macan Electric T48",
        year=2025,
        mileage_km=3100,
        fuel_type="electrico",
        transmission="automatico",
        power_cv=408,
        price_eur=89500,
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
    )
    v_draft = VehicleListing.objects.create(
        slug="porsche-cayman-draft-t48",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="718 Cayman",
        title="Porsche Cayman Borrador T48",
        year=2024,
        mileage_km=1500,
        fuel_type="gasolina",
        transmission="automatico",
        power_cv=400,
        price_eur=98000,
        province="Madrid",
        city="Madrid",
        status="draft",
    )
    v_quarantined = VehicleListing.objects.create(
        slug="porsche-panamera-quarantine-t48",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Panamera",
        title="Porsche Panamera En Revisión T48",
        year=2023,
        mileage_km=28000,
        fuel_type="hibrido",
        transmission="automatico",
        power_cv=462,
        price_eur=105000,
        province="Madrid",
        city="Madrid",
        status="pending_moderation",
    )

    # 1. Enlace profundo compartible en /api/v1/catalog/compare/ con slugs y public_ids=[]
    anon = APIClient()
    r_cmp = anon.post(
        "/api/v1/catalog/compare/",
        {
            "public_ids": [],
            "slugs": [v1.slug, v2.slug, v_draft.slug],
            "region": "Madrid",
            "annual_km": 25000,
            "horizon_years": 3,
            "priority_profile": "performance",
        },
        format="json",
    )
    assert r_cmp.status_code == 200
    cmp_data = r_cmp.json()
    returned_slugs = [v["slug"] for v in cmp_data["vehicles"]]
    assert returned_slugs == [v1.slug, v2.slug]
    assert v_draft.slug not in returned_slugs
    share_url = cmp_data.get("share_relative_url")
    assert isinstance(share_url, str)
    assert f"slugs={v1.slug},{v2.slug}" in share_url
    assert "years=3" in share_url
    assert "priority=performance" in share_url

    # 2. Triaje antifraude 100 % servidor en /api/v1/admin/moderation/reports/
    ListingAbuseReport.objects.create(
        listing=v1,
        reason="suplantacion",
        details="Fotografías idénticas a otro anuncio extranjero.",
        status="open",
    )
    ListingAbuseReport.objects.create(
        listing=v_quarantined,
        reason="kilometraje_manipulado",
        details="Inconsistencia en kilometraje declarado.",
        status="open",
    )
    ListingAbuseReport.objects.create(
        listing=v2,
        reason="datos_incorrectos",
        details="Color corregido por el anunciante.",
        status="dismissed",
        resolution_notes="Comprobado.",
        resolved_by=admin_user,
        resolved_at=timezone.now(),
    )

    admin_client = login_api_client(admin_user, admin_pw, complete_mfa=True)
    seller_client = login_api_client(seller, seller_pw)
    assert seller_client is not None

    r_reports = admin_client.get("/api/v1/admin/moderation/reports/")
    assert r_reports.status_code == 200
    rep_json = r_reports.json()
    rep_sum = rep_json.get("summary")
    assert rep_sum is not None
    assert rep_sum["total_count"] == 3
    assert rep_sum["open_count"] == 2
    assert rep_sum["high_priority_open_count"] == 2
    assert rep_sum["resolved_count"] == 1
    assert rep_sum["quarantined_listings_count"] == 1
    assert rep_sum["auto_quarantine_threshold"] >= 2

    suplantacion_row = next(r for r in rep_json["results"] if r["reason"] == "suplantacion")
    assert suplantacion_row["severity_tier"] == "high"
    assert "Prioridad alta" in suplantacion_row["severity_label_es"]
    assert suplantacion_row["open_reports_on_listing"] == 1

    # 3. Telemetría de gobernanza 100 % servidor en /api/v1/admin/users/
    r_users = admin_client.get("/api/v1/admin/users/")
    assert r_users.status_code == 200
    u_json = r_users.json()
    u_sum = u_json.get("summary")
    assert u_sum is not None
    assert u_sum["total_accounts"] >= 3
    assert u_sum["admin_count"] >= 1
    assert u_sum["suspended_count"] >= 1
    assert u_sum["mfa_enabled_count"] >= 1
    assert 0 <= u_sum["mfa_adoption_pct"] <= 100
    assert u_sum["active_sessions_count"] >= 2

    seller_row = next(u for u in u_json["results"] if u["email"] == seller.email)
    assert seller_row["published_listings_count"] == 2
    assert seller_row["active_sessions_count"] >= 1
    assert suspended_user.email in [u["email"] for u in u_json["results"]]
