import pyotp
import pytest
from django.contrib.auth import get_user_model
from django.contrib.sessions.models import Session
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, UserSession
from apps.audit.models import AuditLog
from apps.audit.services import verify_audit_chain_integrity

User = get_user_model()


def _login_with_mfa(email: str, password: str, secret: str) -> APIClient:
    client = APIClient()
    r1 = client.post(
        "/api/v1/auth/login/",
        {"email": email, "password": password},
        format="json",
    )
    assert r1.status_code == 200
    totp = pyotp.TOTP(secret).now()
    r2 = client.post("/api/v1/auth/mfa/verify/", {"code": totp}, format="json")
    assert r2.status_code == 200
    return client


@pytest.mark.django_db
class TestTier34PeerAdminSessionsAndSecurityPosture:
    def setup_method(self):
        RoleDefinition.objects.update_or_create(
            slug="admin",
            defaults={
                "name": "Administrador",
                "is_system": True,
                "permissions": [
                    "config.view_admin",
                    "security.manage_critical",
                    "users.view_directory",
                    "users.manage_accounts",
                ],
            },
        )
        RoleDefinition.objects.update_or_create(
            slug="user",
            defaults={"name": "Usuario", "is_system": True, "permissions": []},
        )

        self.secret_director = pyotp.random_base32()
        self.director = User.objects.create_user(
            email="directora.t34@vertice.local",
            password="DirT34!StrongPassword#1",
            full_name="Sofía Directora",
            role_slug="admin",
            mfa_enabled=True,
            mfa_secret=self.secret_director,
        )

        self.secret_peer = pyotp.random_base32()
        self.peer_admin = User.objects.create_user(
            email="operador.t34@vertice.local",
            password="PeerT34!StrongPassword#2",
            full_name="Marcos Operador",
            role_slug="admin",
            mfa_enabled=True,
            mfa_secret=self.secret_peer,
        )

        self.regular_user = User.objects.create_user(
            email="cliente.t34@vertice.local",
            password="CliT34!StrongPassword#3",
            full_name="Cliente Normal",
            role_slug="user",
            mfa_enabled=False,
        )

    def test_posture_exposes_peer_admin_sessions_and_actionable_recommendations(self):
        dir_client = _login_with_mfa(
            self.director.email, "DirT34!StrongPassword#1", self.secret_director
        )
        _peer_client = _login_with_mfa(
            self.peer_admin.email, "PeerT34!StrongPassword#2", self.secret_peer
        )

        res = dir_client.get("/api/v1/admin/security/posture/")
        assert res.status_code == 200
        body = res.json()

        assert "activePeerAdminSessions" in body
        peer_rows = body["activePeerAdminSessions"]
        assert len(peer_rows) == 2
        emails = {row["operator_email"] for row in peer_rows}
        assert emails == {"directora.t34@vertice.local", "operador.t34@vertice.local"}

        for row in peer_rows:
            assert "django_session_key" not in row
            assert "ip_hash" not in row
            assert "mfa_secret" not in row

        assert "securityRecommendationsEs" in body
        assert isinstance(body["securityRecommendationsEs"], list)
        assert len(body["securityRecommendationsEs"]) >= 1

    def test_revoke_peer_admin_session_enforces_rbac_step_up_and_audit_chain(self):
        dir_client = _login_with_mfa(
            self.director.email, "DirT34!StrongPassword#1", self.secret_director
        )
        _peer_client = _login_with_mfa(
            self.peer_admin.email, "PeerT34!StrongPassword#2", self.secret_peer
        )

        peer_us = UserSession.objects.get(user=self.peer_admin, is_revoked=False)
        dir_us = UserSession.objects.get(user=self.director, is_revoked=False)
        peer_django_key = peer_us.django_session_key
        assert Session.objects.filter(session_key=peer_django_key).exists()

        # 1) Regular user forbidden
        user_client = APIClient()
        assert (
            user_client.post(
                "/api/v1/auth/login/",
                {"email": self.regular_user.email, "password": "CliT34!StrongPassword#3"},
                format="json",
            ).status_code
            == 200
        )
        r_forbidden = user_client.post(
            f"/api/v1/admin/security/sessions/{peer_us.session_token}/revoke/",
            format="json",
        )
        assert r_forbidden.status_code == 403

        # 2) Admin without step-up reauth gets 403 reauth_required + denied audit log
        r_no_reauth = dir_client.post(
            f"/api/v1/admin/security/sessions/{peer_us.session_token}/revoke/",
            format="json",
        )
        assert r_no_reauth.status_code == 403
        assert r_no_reauth.json()["error"]["code"] == "reauth_required"
        assert AuditLog.objects.filter(
            action="admin_session_revoke_reauth_denied", outcome="denied"
        ).exists()

        # 3) Step-up reauthentication
        r_step = dir_client.post(
            "/api/v1/auth/reauthenticate/",
            {
                "password": "DirT34!StrongPassword#1",
                "code": pyotp.TOTP(self.secret_director).now(),
            },
            format="json",
        )
        assert r_step.status_code == 200

        # 4) Cannot revoke own current session through peer-session endpoint
        r_self = dir_client.post(
            f"/api/v1/admin/security/sessions/{dir_us.session_token}/revoke/",
            format="json",
        )
        assert r_self.status_code == 400
        assert r_self.json()["error"]["code"] == "cannot_revoke_current_here"

        # 5) Revoking peer admin session succeeds, kills Django session, and preserves SHA-256 chain
        r_ok = dir_client.post(
            f"/api/v1/admin/security/sessions/{peer_us.session_token}/revoke/",
            format="json",
        )
        assert r_ok.status_code == 200
        peer_us.refresh_from_db()
        assert peer_us.is_revoked is True
        assert not Session.objects.filter(session_key=peer_django_key).exists()
        assert AuditLog.objects.filter(
            action="admin_session_revoked", outcome="success"
        ).exists()
        assert verify_audit_chain_integrity()["valid"] is True
