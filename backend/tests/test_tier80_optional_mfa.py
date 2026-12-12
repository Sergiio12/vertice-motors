"""Tier 80: doble factor TOTP opcional, activable desde ajustes y gobernado por la política publicada."""

from __future__ import annotations

import pyotp
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.platform_config.services import publish_current_draft, save_draft_section
from tests.conftest import login_api_client

BUYER_PASSWORD = "SafePassword!2026#Buy"


def test_admin_without_mfa_logs_in_when_policy_is_optional(users):
    admin = User.objects.create_user(
        email="admin.optional@test.local",
        password="SafePassword!2026#Opt",
        full_name="Admin Opcional",
        role_slug="admin",
    )
    client = APIClient()
    resp = client.post(
        "/api/v1/auth/login/",
        {"email": admin.email, "password": "SafePassword!2026#Opt"},
        format="json",
    )
    assert resp.status_code == 200
    assert resp.json()["authenticated"] is True
    assert resp.json()["mfaRequired"] is False


def test_regular_user_can_enable_verify_and_disable_optional_mfa(users):
    user = users["buyer"]
    client = login_api_client(user, BUYER_PASSWORD)

    denied = client.post("/api/v1/auth/mfa/setup/", {}, format="json")
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "reauth_required"

    reauth = client.post("/api/v1/auth/reauthenticate/", {"password": BUYER_PASSWORD}, format="json")
    assert reauth.status_code == 200

    setup = client.post("/api/v1/auth/mfa/setup/", {}, format="json")
    assert setup.status_code == 200
    secret = setup.json()["manualEntryKey"]
    assert setup.json()["provisioningUri"].startswith("otpauth://totp/")

    bad = client.post("/api/v1/auth/mfa/enable/", {"code": "000000"}, format="json")
    assert bad.status_code == 401

    enabled = client.post(
        "/api/v1/auth/mfa/enable/",
        {"code": pyotp.TOTP(secret).now()},
        format="json",
    )
    assert enabled.status_code == 200
    assert len(enabled.json()["backup_codes"]) == 8
    user.refresh_from_db()
    assert user.mfa_enabled is True

    fresh = APIClient()
    login = fresh.post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": BUYER_PASSWORD},
        format="json",
    )
    assert login.status_code == 200
    assert login.json()["mfaRequired"] is True
    assert login.json()["mfaSetupRequired"] is False
    verified = fresh.post(
        "/api/v1/auth/mfa/verify/",
        {"code": pyotp.TOTP(secret).now()},
        format="json",
    )
    assert verified.status_code == 200
    assert verified.json()["mfaSatisfied"] is True

    reauth = fresh.post(
        "/api/v1/auth/reauthenticate/",
        {"password": BUYER_PASSWORD, "code": pyotp.TOTP(secret).now()},
        format="json",
    )
    assert reauth.status_code == 200
    disabled = fresh.post("/api/v1/auth/mfa/disable/", {}, format="json")
    assert disabled.status_code == 200
    user.refresh_from_db()
    assert user.mfa_enabled is False
    assert user.mfa_secret == ""

    final_login = APIClient().post(
        "/api/v1/auth/login/",
        {"email": user.email, "password": BUYER_PASSWORD},
        format="json",
    )
    assert final_login.status_code == 200
    assert final_login.json()["mfaRequired"] is False


def test_policy_can_require_mfa_for_admin_and_blocks_disabling(users):
    admin = users["superadmin"]
    save_draft_section(
        actor=admin,
        section_key="security_critical",
        updates={"require_admin_mfa": True},
    )
    publish_current_draft(actor=admin, change_summary="Prueba de política MFA administrativa opcional.")
    admin.refresh_from_db()
    assert admin.requires_admin_mfa() is True

    client = login_api_client(admin, "SafePassword!2026#Sup", reauth=True)
    resp = client.post("/api/v1/auth/mfa/disable/", {}, format="json")
    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "mfa_required_by_policy"
