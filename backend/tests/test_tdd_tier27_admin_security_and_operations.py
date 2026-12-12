"""Suite TDD Tier 27: Blindaje en profundidad del panel de administración y operaciones ejecutivas."""
from __future__ import annotations

from datetime import timedelta

import pyotp
import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User, UserSession
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import Brand, ListingAbuseReport, VehicleCategory, VehicleListing
from apps.platform_config.services import save_draft_section
from tests.conftest import login_api_client


def _create_pending_listing(owner: User, suffix: str) -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    return VehicleListing.objects.create(
        owner=owner,
        category=cat,
        brand=brand,
        model_name=f"911 Carrera {suffix}",
        title=f"Porsche 911 Carrera {suffix}",
        year=2024,
        price_eur=138000,
        mileage_km=9400,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad nacional revisada con libro completo e historial trazable de mantenimiento.",
        status="pending_moderation",
    )


@pytest.mark.django_db
def test_admin_config_publish_rollback_and_discard_enforce_granular_permissions(users):
    admin = users["admin"]
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # Admin real guarda un cambio en borrador y publica v2 para que exista historial
    save_draft_section(actor=admin, section_key="visual_identity", updates={"brand_tagline": "Edición VÉRTICE"})
    pub_ok = admin_client.post(
        "/api/v1/admin/config/publish/",
        {"change_summary": "Versión inicial verificada"},
        format="json",
    )
    assert pub_ok.status_code == 200

    # Dejar un nuevo borrador pendiente en visual_identity
    save_draft_section(actor=admin, section_key="visual_identity", updates={"brand_tagline": "Borrador protegido"})

    # Operador con solo lectura de panel (`config.view_admin`) sin `config.publish` ni `config.edit_visual`
    viewer = User.objects.create_user(
        email="viewer-only@vertice.test",
        password="SafePassword!2026#View",
        full_name="Auditor Solo Lectura",
        role_slug="user",
        custom_permissions=["config.view_admin"],
    )
    viewer_client = login_api_client(viewer, "SafePassword!2026#View")

    assert viewer_client.get("/api/v1/admin/config/").status_code == 200
    assert viewer_client.post("/api/v1/admin/config/publish/", {}, format="json").status_code == 403
    assert viewer_client.post("/api/v1/admin/config/rollback/1/", {}, format="json").status_code == 403
    assert viewer_client.post("/api/v1/admin/config/discard/", {}, format="json").status_code == 403

    assert AuditLog.objects.filter(domain="config", action="config_publish_denied", outcome="denied").exists()
    assert AuditLog.objects.filter(domain="config", action="config_rollback_denied", outcome="denied").exists()
    assert AuditLog.objects.filter(domain="config", action="config_discard_denied", outcome="denied").exists()


