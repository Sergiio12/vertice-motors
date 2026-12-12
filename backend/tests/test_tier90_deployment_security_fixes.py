"""Tier 90: correcciones de despliegue, privacidad y operación."""
from __future__ import annotations

from datetime import timedelta
from io import StringIO

import pytest
from django.core import mail
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import PasswordResetToken, User, UserSession
from apps.audit.models import IdempotencyRecord
from apps.catalog.models import (
    Brand,
    Favorite,
    SellerContactRequest,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import OutboxEvent
from tests.conftest import login_api_client


def _listing(owner, **overrides):
    data = dict(
        owner=owner,
        category=VehicleCategory.objects.get(slug="coches"),
        brand=Brand.objects.get(slug="porsche"),
        model_name="911 Fix",
        title="Porsche 911 Fix",
        year=2022,
        price_eur=125000,
        mileage_km=18000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Vehículo de prueba para las correcciones de seguridad.",
        status="published",
    )
    data.update(overrides)
    return VehicleListing.objects.create(**data)


@pytest.mark.django_db
def test_seed_does_not_overwrite_catalog_edits(seeded_db):
    category = VehicleCategory.objects.get(slug="coches")
    category.name = "Coches del cliente"
    category.save(update_fields=["name"])

    attribute = category.attribute_definitions.get(key="carroceria")
    attribute.label = "Carrocería personalizada"
    attribute.save(update_fields=["label"])

    call_command("seed_vertice")

    category.refresh_from_db()
    attribute.refresh_from_db()
    assert category.name == "Coches del cliente"
    assert attribute.label == "Carrocería personalizada"


@pytest.mark.django_db
def test_password_reset_sends_a_one_use_token(users, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    mail.outbox.clear()
    client = APIClient()

    response = client.post(
        "/api/v1/auth/password-reset/request/",
        {"email": users["buyer"].email},
        format="json",
    )

    assert response.status_code == 200
    assert len(mail.outbox) == 1
    body = mail.outbox[0].body
    assert "Código de recuperación:" in body
    token = body.split("Código de recuperación:", 1)[1].splitlines()[0].strip()

    confirm = client.post(
        "/api/v1/auth/password-reset/confirm/",
        {"token": token, "new_password": "NewSafePassword!2026#Buy"},
        format="json",
    )
    assert confirm.status_code == 200


@pytest.mark.django_db
def test_contact_email_is_forced_to_the_authenticated_account(users):
    listing = _listing(users["seller_a"])
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    response = client.post(
        f"/api/v1/catalog/listings/{listing.slug}/contact/",
        {
            "sender_name": "Nombre visible",
            "sender_email": "otro@example.com",
            "message": "Quiero información de este vehículo, por favor.",
        },
        format="json",
    )

    assert response.status_code == 201
    inquiry = SellerContactRequest.objects.get(listing=listing)
    assert inquiry.sender_email == users["buyer"].email
    assert inquiry.sender_name == "Nombre visible"


@pytest.mark.django_db
def test_inquiries_support_logical_delete_and_restore(users):
    listing = _listing(users["seller_a"])
    inquiry = SellerContactRequest.objects.create(
        listing=listing,
        sender_user=users["buyer"],
        sender_name="Lucía Compradora",
        sender_email=users["buyer"].email,
        message="Consulta que el administrador puede enviar a la papelera.",
    )
    client = login_api_client(users["admin"], "SafePassword!2026#Adm")

    deleted = client.post(f"/api/v1/admin/operations/inquiries/{inquiry.pk}/delete/", {}, format="json")
    assert deleted.status_code == 200
    inquiry.refresh_from_db()
    assert inquiry.deleted_at is not None

    active = client.get("/api/v1/admin/operations/communications/?include_summary=1")
    assert all(row["id"] != inquiry.pk for row in active.json()["inquiries"])

    trash = client.get(
        "/api/v1/admin/operations/communications/?include_summary=1&inquiry_scope=deleted"
    )
    assert any(row["id"] == inquiry.pk and row["is_deleted"] for row in trash.json()["inquiries"])

    restored = client.post(f"/api/v1/admin/operations/inquiries/{inquiry.pk}/restore/", {}, format="json")
    assert restored.status_code == 200
    inquiry.refresh_from_db()
    assert inquiry.deleted_at is None


@pytest.mark.django_db
def test_self_delete_anonymizes_related_personal_data(users):
    listing = _listing(users["seller_a"])
    inquiry = SellerContactRequest.objects.create(
        listing=listing,
        sender_user=users["buyer"],
        sender_name="Lucía Compradora",
        sender_email=users["buyer"].email,
        sender_phone="600123123",
        message="Mensaje privado con datos personales.",
    )
    appointment = ViewingAppointment.objects.create(
        listing=listing,
        requester_user=users["buyer"],
        requester_name="Lucía Compradora",
        requester_email=users["buyer"].email,
        requester_phone="600123123",
        notes="Nota privada",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
    )
    valuation = ValuationReviewRequest.objects.create(
        requester_user=users["buyer"],
        brand_name="Porsche",
        model_name="911",
        year=2022,
        estimated_min_eur=100000,
        estimated_ideal_eur=110000,
        estimated_max_eur=120000,
        requester_name="Lucía Compradora",
        requester_email=users["buyer"].email,
        requester_phone="600123123",
        notes="Nota privada",
    )
    Favorite.objects.create(user=users["buyer"], listing=listing)
    client = login_api_client(users["buyer"], "SafePassword!2026#Buy")

    response = client.post(
        "/api/v1/auth/account/delete/",
        {"password": "SafePassword!2026#Buy"},
        format="json",
    )

    assert response.status_code == 200
    inquiry.refresh_from_db()
    appointment.refresh_from_db()
    valuation.refresh_from_db()
    users["buyer"].refresh_from_db()
    assert users["buyer"].account_status == "deleted"
    assert inquiry.sender_name == "Cuenta eliminada"
    assert inquiry.sender_email.startswith("deleted-")
    assert inquiry.sender_phone == ""
    assert "Mensaje eliminado" in inquiry.message
    assert appointment.status == "cancelled"
    assert appointment.requester_email.startswith("deleted-")
    assert appointment.notes == ""
    assert valuation.status == "archived"
    assert valuation.requester_email.startswith("deleted-")
    assert not Favorite.objects.filter(user=users["buyer"]).exists()


@pytest.mark.django_db
def test_admin_delete_anonymizes_and_preserves_listings(users):
    target = users["seller_a"]
    listing = _listing(target)
    client = login_api_client(users["admin"], "SafePassword!2026#Adm", reauth=True)

    response = client.delete(f"/api/v1/admin/users/{target.public_id}/")

    assert response.status_code == 204
    target.refresh_from_db()
    listing.refresh_from_db()
    assert target.account_status == "deleted"
    assert target.email.startswith("deleted-")
    assert listing.status == "withdrawn"
    assert VehicleListing.objects.filter(pk=listing.pk).exists()


@pytest.mark.django_db
def test_outbox_reclaims_stale_processing_events(users, settings):
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    event = OutboxEvent.objects.create(
        event_type="email.notification",
        recipient=users["buyer"].email,
        payload={"subject": "Prueba", "body": "Cuerpo"},
        status="processing",
        locked_at=timezone.now() - timedelta(minutes=10),
    )

    call_command("process_outbox", "--batch-size", "10")

    event.refresh_from_db()
    assert event.status == "delivered"
    assert event.locked_at is None


@pytest.mark.django_db
def test_outbox_loop_accepts_compose_arguments(users):
    call_command(
        "process_outbox",
        "--loop",
        "--sleep",
        "0",
        "--max-iterations",
        "1",
        "--batch-size",
        "5",
        stdout=StringIO(),
    )


@pytest.mark.django_db
def test_admin_user_directory_paginates(users):
    User.objects.bulk_create(
        [
            User(email=f"page-user-{i}@test.local", full_name=f"Usuario {i}", role_slug="user")
            for i in range(155)
        ]
    )
    client = login_api_client(users["admin"], "SafePassword!2026#Adm")

    first = client.get("/api/v1/admin/users/?page=1")
    second = client.get("/api/v1/admin/users/?page=2")

    assert first.status_code == 200
    assert first.json()["page"] == 1
    assert first.json()["pages"] == 2
    assert first.json()["next"] is True
    assert len(first.json()["results"]) == 100
    assert second.status_code == 200
    assert second.json()["page"] == 2
    assert second.json()["previous"] is True


@pytest.mark.django_db
def test_prune_removes_only_expired_operational_rows(users):
    now = timezone.now()
    old_idem = IdempotencyRecord.objects.create(
        actor_scope="user:test",
        endpoint_scope="test",
        idempotency_key="old",
        payload_hash="x",
        status_code=200,
        response_body={},
        created_at=now - timedelta(days=5),
    )
    old_token = PasswordResetToken.objects.create(
        user=users["buyer"],
        token_hash="a" * 64,
        expires_at=now - timedelta(days=10),
    )
    old_session = UserSession.objects.create(
        session_token="old-session",
        user=users["buyer"],
        expires_at=now - timedelta(days=40),
    )

    call_command("prune_expired_data")

    assert not IdempotencyRecord.objects.filter(pk=old_idem.pk).exists()
    assert not PasswordResetToken.objects.filter(pk=old_token.pk).exists()
    assert not UserSession.objects.filter(pk=old_session.pk).exists()
