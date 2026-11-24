"""
Suite TDD Tier 29 — Gobernanza Reforzada de Cuentas, Respuesta ante Incidentes, Bandeja Comercial y Blindaje de Esquema.

Verifica:
1. Exigencia de reautenticación (`reauth_required`) al suspender a otro administrador y bloqueo `last_admin`.
2. Cuarentena automática (`paused`) de anuncios publicados/en revisión cuando se suspende la cuenta de un vendedor.
3. Endpoint de emergencia `POST /api/v1/admin/security/emergency-revoke-sessions/` con reautenticación y preservación de la sesión actual.
4. Índice de blindaje `securityScorePct` en `/api/v1/admin/security/posture/` y supervisión comercial en `/api/v1/admin/operations/communications/`.
5. Rechazo de vectores HTML/URI ejecutables en marcas y características dinámicas del catálogo.
"""
from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone

from apps.accounts.models import User, UserSession
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import (
    Brand,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from tests.conftest import login_api_client


def _create_listing(owner: User, suffix: str, status_val: str = "published") -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    return VehicleListing.objects.create(
        owner=owner,
        category=cat,
        brand=brand,
        model_name=f"Taycan {suffix}",
        title=f"Porsche Taycan {suffix}",
        year=2024,
        price_eur=112000,
        mileage_km=8200,
        power_cv=408,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad verificada para pruebas de gobernanza Tier 29.",
        status=status_val,
    )


def _reauthenticate_admin(client, admin_user: User, password: str) -> None:
    payload: dict[str, str] = {"password": password}
    if admin_user.mfa_enabled and admin_user.mfa_secret:
        payload["code"] = pyotp.TOTP(admin_user.mfa_secret).now()
    res = client.post("/api/v1/auth/reauthenticate/", payload, format="json")
    assert res.status_code == 200


@pytest.mark.django_db
class TestTier29IncidentResponseAndGovernance:
    def test_suspending_admin_requires_reauth_and_protects_last_admin(self, users):
        admin_a = users["admin"]
        admin_b = User.objects.create_user(
            email="admin.second@test.local",
            password="SafePassword!2026#AdmB",
            full_name="Carlos Segundo Admin",
            role_slug="admin",
            mfa_enabled=True,
            mfa_secret=pyotp.random_base32(),
        )
        client_a = login_api_client(admin_a, "SafePassword!2026#Adm")
        _ = login_api_client(admin_b, "SafePassword!2026#AdmB")

        # Sin reautenticación reciente, suspender a otro administrador debe rechazarse con 403 reauth_required
        denied_res = client_a.patch(
            f"/api/v1/admin/users/{admin_b.public_id}/",
            {"account_status": "suspended", "sanction_reason": "Revisión interna de seguridad"},
            format="json",
        )
        assert denied_res.status_code == 403
        assert denied_res.json()["error"]["code"] == "reauth_required"

        # Con reautenticación reciente, la suspensión de admin_b se completa y revoca sus sesiones
        _reauthenticate_admin(client_a, admin_a, "SafePassword!2026#Adm")
        ok_res = client_a.patch(
            f"/api/v1/admin/users/{admin_b.public_id}/",
            {"account_status": "suspended", "sanction_reason": "Revisión interna de seguridad"},
            format="json",
        )
        assert ok_res.status_code == 200
        admin_b.refresh_from_db()
        assert admin_b.account_status == "suspended"
        assert admin_b.is_active is False
        assert not UserSession.objects.filter(user=admin_b, is_revoked=False).exists()

    def test_suspending_seller_automatically_pauses_published_and_pending_listings(self, users):
        seller = users["seller_a"]
        pub_listing = _create_listing(seller, "PubT29", "published")
        pend_listing = _create_listing(seller, "PendT29", "pending_moderation")
        sold_listing = _create_listing(seller, "SoldT29", "sold")

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        res = admin_client.patch(
            f"/api/v1/admin/users/{seller.public_id}/",
            {"account_status": "suspended", "sanction_reason": "Anuncios irregulares reiterados"},
            format="json",
        )
        assert res.status_code == 200

        pub_listing.refresh_from_db()
        pend_listing.refresh_from_db()
        sold_listing.refresh_from_db()
        assert pub_listing.status == "paused"
        assert pend_listing.status == "paused"
        assert sold_listing.status == "sold"

    def test_emergency_session_revocation_requires_reauth_and_preserves_current_operator_session(self, users):
        buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        _ = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
        assert buyer_client.post("/api/v1/admin/security/emergency-revoke-sessions/", {}, format="json").status_code == 403

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        no_reauth = admin_client.post(
            "/api/v1/admin/security/emergency-revoke-sessions/",
            {"scope": "everyone_except_current"},
            format="json",
        )
        assert no_reauth.status_code == 403
        assert no_reauth.json()["error"]["code"] == "reauth_required"

        _reauthenticate_admin(admin_client, users["admin"], "SafePassword!2026#Adm")
        ok = admin_client.post(
            "/api/v1/admin/security/emergency-revoke-sessions/",
            {"scope": "everyone_except_current"},
            format="json",
        )
        assert ok.status_code == 200
        body = ok.json()
        assert body["revokedCount"] >= 2
        assert UserSession.objects.filter(user=users["admin"], is_revoked=False).count() == 1
        assert UserSession.objects.filter(user=users["buyer"], is_revoked=False).count() == 0
        assert AuditLog.objects.filter(domain="security", action="emergency_sessions_revoked").exists()
        assert verify_audit_chain_integrity()["valid"] is True

    def test_security_posture_score_and_admin_operations_communications_endpoint(self, users):
        listing = _create_listing(users["seller_a"], "CommT29", "published")
        SellerContactRequest.objects.create(
            listing=listing,
            sender_name="Laura Interesada",
            sender_email="laura@test.local",
            sender_phone="+34 611 222 333",
            message="¿Sigue disponible para ver este viernes?",
        )
        ViewingAppointment.objects.create(
            listing=listing,
            requester_user=users["buyer"],
            requester_name="Lucía Compradora",
            requester_email="buyer@test.local",
            appointment_kind="visita_presencial",
            scheduled_for=timezone.now() + timedelta(days=5),
            status="pending",
        )

        buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        assert buyer_client.get("/api/v1/admin/operations/communications/").status_code == 403

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        posture_res = admin_client.get("/api/v1/admin/security/posture/")
        assert posture_res.status_code == 200
        ps = posture_res.json()["protectionSummary"]
        assert "securityScorePct" in ps
        assert 0 <= ps["securityScorePct"] <= 100
        assert "readOnlyMarketplace" in ps

        comm_res = admin_client.get("/api/v1/admin/operations/communications/")
        assert comm_res.status_code == 200
        assert "no-store" in comm_res["Cache-Control"]
        comm_body = comm_res.json()
        assert any("Porsche Taycan CommT29" in row["listing_title"] for row in comm_body["inquiries"])
        assert any("Porsche Taycan CommT29" in row["listing_title"] for row in comm_body["appointments"])

    def test_catalog_schema_rejects_unsafe_html_in_brands_and_dynamic_attributes(self, users):
        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")

        bad_brand = admin_client.post(
            "/api/v1/admin/catalog/brands/",
            {"name": "<script>alert(1)</script>", "country_origin": "Alemania", "category_slugs": ["coches"]},
            format="json",
        )
        assert bad_brand.status_code == 400
        assert not Brand.objects.filter(name__icontains="<script").exists()

        bad_attr = admin_client.post(
            "/api/v1/admin/catalog/attributes/",
            {
                "category_slug": "coches",
                "label": "javascript:alert(1)",
                "field_type": "text",
                "is_required": False,
                "is_filterable": False,
            },
            format="json",
        )
        assert bad_attr.status_code == 400
