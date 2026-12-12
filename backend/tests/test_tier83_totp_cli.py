"""Tier 83: generador interno de códigos TOTP para soporte controlado."""

from __future__ import annotations

from io import StringIO

import pyotp
import pytest
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings

from apps.audit.models import AuditLog


@pytest.mark.django_db
def test_generate_totp_from_secret_outputs_a_valid_six_digit_code():
    secret = pyotp.random_base32()
    output = StringIO()

    call_command("generate_totp", secret=secret, stdout=output)

    rendered = output.getvalue()
    assert "Código:" in rendered
    assert pyotp.TOTP(secret).now() in rendered


@pytest.mark.django_db
def test_generate_totp_for_user_requires_confirmation(users):
    with pytest.raises(CommandError):
        call_command("generate_totp", email=users["admin"].email, stdout=StringIO())


@pytest.mark.django_db
def test_generate_totp_for_user_outputs_code_and_is_audited(users):
    output = StringIO()

    call_command(
        "generate_totp",
        email=users["admin"].email,
        confirm=True,
        stdout=output,
    )

    rendered = output.getvalue()
    assert "Código:" in rendered
    assert pyotp.TOTP(users["admin"].mfa_secret).now() in rendered
    assert AuditLog.objects.filter(action="totp_code_generated_cli").exists()


@pytest.mark.django_db
def test_generate_totp_rejects_users_without_mfa_and_invalid_secrets(users):
    with pytest.raises(CommandError):
        call_command("generate_totp", email=users["buyer"].email, confirm=True, stdout=StringIO())

    with pytest.raises(CommandError):
        call_command("generate_totp", secret="NO-ES-BASE32", stdout=StringIO())

    suspended = users["admin"]
    suspended.account_status = "suspended"
    suspended.save(update_fields=["account_status"])
    with pytest.raises(CommandError):
        call_command("generate_totp", email=suspended.email, confirm=True, stdout=StringIO())


@pytest.mark.django_db
@override_settings(IS_PRODUCTION=True)
def test_generate_totp_for_user_is_blocked_in_production_without_explicit_flag(users):
    with pytest.raises(CommandError):
        call_command(
            "generate_totp",
            email=users["admin"].email,
            confirm=True,
            stdout=StringIO(),
        )
