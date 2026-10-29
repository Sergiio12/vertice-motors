"""
TDD Tier 15 — Comprobador 100 % Backend de Economía Mensual Real,
etiqueta amigable de dispositivo en sesiones y datos ricos de comprador demo.
"""
from __future__ import annotations

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import Favorite, SellerContactRequest, VehicleListing, ViewingAppointment


@pytest.mark.django_db
class TestTier15EconomySessionsAndBuyerSeed:
    def test_economy_check_endpoint_computes_real_effort_and_verdict_on_server(self):
        call_command("seed_vertice", "--with-demo-data")
        listing = VehicleListing.objects.filter(status="published").order_by("price_eur").first()
        assert listing is not None

        client = APIClient()
        url = f"/api/v1/catalog/listings/{listing.slug}/economy-check/"

        # 1. Ingresos holgados para una unidad asequible con entrada
        resp_comfortable = client.post(
            url,
            data={
                "monthly_net_income_eur": 3800,
                "down_payment_eur": 6000,
                "months": 60,
                "region": "Madrid",
                "annual_km": 12000,
            },
            format="json",
        )
        assert resp_comfortable.status_code == 200
        body_ok = resp_comfortable.json()
        assert body_ok["tier"] in ("comfortable", "reasonable")
        assert body_ok["monthly_installment_eur"] >= 0
        assert body_ok["monthly_running_cost_eur"] > 0
        assert (
            body_ok["total_monthly_impact_eur"]
            == body_ok["monthly_installment_eur"] + body_ok["monthly_running_cost_eur"]
        )
        assert 0 < body_ok["income_effort_pct"] <= 30.0
        assert "€/mes" in body_ok["plain_verdict_es"]
        assert body_ok["transfer_taxes_eur"] > 0

        # 2. Ingresos bajos frente a un deportivo de alto importe -> veredicto prudente 'demanding'
        expensive = VehicleListing.objects.filter(status="published").order_by("-price_eur").first()
        assert expensive is not None
        resp_demanding = client.post(
            f"/api/v1/catalog/listings/{expensive.slug}/economy-check/",
            data={
                "monthly_net_income_eur": 1500,
                "down_payment_eur": 0,
                "months": 60,
                "region": "Extremadura",
                "annual_km": 15000,
            },
            format="json",
        )
        assert resp_demanding.status_code == 200
        body_dem = resp_demanding.json()
        assert body_dem["tier"] == "demanding"
        assert body_dem["income_effort_pct"] > 30.0
        assert body_dem["recommended_down_payment_eur"] > 0

    def test_sessions_include_friendly_spanish_device_summary_and_demo_buyer_has_activity(self):
        call_command("seed_vertice", "--with-demo-data")
        buyer = User.objects.get(email="comprador.demo@verticemotors.local")
        assert Favorite.objects.filter(user=buyer).count() >= 1
        assert SellerContactRequest.objects.filter(sender_user=buyer).count() >= 1
        assert ViewingAppointment.objects.filter(requester_user=buyer).count() >= 1

        client = APIClient()
        login_res = client.post(
            "/api/v1/auth/login/",
            data={"email": "comprador.demo@verticemotors.local", "password": "VerticeDemo!2026#Buy"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15",
        )
        assert login_res.status_code == 200

        sess_res = client.get("/api/v1/auth/sessions/")
        assert sess_res.status_code == 200
        sess_body = sess_res.json()
        sessions = sess_body["sessions"] if isinstance(sess_body, dict) and "sessions" in sess_body else sess_body
        assert len(sessions) >= 1
        current = sessions[0]
        assert "device_summary_es" in current
        assert "Safari" in current["device_summary_es"]
        assert "Mac" in current["device_summary_es"]
