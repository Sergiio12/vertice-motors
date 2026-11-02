"""Tier 36 TDD: Proyección 100 % Backend de valor futuro/depreciación y exportación segura .ics de citas."""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User
from apps.accounts.permissions_catalog import DEFAULT_ROLE_DEFINITIONS
from apps.catalog.models import Brand, VehicleCategory, VehicleListing, ViewingAppointment


@pytest.fixture
def tier36_setup(db):
    for rdef in DEFAULT_ROLE_DEFINITIONS:
        RoleDefinition.objects.update_or_create(
            slug=rdef["slug"],
            defaults={
                "name": rdef["name"],
                "description": rdef["description"],
                "permissions": rdef["permissions"],
                "requires_mfa": rdef["requires_mfa"],
                "is_system": True,
            },
        )
    cat = VehicleCategory.objects.create(slug="coches", name="Coches", is_active=True)
    brand = Brand.objects.create(slug="porsche", name="Porsche", country_origin="Alemania", is_active=True)
    brand.categories.add(cat)

    seller = User.objects.create_user(
        email="seller.t36@vertice.local",
        password="SafeSellerPassword!2026",
        full_name="Vendedor T36",
        role_slug="user",
    )
    buyer = User.objects.create_user(
        email="buyer.t36@vertice.local",
        password="SafeBuyerPassword!2026",
        full_name="Comprador T36",
        role_slug="user",
    )
    stranger = User.objects.create_user(
        email="stranger.t36@vertice.local",
        password="SafeStrangerPassword!2026",
        full_name="Tercero T36",
        role_slug="user",
    )

    published_listing = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="911 Carrera GTS",
        title="Porsche 911 Carrera GTS Coupé",
        slug="porsche-911-carrera-gts-t36",
        year=2024,
        mileage_km=8500,
        power_cv=480,
        fuel_type="hibrido",
        transmission="automatico",
        price_eur=162000,
        province="Madrid",
        city="Madrid",
        color="Negro Obsidiana",
        description="Unidad nacional con historial oficial completo.",
        status="published",
        published_at=timezone.now(),
    )
    draft_listing = VehicleListing.objects.create(
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Cayenne E-Hybrid",
        title="Porsche Cayenne E-Hybrid Borrador",
        slug="porsche-cayenne-borrador-t36",
        year=2023,
        mileage_km=21000,
        power_cv=470,
        fuel_type="hibrido",
        transmission="automatico",
        price_eur=98000,
        province="Madrid",
        city="Madrid",
        color="Verde Bosque",
        description="Borrador privado.",
        status="draft",
    )
    return {
        "seller": seller,
        "buyer": buyer,
        "stranger": stranger,
        "published_listing": published_listing,
        "draft_listing": draft_listing,
    }


@pytest.mark.django_db
class TestTier36ResidualValueAndAppointmentIcs:
    def test_residual_value_projection_calculates_1y_3y_5y_curve_and_blocks_drafts(self, tier36_setup):
        client = APIClient()
        pub = tier36_setup["published_listing"]
        draft = tier36_setup["draft_listing"]

        # Draft isolation: anonymous and non-owner users receive 404
        res_draft_anon = client.post(
            f"/api/v1/catalog/listings/{draft.slug}/residual-value/",
            {"annual_km": 15000, "horizon_years": 5},
            format="json",
        )
        assert res_draft_anon.status_code == 404

        buyer_client = APIClient()
        buyer_client.force_authenticate(user=tier36_setup["buyer"])
        res_draft_buyer = buyer_client.post(
            f"/api/v1/catalog/listings/{draft.slug}/residual-value/",
            {"annual_km": 15000, "horizon_years": 5},
            format="json",
        )
        assert res_draft_buyer.status_code == 404

        # Published projection at 10,000 km/yr vs 35,000 km/yr
        res_low_km = client.post(
            f"/api/v1/catalog/listings/{pub.slug}/residual-value/",
            {"annual_km": 10000, "horizon_years": 5},
            format="json",
        )
        assert res_low_km.status_code == 200
        low_data = res_low_km.json()
        assert low_data["current_price_eur"] == 162000
        assert low_data["value_1y_eur"] < 162000
        assert low_data["value_3y_eur"] < low_data["value_1y_eur"]
        assert low_data["value_5y_eur"] < low_data["value_3y_eur"]
        assert 35.0 <= low_data["retention_5y_pct"] <= 90.0
        assert low_data["monthly_net_depreciation_eur"] > 0
        assert low_data["retention_tier"] in ("high", "solid", "standard")
        assert len(low_data["yearly_curve"]) == 5
        assert "Porsche" in low_data["plain_summary_es"] or "valor" in low_data["plain_summary_es"].lower()

        res_high_km = client.post(
            f"/api/v1/catalog/listings/{pub.slug}/residual-value/",
            {"annual_km": 35000, "horizon_years": 5},
            format="json",
        )
        assert res_high_km.status_code == 200
        high_data = res_high_km.json()
        assert high_data["value_5y_eur"] < low_data["value_5y_eur"]

    def test_appointment_ics_export_enforces_ownership_and_rfc5545_safety(self, tier36_setup):
        pub = tier36_setup["published_listing"]
        appt = ViewingAppointment.objects.create(
            listing=pub,
            requester_user=tier36_setup["buyer"],
            appointment_kind="prueba_dinamica",
            scheduled_for=timezone.now() + timedelta(days=3),
            requester_name="Comprador T36\r\nORGANIZER:mailto:spoof@evil.tld",
            requester_email="buyer.t36@vertice.local",
            requester_phone="+34 600 111 222",
            notes="Revisar frenos cerámicos\r\nATTENDEE:mailto:attacker@evil.tld",
            status="confirmed",
        )

        # Unauthenticated rejected
        anon_client = APIClient()
        r_anon = anon_client.get(f"/api/v1/appointments/mine/{appt.public_id}/calendar-ics/")
        assert r_anon.status_code in (401, 403)

        # Unrelated user rejected (IDOR guard)
        stranger_client = APIClient()
        stranger_client.force_authenticate(user=tier36_setup["stranger"])
        r_stranger = stranger_client.get(f"/api/v1/appointments/mine/{appt.public_id}/calendar-ics/")
        assert r_stranger.status_code == 404

        # Buyer receives sanitized RFC 5545 .ics payload
        buyer_client = APIClient()
        buyer_client.force_authenticate(user=tier36_setup["buyer"])
        r_buyer = buyer_client.get(f"/api/v1/appointments/mine/{appt.public_id}/calendar-ics/")
        assert r_buyer.status_code == 200
        payload = r_buyer.json()
        assert payload["filename"].endswith(".ics")
        ics = payload["ics_content"]
        assert "BEGIN:VCALENDAR" in ics
        assert "BEGIN:VEVENT" in ics
        assert "DTSTART:" in ics
        assert "DTEND:" in ics
        assert "END:VCALENDAR" in ics
        # Verify zero CRLF header injection
        for line in ics.splitlines():
            assert not line.startswith("ATTENDEE:")
            assert not line.startswith("ORGANIZER:")

        # Listing owner (seller) also permitted to download the calendar event
        seller_client = APIClient()
        seller_client.force_authenticate(user=tier36_setup["seller"])
        r_seller = seller_client.get(f"/api/v1/appointments/mine/{appt.public_id}/calendar-ics/")
        assert r_seller.status_code == 200