@pytest.mark.django_db
def test_admin_denied_requests_logged_and_hardened_headers_present(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    for method, url in [
        ("get", "/api/v1/admin/users/"),
        ("get", "/api/v1/admin/security/posture/"),
        ("post", "/api/v1/admin/moderation/listings/bulk-decision/"),
    ]:
        resp = getattr(buyer_client, method)(url, format="json")
        assert resp.status_code == 403

    assert AuditLog.objects.filter(
        domain="security",
        action="admin_permission_denied",
        actor=users["buyer"],
        outcome="denied",
    ).count() >= 3

    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    ok_resp = admin_client.get("/api/v1/admin/security/posture/")
    assert ok_resp.status_code == 200
    assert ok_resp["Cache-Control"] == "no-store, private"
    assert "noindex" in ok_resp["X-Robots-Tag"]
    assert ok_resp["Cross-Origin-Opener-Policy"] == "same-origin"
    assert ok_resp["Cross-Origin-Resource-Policy"] == "same-origin"
    assert ok_resp["X-Permitted-Cross-Domain-Policies"] == "none"

    posture = ok_resp.json()
    raw_json = ok_resp.content.decode("utf-8")
    assert posture["protectionSummary"]["mfaSatisfied"] is True
    assert posture["protectionSummary"]["reauthenticatedRecently"] is True
    assert posture["protectionSummary"]["reauthRemainingSeconds"] > 0
    assert posture["auditHealth"]["valid"] is True
    assert len(posture["recentAlerts"]) >= 1
    assert "mfa_secret" not in raw_json
    assert "SECRET_KEY" not in raw_json


@pytest.mark.django_db
def test_reauthenticate_rotates_session_key_and_unlocks_manual_locked_admin_session(users):
    admin = users["admin"]
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=False)

    me_before = admin_client.get("/api/v1/auth/me/").json()
    assert me_before["mfaSatisfied"] is True
    assert me_before["reauthenticatedRecently"] is False
    assert me_before["reauthRemainingSeconds"] == 0

    # Bloqueo manual de consola administrativa en 1 clic
    lock_resp = admin_client.post("/api/v1/admin/security/lock-session/", {}, format="json")
    assert lock_resp.status_code == 200
    assert lock_resp.json()["locked"] is True
    assert lock_resp.json()["mfaSatisfied"] is False

    # Tras bloquear la consola, /auth/me/ informa mfaSatisfied=False y cualquier endpoint /admin/* rechaza con 403
    me_locked = admin_client.get("/api/v1/auth/me/").json()
    assert me_locked["authenticated"] is True
    assert me_locked["mfaSatisfied"] is False
    assert admin_client.get("/api/v1/admin/config/").status_code == 403
    assert AuditLog.objects.filter(domain="security", action="admin_mfa_unverified_denied", outcome="denied").exists()

    old_session_key = admin_client.session.session_key
    totp_code = pyotp.TOTP(admin.ensure_mfa_secret()).now()
    reauth_resp = admin_client.post(
        "/api/v1/auth/reauthenticate/",
        {"password": "SafePassword!2026#Adm", "code": totp_code},
        format="json",
    )
    assert reauth_resp.status_code == 200
    body = reauth_resp.json()
    assert body["reauthenticated"] is True
    assert body["mfaSatisfied"] is True
    assert body["reauthRemainingSeconds"] > 0

    # Anti-session-fixation: la clave de sesión de Django rota al elevar/desbloquear privilegios
    new_session_key = admin_client.session.session_key
    assert new_session_key and new_session_key != old_session_key
    tracked = UserSession.objects.filter(user=admin, is_revoked=False).latest("created_at")
    assert tracked.django_session_key == new_session_key
    assert tracked.mfa_verified is True

    # El acceso administrativo vuelve a estar operativo
    assert admin_client.get("/api/v1/admin/config/").status_code == 200
    assert verify_audit_chain_integrity()["valid"] is True


@pytest.mark.django_db
def test_admin_idle_timeout_and_user_agent_context_binding_block_hijacked_or_stale_sessions(users):
    admin = users["admin"]

    # 1. Caducidad por inactividad administrativa (`admin_idle_timeout_minutes` = 30 por defecto)
    idle_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=False)
    tracked_idle = UserSession.objects.get(session_token=idle_client.session["vm_tracked_session_id"])
    UserSession.objects.filter(pk=tracked_idle.pk).update(last_seen_at=timezone.now() - timedelta(minutes=45))

    stale_resp = idle_client.get("/api/v1/admin/config/")
    assert stale_resp.status_code == 403
    assert stale_resp.json()["error"]["code"] == "admin_mfa_idle_locked"
    assert AuditLog.objects.filter(domain="security", action="admin_session_idle_locked", outcome="denied").exists()

    # 2. Detección de secuestro de sesión por discrepancia de User-Agent en rutas /api/v1/admin/
    ua_client = APIClient(HTTP_USER_AGENT="Mozilla/5.0 (Macintosh; Showroom Console)")
    r_login = ua_client.post(
        "/api/v1/auth/login/",
        {"email": admin.email, "password": "SafePassword!2026#Adm"},
        format="json",
    )
    assert r_login.status_code == 200
    code = pyotp.TOTP(admin.ensure_mfa_secret()).now()
    r_mfa = ua_client.post("/api/v1/auth/mfa/verify/", {"code": code}, format="json")
    assert r_mfa.status_code == 200
    assert ua_client.get("/api/v1/admin/config/", HTTP_USER_AGENT="Mozilla/5.0 (Macintosh; Showroom Console)").status_code == 200

    hijack_resp = ua_client.get("/api/v1/admin/config/", HTTP_USER_AGENT="curl/8.6.0-stolen-cookie")
    assert hijack_resp.status_code == 401
    assert hijack_resp.json()["error"]["code"] == "session_context_mismatch"
    assert AuditLog.objects.filter(domain="security", action="admin_session_ua_mismatch", outcome="denied").exists()


