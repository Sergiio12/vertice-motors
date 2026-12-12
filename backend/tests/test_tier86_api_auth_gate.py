"""Tier 86: puerta de autenticación global de la API y tipos de contenido estrictos."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from tests.conftest import login_api_client


@pytest.mark.django_db
def test_api_gate_rejects_anonymous_catalog_but_allows_public_bootstrap(users, settings):
    settings.API_REQUIRE_AUTH_FOR_ALL = True

    anonymous = APIClient()
    denied = anonymous.get("/api/v1/catalog/listings/")
    assert denied.status_code == 401
    assert denied.json()["error"]["code"] == "authentication_required"

    config = anonymous.get("/api/v1/config/public/")
    assert config.status_code == 200

    legal = anonymous.get("/api/v1/cms/pages/privacidad/")
    assert legal.status_code == 200

    login = anonymous.post(
        "/api/v1/auth/login/",
        {"email": users["buyer"].email, "password": "SafePassword!2026#Buy"},
        format="json",
    )
    assert login.status_code == 200
    assert login.json()["authenticated"] is True


@pytest.mark.django_db
def test_api_gate_allows_authenticated_catalog_access(users, settings):
    settings.API_REQUIRE_AUTH_FOR_ALL = True
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    response = client.get("/api/v1/catalog/listings/")

    assert response.status_code == 200
    assert "results" in response.json()


@pytest.mark.django_db
def test_api_gate_requires_json_or_upload_multipart(users, settings):
    settings.API_REQUIRE_AUTH_FOR_ALL = True
    settings.API_REQUIRE_JSON_CONTENT_TYPE = True
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    form = client.post(
        "/api/v1/auth/reauthenticate/",
        {"password": "SafePassword!2026#Buy"},
        content_type="application/x-www-form-urlencoded",
    )
    assert form.status_code == 415
    assert form.json()["error"]["code"] == "unsupported_media_type"

    multipart = client.post(
        "/api/v1/auth/reauthenticate/",
        {"password": "SafePassword!2026#Buy"},
        format="multipart",
    )
    assert multipart.status_code == 415


@pytest.mark.django_db
def test_api_gate_rejects_suspended_account(users, settings):
    settings.API_REQUIRE_AUTH_FOR_ALL = True
    from apps.accounts.models import User

    user = users["buyer"]
    User.objects.filter(pk=user.pk).update(account_status="suspended")
    client = APIClient()
    client.force_login(user)

    response = client.get("/api/v1/catalog/listings/")

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "account_inactive"
