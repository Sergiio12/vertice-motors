import pytest
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from rest_framework.test import APIClient

from apps.accounts.models import UserSession
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity

User = get_user_model()


@pytest.mark.django_db
class TestTier35PasswordChangeAndSessionSecurity:
    def test_password_change_requires_auth_and_rejects_wrong_or_weak_passwords(self):
        anon = APIClient()
        unauth_res = anon.post(
            "/api/v1/auth/password/change/",
            {"current_password": "x", "new_password": "NewStrongPassword!2026"},
            format="json",
        )
        assert unauth_res.status_code in (401, 403)

        user = User.objects.create_user(
            email="driver.t35@vertice.local",
            password="InitialPassword!2026",
            full_name="Driver T35",
            role_slug="user",
        )
        client = APIClient()
        login_res = client.post(
            "/api/v1/auth/login/",
            {"email": user.email, "password": "InitialPassword!2026"},
            format="json",
        )
        assert login_res.status_code == 200

        # Wrong current password -> 400 + denied audit log
        wrong_res = client.post(
            "/api/v1/auth/password/change/",
            {"current_password": "WrongPassword!999", "new_password": "UpdatedStrongPassword!2026"},
            format="json",
        )
        assert wrong_res.status_code == 400
        assert wrong_res.json()["error"]["code"] == "invalid_current_password"
        assert AuditLog.objects.filter(
            actor_id=user.id, action="password_change_denied", outcome="denied"
        ).exists()

        # Reusing identical password -> 400
        same_res = client.post(
            "/api/v1/auth/password/change/",
            {"current_password": "InitialPassword!2026", "new_password": "InitialPassword!2026"},
            format="json",
        )
        assert same_res.status_code == 400
        assert same_res.json()["error"]["code"] == "password_unchanged"

        # Weak password (< 10 chars) -> 400
        weak_res = client.post(
            "/api/v1/auth/password/change/",
            {"current_password": "InitialPassword!2026", "new_password": "Short1!"},
            format="json",
        )
        assert weak_res.status_code == 400
        assert weak_res.json()["error"]["code"] == "weak_password"

    def test_password_change_rotates_session_revokes_other_devices_and_audits(self):
        user = User.objects.create_user(
            email="owner.t35@vertice.local",
            password="OldSafePassword!2026",
            full_name="Propietario T35",
            role_slug="user",
        )
        primary_client = APIClient()
        peer_client = APIClient()

        r1 = primary_client.post(
            "/api/v1/auth/login/",
            {"email": user.email, "password": "OldSafePassword!2026"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
        )
        assert r1.status_code == 200

        r2 = peer_client.post(
            "/api/v1/auth/login/",
            {"email": user.email, "password": "OldSafePassword!2026"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
        )
        assert r2.status_code == 200

        peer_us = (
            UserSession.objects.filter(user=user, is_revoked=False)
            .order_by("-created_at")
            .first()
        )
        assert peer_us is not None
        old_peer_django_key = peer_us.django_session_key
        assert Session.objects.filter(session_key=old_peer_django_key).exists()

        # Primary device changes password
        chg_res = primary_client.post(
            "/api/v1/auth/password/change/",
            {
                "current_password": "OldSafePassword!2026",
                "new_password": "BrandNewSafePassword!2026",
            },
            format="json",
        )
        assert chg_res.status_code == 200
        body = chg_res.json()
        assert body["updated"] is True
        assert body["revoked_other_sessions"] == 1
        assert "csrfToken" in body

        # Primary device remains authenticated seamlessly
        me_primary = primary_client.get("/api/v1/auth/me/")
        assert me_primary.status_code == 200
        assert me_primary.json()["authenticated"] is True

        # Peer device's UserSession is revoked AND its Django Session row is deleted
        peer_us.refresh_from_db()
        assert peer_us.is_revoked is True
        assert not Session.objects.filter(session_key=old_peer_django_key).exists()

        # Peer device is no longer authenticated
        me_peer = peer_client.get("/api/v1/auth/me/")
        assert me_peer.status_code == 200
        assert me_peer.json()["authenticated"] is False

        # Old password rejected, new password accepted
        fresh_client = APIClient()
        assert (
            fresh_client.post(
                "/api/v1/auth/login/",
                {"email": user.email, "password": "OldSafePassword!2026"},
                format="json",
            ).status_code
            == 401
        )
        assert (
            fresh_client.post(
                "/api/v1/auth/login/",
                {"email": user.email, "password": "BrandNewSafePassword!2026"},
                format="json",
            ).status_code
            == 200
        )

        # Immutable SHA-256 audit chain verified
        assert AuditLog.objects.filter(
            actor_id=user.id, action="password_changed", outcome="success"
        ).exists()
        chain = verify_audit_chain_integrity()
        assert chain["valid"] is True