@pytest.mark.django_db
def test_admin_revoke_user_sessions_and_deleting_second_admin_requires_reauth(users):
    admin = users["admin"]
    seller = users["seller_a"]

    seller_client = login_api_client(seller, "SafePassword!2026#SelA")
    assert seller_client.get("/api/v1/seller/listings/").status_code == 200

    admin_no_reauth = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=False)
    rev_resp = admin_no_reauth.post(f"/api/v1/admin/users/{seller.public_id}/revoke-sessions/", {}, format="json")
    assert rev_resp.status_code == 200
    assert rev_resp.json()["revoked_count"] >= 1

    # El vendedor mantiene su cuenta activa, pero su sesión previa queda inmediatamente invalidada
    seller.refresh_from_db()
    assert seller.account_status == "active"
    assert seller_client.get("/api/v1/seller/listings/").status_code in (401, 403)

    # Eliminar una segunda cuenta de administrador exige reautenticación reciente
    second_admin = User.objects.create_user(
        email="admin2@vertice.test",
        password="SafePassword!2026#Adm2",
        full_name="Segundo Administrador",
        role_slug="admin",
        is_staff=True,
    )
    del_without_reauth = admin_no_reauth.delete(f"/api/v1/admin/users/{second_admin.public_id}/")
    assert del_without_reauth.status_code == 403
    assert del_without_reauth.json()["error"]["code"] == "reauth_required"

    admin_reauth = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    del_with_reauth = admin_reauth.delete(f"/api/v1/admin/users/{second_admin.public_id}/")
    assert del_with_reauth.status_code == 204
    second_admin.refresh_from_db()
    assert second_admin.account_status == "deleted"
    assert not second_admin.is_active


@pytest.mark.django_db
def test_moderation_decision_payload_compat_bulk_decision_and_report_listing_action(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=False)
    seller = users["seller_a"]

    l1 = _create_pending_listing(seller, "GTS-Uno")
    l2 = _create_pending_listing(seller, "GTS-Dos")
    l3 = _create_pending_listing(seller, "GTS-Tres")

    # 1. Compatibilidad con payload `{decision: "approve"}` usado desde UI
    single_resp = admin_client.post(
        f"/api/v1/admin/moderation/listings/{l1.public_id}/decision/",
        {"decision": "approve", "notes": "Aprobado en revisión individual."},
        format="json",
    )
    assert single_resp.status_code == 200
    l1.refresh_from_db()
    assert l1.status == "published"

    # 2. Moderación masiva en lote (`bulk-decision`)
    bulk_resp = admin_client.post(
        "/api/v1/admin/moderation/listings/bulk-decision/",
        {
            "public_ids": [str(l2.public_id), str(l3.public_id)],
            "action": "approve",
            "notes": "Lote verificado y publicado.",
        },
        format="json",
    )
    assert bulk_resp.status_code == 200
    assert bulk_resp.json()["processed_count"] == 2
    l2.refresh_from_db()
    l3.refresh_from_db()
    assert l2.status == "published"
    assert l3.status == "published"
    assert AuditLog.objects.filter(domain="moderation", action="bulk_listing_approve").exists()

    # 3. Resolución de aviso de usuario con retirada simultánea del anuncio infractor
    rep = ListingAbuseReport.objects.create(
        listing=l1,
        reporter_user=users["buyer"],
        reason="fraud_suspected",
        details="El importe anunciado no coincide con las condiciones comunicadas.",
    )
    rep_resp = admin_client.patch(
        f"/api/v1/admin/moderation/reports/{rep.public_id}/",
        {
            "status": "upheld",
            "resolution_notes": "Anuncio retirado cautelarmente por discrepancia documental.",
            "listing_action": "withdraw",
        },
        format="json",
    )
    assert rep_resp.status_code == 200
    l1.refresh_from_db()
    assert l1.status == "withdrawn"
    assert verify_audit_chain_integrity()["valid"] is True
