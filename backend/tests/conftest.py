"""Fixtures de pruebas con datos sintéticos controlados."""

from __future__ import annotations

import io

import pyotp
import pytest
from django.core.cache import cache
from django.core.management import call_command
from PIL import Image
from rest_framework.test import APIClient

from apps.accounts.models import User


@pytest.fixture(autouse=True)
def clear_throttle_and_config_cache():
    cache.clear()
    yield
    cache.clear()


@pytest.fixture()
def seeded_db(db):
    call_command("seed_vertice")
    return db


@pytest.fixture()
def users(seeded_db):
    buyer = User.objects.create_user(
        email="buyer@test.local",
        password="SafePassword!2026#Buy",
        full_name="Lucía Compradora",
        role_slug="buyer",
    )
    seller_a = User.objects.create_user(
        email="seller.a@test.local",
        password="SafePassword!2026#SelA",
        full_name="Marcos Vendedor",
        role_slug="seller",
    )
    seller_b = User.objects.create_user(
        email="seller.b@test.local",
        password="SafePassword!2026#SelB",
        full_name="Nuria Profesional",
        role_slug="seller",
        seller_type="professional",
        company_name="Motor Ibérica S.L.",
    )
    moderator = User.objects.create_user(
        email="mod@test.local",
        password="SafePassword!2026#Mod",
        full_name="Raúl Moderador",
        role_slug="moderator",
    )
    admin = User.objects.create_user(
        email="admin@test.local",
        password="SafePassword!2026#Adm",
        full_name="Sofía Admin",
        role_slug="admin",
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    superadmin = User.objects.create_user(
        email="super@test.local",
        password="SafePassword!2026#Sup",
        full_name="Diego Superadmin",
        role_slug="superadmin",
        is_staff=True,
        is_superuser=True,
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    return {
        "buyer": buyer,
        "seller_a": seller_a,
        "seller_b": seller_b,
        "moderator": moderator,
        "admin": admin,
        "superadmin": superadmin,
    }


def login_api_client(user: User, password: str, *, complete_mfa: bool = True, reauth: bool = False) -> APIClient:
    client = APIClient()
    resp = client.post("/api/v1/auth/login/", {"email": user.email, "password": password}, format="json")
    assert resp.status_code == 200
    data = resp.json()
    if data.get("mfaRequired") and complete_mfa:
        code = pyotp.TOTP(user.mfa_secret).now()
        mfa_resp = client.post("/api/v1/auth/mfa/verify/", {"code": code}, format="json")
        assert mfa_resp.status_code == 200
    if reauth:
        code = pyotp.TOTP(user.mfa_secret).now() if user.mfa_enabled else ""
        r_resp = client.post(
            "/api/v1/auth/reauthenticate/",
            {"password": password, "code": code},
            format="json",
        )
        assert r_resp.status_code == 200
    return client


def make_valid_png_bytes(width: int = 400, height: int = 300) -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (width, height), color=(22, 35, 28))
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture(autouse=True)
def api_policy_defaults_for_tests(settings):
    # La suite histórica llama a endpoints públicos sin sesión y con formularios DRF.
    # Las pruebas específicas de la puerta de API activan estos flags explícitamente.
    settings.API_REQUIRE_AUTH_FOR_ALL = False
    settings.API_REQUIRE_JSON_CONTENT_TYPE = False
