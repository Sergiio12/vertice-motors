"""
Suite TDD Tier 51 — Telemetría de elementos sin leer y por revisar en la barra superior del Administrador:
- GET /api/v1/admin/status-ribbon/ calcula 100 % en servidor pending_requests, open_reports,
  unread_inquiries, pending_appointments, unread_notifications y unread_total.
"""
from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import InAppNotification
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_tier51_admin_status_ribbon_returns_unread_and_pending_counts(users):
    VehicleListing.objects.all().delete()
    ListingAbuseReport.objects.all().delete()
    SellerContactRequest.objects.all().delete()
    ViewingAppointment.objects.all().delete()

    cat_cars, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches"})
    brand_p, _ = Brand.objects.get_or_create(
        slug="porsche",
        defaults={"name": "Porsche", "country_origin": "Alemania", "is_active": True},
    )
    brand_p.categories.add(cat_cars)

    admin = User.objects.create_user(
        email="admin.t51@verticemotors.es",
        password="AdminSafePassword!2026",
        full_name="Elena Administradora",
        role_slug="admin",
        is_staff=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    seller = User.objects.create_user(
        email="seller.t51@verticemotors.es",
        password="SellerSafePassword!2026",
        full_name="Carlos Vendedor",
        role_slug="user",
        email_verified=True,
    )

    admin_client = login_api_client(admin, "AdminSafePassword!2026", complete_mfa=True)

    # 1. Estado limpio: todos los contadores por revisar / sin leer a 0
    clean_res = admin_client.get("/api/v1/admin/status-ribbon/")
    assert clean_res.status_code == 200
    fn_clean = clean_res.json()["functional"]
    assert fn_clean["pending_requests"] == 0
    assert fn_clean["open_reports"] == 0
    assert fn_clean["unread_inquiries"] == 0
    assert fn_clean["pending_inquiries"] == 0
    assert fn_clean["pending_appointments"] == 0
    assert fn_clean["unread_notifications"] == 0
    assert fn_clean["unread_total"] == 0

    # 2. Estado con elementos pendientes de revisión y sin leer
    v_pub = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="911 Carrera",
        title="Porsche 911 Carrera T51",
        slug="porsche-911-t51",
        year=2024,
        mileage_km=5000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=134000,
        province="Madrid",
        city="Madrid",
        description="Unidad publicada.",
        status="published",
    )
    VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_p,
        model_name="Macan",
        title="Porsche Macan Pendiente T51",
        slug="porsche-macan-pend-t51",
        year=2024,
        mileage_km=8000,
        power_cv=265,
        fuel_type="gasolina",
        transmission="automatico",
        price_eur=78900,
        province="Madrid",
        city="Madrid",
        description="Solicitud pendiente.",
        status="pending_moderation",
    )
    SellerContactRequest.objects.create(
        listing=v_pub,
        sender_name="Comprador",
        sender_email="comprador@ejemplo.es",
        topic="estado",
        message="Consulta nueva sin leer.",
        status="new",
    )
    SellerContactRequest.objects.create(
        listing=v_pub,
        sender_name="Comprador",
        sender_email="comprador@ejemplo.es",
        topic="estado",
        message="Consulta leída pendiente de atender.",
        status="read",
    )
    ViewingAppointment.objects.create(
        listing=v_pub,
        requester_name="Comprador",
        requester_email="comprador@ejemplo.es",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
        status="pending",
    )
    ListingAbuseReport.objects.create(
        listing=v_pub,
        reason="datos_incorrectos",
        details="Comprobar kilometraje anunciado.",
        status="open",
    )
    InAppNotification.objects.create(
        recipient=admin,
        category="system",
        title="Nueva actividad",
        body="Tienes una alerta interna sin leer.",
        is_read=False,
    )

    active_res = admin_client.get("/api/v1/admin/status-ribbon/")
    assert active_res.status_code == 200
    fn_active = active_res.json()["functional"]
    assert fn_active["pending_requests"] == 1
    assert fn_active["open_reports"] == 1
    assert fn_active["unread_inquiries"] == 1
    assert fn_active["pending_inquiries"] == 2
    assert fn_active["pending_appointments"] == 1
    assert fn_active["unread_notifications"] == 1
    assert fn_active["unread_total"] == 2
