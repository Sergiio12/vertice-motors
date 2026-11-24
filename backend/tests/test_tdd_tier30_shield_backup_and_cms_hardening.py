"""
Suite TDD Tier 30 — Escudo de Modo Solo Lectura, Exportación Auditada de Ajustes,
Throttle en Configuración/Aviso Interno y Blindaje CMS contra Ofuscación Unicode/HTML.
"""
from __future__ import annotations

import pyotp
import pytest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity
from apps.legal_internal.views import AdminDeveloperLiabilityNoticeView
from apps.platform_config.views import (
    AdminConfigDiscardDraftView,
    AdminConfigPublishView,
    AdminConfigRollbackView,
    AdminConfigSectionDraftView,
)
from tests.conftest import login_api_client
from vertice_config.throttles import AdminActionThrottle


def _reauthenticate_admin(client, admin_user: User, password: str) -> None:
    payload: dict[str, str] = {"password": password}
    if admin_user.mfa_enabled and admin_user.mfa_secret:
        payload["code"] = pyotp.TOTP(admin_user.mfa_secret).now()
    res = client.post("/api/v1/auth/reauthenticate/", payload, format="json")
    assert res.status_code == 200


@pytest.mark.django_db
class TestTier30ShieldBackupAndCmsHardening:
    def test_emergency_read_only_shield_requires_reauth_preserves_unrelated_draft_and_blocks_writes(self, users):
        buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        assert buyer_client.post("/api/v1/admin/security/read-only-shield/", {"enabled": True}, format="json").status_code == 403

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")

        # Guardar primero un cambio en borrador no relacionado en Identidad visual
        draft_res = admin_client.patch(
            "/api/v1/admin/config/sections/visual_identity/",
            {"values": {"brand_tagline": "Borrador pendiente Tier 30"}},
            format="json",
        )
        assert draft_res.status_code == 200

        # Sin reautenticación reciente debe rechazarse con 403 reauth_required y auditarse
        no_reauth = admin_client.post(
            "/api/v1/admin/security/read-only-shield/",
            {"enabled": True},
            format="json",
        )
        assert no_reauth.status_code == 403
        assert no_reauth.json()["error"]["code"] == "reauth_required"
        assert AuditLog.objects.filter(
            domain="security",
            action="read_only_shield_reauth_denied",
            outcome="denied",
        ).exists()

        # Con reautenticación activa el escudo sin publicar prematuramente el borrador visual
        _reauthenticate_admin(admin_client, users["admin"], "SafePassword!2026#Adm")
        enable_res = admin_client.post(
            "/api/v1/admin/security/read-only-shield/",
            {"enabled": True},
            format="json",
        )
        assert enable_res.status_code == 200
        body = enable_res.json()
        assert body["readOnlyMarketplace"] is True

        hub = admin_client.get("/api/v1/admin/config/").json()
        assert hub["published"]["operational"]["read_only_marketplace"] is True
        assert hub["published"]["visual_identity"]["brand_tagline"] != "Borrador pendiente Tier 30"
        assert hub["draft"]["visual_identity"]["brand_tagline"] == "Borrador pendiente Tier 30"
        assert hub["hasUnpublishedChanges"] is True

        # Un vendedor no puede crear anuncios mientras el escudo de solo lectura esté activo
        seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
        blocked_create = seller_client.post(
            "/api/v1/seller/listings/",
            {
                "category_slug": "coches",
                "brand_slug": "porsche",
                "model_name": "911 Bloqueado",
                "year": 2024,
                "price_eur": 120000,
                "mileage_km": 5000,
                "fuel_type": "gasolina",
                "transmission": "automatico",
                "power_cv": 385,
                "province": "Madrid",
                "city": "Madrid",
                "description": "Intento durante modo solo lectura.",
            },
            format="json",
        )
        assert blocked_create.status_code == 403

        # Desactivar el escudo restablece la operativa normal y mantiene cadena de auditoría íntegra
        disable_res = admin_client.post(
            "/api/v1/admin/security/read-only-shield/",
            {"enabled": False},
            format="json",
        )
        assert disable_res.status_code == 200
        assert disable_res.json()["readOnlyMarketplace"] is False
        assert verify_audit_chain_integrity()["valid"] is True

    def test_admin_config_snapshot_export_is_permission_scoped_no_store_and_audited(self, users):
        buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        assert buyer_client.get("/api/v1/admin/config/export-snapshot/").status_code == 403

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        res = admin_client.get("/api/v1/admin/config/export-snapshot/")
        assert res.status_code == 200
        assert "no-store" in res["Cache-Control"]
        payload = res.json()
        assert "publishedVersion" in payload
        assert "exportedAt" in payload
        assert "visual_identity" in payload["sections"]
        assert AuditLog.objects.filter(domain="config", action="config_snapshot_exported").exists()

    def test_internal_notice_denied_reauth_is_audited_and_config_views_have_admin_throttle(self, users):
        for view_cls in (
            AdminConfigSectionDraftView,
            AdminConfigPublishView,
            AdminConfigDiscardDraftView,
            AdminConfigRollbackView,
            AdminDeveloperLiabilityNoticeView,
        ):
            assert AdminActionThrottle in getattr(view_cls, "throttle_classes", [])

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        denied = admin_client.put(
            "/api/v1/admin/internal-legal-notice/",
            {
                "title": "AVISO INTERNO PARA ADMINISTRADORES — USO Y RESPONSABILIDAD",
                "body": "Intento sin reautenticación reciente.",
                "change_reason": "Prueba de auditoría",
            },
            format="json",
        )
        assert denied.status_code == 403
        assert denied.json()["error"]["code"] == "reauth_required"
        assert AuditLog.objects.filter(
            domain="legal_internal",
            action="internal_notice_reauth_denied",
            outcome="denied",
        ).exists()

    def test_cms_faq_and_pages_reject_entity_encoded_and_unicode_obfuscated_xss(self, users):
        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")

        obfuscated_entity = admin_client.post(
            "/api/v1/admin/cms/faqs/",
            {
                "question": "¿Cómo reservar cita?",
                "answer": "Pulse java&#x09;script:alert(1) aquí",
                "display_order": 1,
                "is_visible": True,
            },
            format="json",
        )
        assert obfuscated_entity.status_code == 400

        obfuscated_fullwidth = admin_client.post(
            "/api/v1/admin/cms/faqs/",
            {
                "question": "＜script＞alert(1)＜/script＞",
                "answer": "Respuesta normal",
                "display_order": 2,
                "is_visible": True,
            },
            format="json",
        )
        assert obfuscated_fullwidth.status_code == 400
