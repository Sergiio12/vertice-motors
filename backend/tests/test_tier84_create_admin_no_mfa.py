"""Tier 84: creación de administradores sin 2FA mediante comando y PS1."""

from __future__ import annotations

from io import StringIO

import pytest
from django.contrib.auth.hashers import check_password
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.platform_config.services import get_published_section


@pytest.mark.django_db
def test_create_admin_without_mfa_sets_role_clears_mfa_and_disables_policy():
    email = "admin.tier84@test.local"
    password = "Vt!Tier84-Secure#2026"
    output = StringIO()

    call_command(
        "create_admin_no_mfa",
        email=email,
        password=password,
        full_name="Administrador Tier 84",
        disable_admin_mfa_policy=True,
        stdout=output,
    )

    user = User.objects.get(email=email)
    assert user.role_slug == "admin"
    assert user.is_staff is True
    assert user.is_superuser is True
    assert user.mfa_enabled is False
    assert user.mfa_secret == ""
    assert user.mfa_backup_codes.count() == 0
    assert check_password(password, user.password)
    assert get_published_section("security_critical")["require_admin_mfa"] is False
    assert AuditLog.objects.filter(action="admin_created_cli_no_mfa").exists()
    assert "PASSWORD=" in output.getvalue()
    assert "MFA_ENABLED=False" in output.getvalue()


@pytest.mark.django_db
def test_create_admin_without_mfa_can_log_in_without_second_factor():
    from rest_framework.test import APIClient

    email = "admin.tier84.login@test.local"
    password = "Vt!Tier84-Login#2026"

    call_command(
        "create_admin_no_mfa",
        email=email,
        password=password,
        disable_admin_mfa_policy=True,
        stdout=StringIO(),
    )

    client = APIClient()
    response = client.post("/api/v1/auth/login/", {"email": email, "password": password}, format="json")

    assert response.status_code == 200
    assert response.json()["authenticated"] is True
    assert response.json()["mfaRequired"] is False
    assert response.json()["user"]["mfa_enabled"] is False
    assert response.json()["user"]["role_slug"] == "admin"


@pytest.mark.django_db
@override_settings(IS_PRODUCTION=True)
def test_create_admin_without_mfa_is_blocked_in_production_without_explicit_flag():
    with pytest.raises(CommandError):
        call_command(
            "create_admin_no_mfa",
            email="admin.tier84.prod@test.local",
            password="Vt!Tier84-Prod#2026",
            stdout=StringIO(),
        )


@pytest.mark.django_db
def test_create_admin_without_mfa_rejects_short_passwords():
    with pytest.raises(CommandError):
        call_command(
            "create_admin_no_mfa",
            email="admin.tier84.short@test.local",
            password="corta",
            stdout=StringIO(),
        )
