"""
Suite TDD Tier 50 (Hito 50) — Tracción Comercial por Anuncio en Vendedor, Pase iCalendar (.ics) Inmediato al Reservar Cita, Stock Vivo por Marca en Esquema y Gobernanza Editorial CMS:
1. GET /api/v1/seller/listings/ adjunta seller_traction 100 % en servidor (favorites_count, inquiries_count, unanswered_inquiries_count, appointments_count, days_on_market) sin exponer borradores a rol user.
2. POST /api/v1/catalog/listings/<slug>/appointments/ devuelve reference_code, ics_filename e ics_content RFC 5545 en el mismo acto (y 404 estricto si el anuncio está en draft).
3. GET /api/v1/catalog/metadata/ calcula published_listings_count en tiempo real por marca excluyendo borradores.
4. GET /api/v1/admin/cms/pages/ entrega summary de gobernanza editorial 100 % en servidor.
"""
from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    Favorite,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.cms.models import FaqItem, PublicPage
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier50_seller_traction_booked_ics_brand_stock_and_cms_governance(users):
    api_client = APIClient()
    VehicleListing.objects.all().delete()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    seller = User.objects.create_user(
        email="vendedor.t50@verticemotors.es",
        password="SellerSafePassword!2026",
        full_name="Lucía Vendedora",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="comprador.t50@verticemotors.es",
        password="BuyerSafePassword!2026",
        full_name="Marcos Comprador",
        role_slug="user",
        email_verified=True,
    )
    admin = User.objects.create_user(
        email="admin.t50@verticemotors.es",
        password="AdminSafePassword!2026",
        full_name="Admin T50",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )

    now = timezone.now()
    v_pub = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="911 GTS",
        title="Porsche 911 Carrera GTS T50",
        slug="porsche-911-gts-t50",
        year=2024,
        mileage_km=6100,
        power_cv=480,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=162900,
        province="Madrid",
        city="Madrid",
        description="Unidad nacional impecable con mantenimiento oficial.",
        status="published",
        published_at=now - timedelta(days=6),
    )

    v_draft = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Taycan Draft",
        title="Porsche Taycan Borrador T50",
        slug="porsche-taycan-draft-t50",
        year=2025,
        mileage_km=800,
        power_cv=598,
        fuel_type="electrico",
        transmission="automatico",
        price_eur=112000,
        province="Madrid",
        city="Madrid",
        description="Borrador interno.",
        status="draft",
    )

    Favorite.objects.create(user=buyer, listing=v_pub)
    SellerContactRequest.objects.create(
        listing=v_pub,
        sender_user=buyer,
        sender_name="Marcos Comprador",
        sender_email=buyer.email,
        topic="estado",
        message="¿Sigue disponible en Madrid?",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=v_pub,
        requester_user=buyer,
        requester_name="Marcos Comprador",
        requester_email=buyer.email,
        appointment_kind="visita_presencial",
        scheduled_for=now + timedelta(days=3),
        status="confirmed",
    )

    # 1. Seller listings: per-listing traction + strict draft exclusion for user role
    seller_client = login_api_client(seller, "SellerSafePassword!2026")
    s_res = seller_client.get("/api/v1/seller/listings/")
    assert s_res.status_code == 200
    s_rows = s_res.json()["results"]
    assert [r["slug"] for r in s_rows] == ["porsche-911-gts-t50"]
    traction = s_rows[0]["seller_traction"]
    assert traction["favorites_count"] == 1
    assert traction["inquiries_count"] == 1
    assert traction["unanswered_inquiries_count"] == 1
    assert traction["appointments_count"] == 1
    assert traction["days_on_market"] == 6

    # 2. Public appointment booking: returns instant RFC 5545 .ics + reference_code; 404 on draft
    draft_appt_res = api_client.post(
        f"/api/v1/catalog/listings/{v_draft.slug}/appointments/",
        {
            "appointment_kind": "visita_presencial",
            "scheduled_for": (now + timedelta(days=4)).isoformat(),
            "requester_name": "Visitante",
            "requester_email": "visitante@ejemplo.es",
        },
        format="json",
    )
    assert draft_appt_res.status_code == 404

    pub_appt_res = api_client.post(
        f"/api/v1/catalog/listings/{v_pub.slug}/appointments/",
        {
            "appointment_kind": "videollamada",
            "scheduled_for": (now + timedelta(days=4)).isoformat(),
            "requester_name": "Visitante Interesado",
            "requester_email": "interesado@ejemplo.es",
            "notes": "Revisión en directo del cuadro.",
        },
        format="json",
    )
    assert pub_appt_res.status_code == 201
    appt_body = pub_appt_res.json()
    assert appt_body["reference_code"].startswith("VM-CITA-")
    assert appt_body["ics_filename"].endswith(".ics")
    assert "BEGIN:VCALENDAR" in appt_body["ics_content"]
    assert "Porsche 911 Carrera GTS T50" in appt_body["ics_content"]

    # 3. Catalog metadata: live published_listings_count per brand (draft excluded!)
    meta_res = api_client.get("/api/v1/catalog/metadata/")
    assert meta_res.status_code == 200
    porsche_meta = next(b for b in meta_res.json()["brands"] if b["slug"] == "porsche")
    assert porsche_meta["published_listings_count"] == 1

    # 4. Admin CMS pages: 100%-backend editorial governance summary
    PublicPage.objects.update_or_create(
        slug="guia-privada-oculta-t50",
        defaults={
            "title": "Guía Oculta T50",
            "summary": "No publicada aún",
            "body_markdown": "Contenido interno.",
            "is_published": False,
        },
    )
    FaqItem.objects.get_or_create(
        question="¿Cómo reservo cita previa?",
        defaults={"answer": "Desde la ficha del vehículo.", "category": "compra", "is_visible": True},
    )
    admin_client = login_api_client(admin, "AdminSafePassword!2026", complete_mfa=True)
    cms_res = admin_client.get("/api/v1/admin/cms/pages/")
    assert cms_res.status_code == 200
    cms_summary = cms_res.json()["summary"]
    assert cms_summary["total_pages"] >= 2
    assert cms_summary["hidden_pages_count"] >= 1
    assert cms_summary["protected_legal_count"] >= 1
    assert cms_summary["visible_faqs_count"] >= 1
