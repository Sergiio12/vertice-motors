"""Suite TDD Tier 31: Reautenticación con código MFA de respaldo, revocación de sesiones al cambiar privilegios, gobernanza operativa de citas/consultas y destacado en lote."""
from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone

from apps.accounts.models import User, UserSession
from apps.accounts.views import AdminRoleDetailView, AdminRoleListCreateView
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import (
    Brand,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    VehicleModel,
    ViewingAppointment,
)
from tests.conftest import login_api_client
from vertice_config.throttles import AdminActionThrottle


@pytest.mark.django_db
class TestTier31ReauthBackupPrivilegeAndOps:
    def test_reauthenticate_accepts_single_use_mfa_backup_code(self, users):
        admin_user: User = users["admin"]
        backup_codes = admin_user.regenerate_mfa_backup_codes(count=4)
        first_code = backup_codes[0]

        admin_client = login_api_client(admin_user, "SafePassword!2026#Adm")

        # 1) Código de respaldo válido abre ventana de reautenticación y se consume (un solo uso)
        ok_resp = admin_client.post(
            "/api/v1/auth/reauthenticate/",
            {"password": "SafePassword!2026#Adm", "code": first_code},
            format="json",
        )
        assert ok_resp.status_code == 200
        assert ok_resp.json()["reauthenticated"] is True
        assert ok_resp.json()["usedBackupCode"] is True

        # 2) Reutilizar el mismo código de respaldo debe ser rechazado (401)
        replay_resp = admin_client.post(
            "/api/v1/auth/reauthenticate/",
            {"password": "SafePassword!2026#Adm", "code": first_code},
            format="json",
        )
        assert replay_resp.status_code == 401
        assert replay_resp.json()["error"]["code"] == "invalid_mfa_code"

        assert AuditLog.objects.filter(
            domain="security",
            action="reauth_verified_backup_code",
            outcome="success",
        ).exists()

    def test_privilege_change_revokes_target_active_sessions_and_audits_denied_reauth(self, users):
        for view_cls in (AdminRoleListCreateView, AdminRoleDetailView):
            assert AdminActionThrottle in getattr(view_cls, "throttle_classes", [])

        target_user: User = users["seller_a"]
        target_client = login_api_client(target_user, "SafePassword!2026#SelA")
        assert target_client.get("/api/v1/auth/me/").json()["authenticated"] is True
        assert UserSession.objects.filter(user=target_user, is_revoked=False).count() >= 1

        admin_user: User = users["admin"]
        admin_client = login_api_client(admin_user, "SafePassword!2026#Adm")

        # 1) Sin reautenticación reciente -> 403 reauth_required + evento denegado en auditoría
        denied = admin_client.patch(
            f"/api/v1/admin/users/{target_user.public_id}/",
            {"role_slug": "admin"},
            format="json",
        )
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "reauth_required"
        assert AuditLog.objects.filter(
            domain="security",
            action="privilege_change_reauth_denied",
            outcome="denied",
        ).exists()

        # 2) Con reautenticación reciente -> eleva rol e invalida todas las sesiones previas del usuario
        totp = pyotp.TOTP(admin_user.mfa_secret).now()
        reauth = admin_client.post(
            "/api/v1/auth/reauthenticate/",
            {"password": "SafePassword!2026#Adm", "code": totp},
            format="json",
        )
        assert reauth.status_code == 200

        ok = admin_client.patch(
            f"/api/v1/admin/users/{target_user.public_id}/",
            {"role_slug": "admin"},
            format="json",
        )
        assert ok.status_code == 200
        assert ok.json()["user"]["role_slug"] == "admin"
        assert UserSession.objects.filter(user=target_user, is_revoked=False).count() == 0

    def test_admin_operations_appointment_and_inquiry_governance(self, users):
        cat = VehicleCategory.objects.first()
        brand = Brand.objects.first()
        vmodel, _ = VehicleModel.objects.get_or_create(
            brand=brand, slug="taycan-t31", defaults={"name": "Taycan", "category": cat}
        )
        listing = VehicleListing.objects.create(
            owner=users["seller_a"],
            category=cat,
            brand=brand,
            vehicle_model=vmodel,
            model_name="Taycan",
            title="Porsche Taycan 4S Tier 31",
            price_eur=89500,
            year=2024,
            mileage_km=9200,
            fuel_type="electrico",
            transmission="automatico",
            power_cv=530,
            province="Madrid",
            city="Madrid",
            description="Unidad verificada con batería Performance Plus.",
            status="published",
        )
        appt = ViewingAppointment.objects.create(
            listing=listing,
            requester_user=users["buyer"],
            requester_name="Lucía Compradora",
            requester_email="buyer@test.local",
            requester_phone="+34600123456",
            appointment_kind="visita_presencial",
            scheduled_for=timezone.now() + timedelta(days=2),
            status="pending",
        )
        inquiry = SellerContactRequest.objects.create(
            listing=listing,
            sender_user=users["buyer"],
            sender_name="Lucía Compradora",
            sender_email="buyer@test.local",
            topic="Disponibilidad inmediata",
            message="¿Sigue disponible para entrega esta semana?",
            status="new",
        )

        # Usuario normal recibe 403
        buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        assert (
            buyer_client.patch(
                f"/api/v1/admin/operations/appointments/{appt.public_id}/",
                {"status": "confirmed"},
                format="json",
            ).status_code
            == 403
        )

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        appt_resp = admin_client.patch(
            f"/api/v1/admin/operations/appointments/{appt.public_id}/",
            {"status": "confirmed", "seller_response": "Confirmada visita en exposición principal."},
            format="json",
        )
        assert appt_resp.status_code == 200
        assert appt_resp.json()["status"] == "confirmed"
        appt.refresh_from_db()
        assert appt.status == "confirmed"

        inq_resp = admin_client.patch(
            f"/api/v1/admin/operations/inquiries/{inquiry.pk}/",
            {"status": "answered"},
            format="json",
        )
        assert inq_resp.status_code == 200
        assert inq_resp.json()["status"] == "answered"
        inquiry.refresh_from_db()
        assert inquiry.status == "answered"
        assert inquiry.replied_at is not None

        integrity = verify_audit_chain_integrity()
        assert integrity["valid"] is True

    def test_bulk_moderation_supports_feature_and_unfeature_actions(self, users):
        cat = VehicleCategory.objects.first()
        brand = Brand.objects.first()
        vmodel, _ = VehicleModel.objects.get_or_create(
            brand=brand, slug="rs6-t31", defaults={"name": "RS6", "category": cat}
        )
        l1 = VehicleListing.objects.create(
            owner=users["seller_a"],
            category=cat,
            brand=brand,
            vehicle_model=vmodel,
            model_name="RS6",
            title="Audi RS6 Avant Performance",
            price_eur=134000,
            year=2024,
            mileage_km=4100,
            fuel_type="gasolina",
            transmission="automatico",
            power_cv=630,
            province="Madrid",
            city="Madrid",
            description="Estado impecable.",
            status="published",
            is_featured=False,
        )
        l2 = VehicleListing.objects.create(
            owner=users["seller_b"],
            category=cat,
            brand=brand,
            vehicle_model=vmodel,
            model_name="RS6",
            title="Audi RS6 Avant Gris Nardo",
            price_eur=128500,
            year=2023,
            mileage_km=12000,
            fuel_type="gasolina",
            transmission="automatico",
            power_cv=600,
            province="Barcelona",
            city="Barcelona",
            description="Historial oficial.",
            status="published",
            is_featured=False,
        )

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        feat_resp = admin_client.post(
            "/api/v1/admin/moderation/listings/bulk-decision/",
            {"public_ids": [str(l1.public_id), str(l2.public_id)], "action": "feature"},
            format="json",
        )
        assert feat_resp.status_code == 200
        assert feat_resp.json()["processed_count"] == 2
        l1.refresh_from_db()
        l2.refresh_from_db()
        assert l1.is_featured is True
        assert l2.is_featured is True

        unfeat_resp = admin_client.post(
            "/api/v1/admin/moderation/listings/bulk-decision/",
            {"public_ids": [str(l1.public_id)], "action": "unfeature"},
            format="json",
        )
        assert unfeat_resp.status_code == 200
        l1.refresh_from_db()
        l2.refresh_from_db()
        assert l1.is_featured is False
        assert l2.is_featured is True
