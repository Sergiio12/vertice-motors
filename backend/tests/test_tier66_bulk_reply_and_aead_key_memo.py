"""Tier 66 — Respuesta masiva del vendedor en 1 clic y derivación AEAD memorizada."""

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

import vertice_config.crypto as crypto
from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import (
    Brand,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import InAppNotification
from apps.platform_config.services import get_published_bundle
from tests.conftest import login_api_client


@pytest.fixture
def tier66_setup(db):
    cache.clear()
    cat, _ = VehicleCategory.objects.get_or_create(slug="coches", defaults={"name": "Coches", "is_active": True})
    porsche, _ = Brand.objects.get_or_create(slug="porsche", defaults={"name": "Porsche", "is_active": True})

    seller = User.objects.create_user(
        email="seller66@verticemotors.es",
        password="SellerPassword66!Secure",
        full_name="Marta Vendedora",
        role_slug="user",
        email_verified=True,
    )
    other_seller = User.objects.create_user(
        email="other66@verticemotors.es",
        password="OtherPassword66!Secure",
        full_name="Pablo Vendedor",
        role_slug="user",
        email_verified=True,
    )
    buyer = User.objects.create_user(
        email="buyer66@verticemotors.es",
        password="BuyerPassword66!Secure",
        full_name="Lucia Compradora",
        role_slug="user",
        email_verified=True,
    )

    base = dict(
        category=cat,
        brand=porsche,
        model_name="Macan GTS",
        year=2023,
        mileage_km=18400,
        power_cv=440,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        status="published",
        description="Unidad con mantenimiento oficial al día y libro de revisiones completo.",
    )
    mine = []
    for idx in range(3):
        mine.append(
            VehicleListing.objects.create(
                owner=seller,
                title=f"Porsche Macan GTS #{idx}",
                slug=f"porsche-macan-gts-t66-{idx}",
                price_eur=89000 + idx * 1000,
                **base,
            )
        )
    foreign = VehicleListing.objects.create(
        owner=other_seller,
        title="Porsche Cayenne S",
        slug="porsche-cayenne-s-t66",
        price_eur=99900,
        **base,
    )

    for idx, listing in enumerate(mine):
        SellerContactRequest.objects.create(
            listing=listing,
            sender_user=buyer,
            sender_name="Lucia Compradora",
            sender_email=buyer.email,
            sender_phone="+34600333444",
            topic="Disponibilidad",
            message="¿Sigue disponible el vehículo?",
            status="new" if idx < 2 else "read",
        )
    SellerContactRequest.objects.create(
        listing=mine[0],
        sender_user=buyer,
        sender_name="Lucia Compradora",
        sender_email=buyer.email,
        topic="Historial",
        message="¿Tiene libro de mantenimiento?",
        status="answered",
        replied_at=timezone.now(),
    )
    SellerContactRequest.objects.create(
        listing=foreign,
        sender_user=buyer,
        sender_name="Pablo Interesado",
        sender_email="pablo66@verticemotors.es",
        topic="Disponibilidad",
        message="Consulta a otro vendedor",
        status="new",
    )
    ViewingAppointment.objects.create(
        listing=mine[0],
        requester_user=buyer,
        requester_name="Lucia Compradora",
        requester_email=buyer.email,
        requester_phone="+34600333444",
        appointment_kind="visita_presencial",
        scheduled_for=timezone.now() + timedelta(days=2),
        status="pending",
    )

    get_published_bundle()
    return {"seller": seller, "other_seller": other_seller, "buyer": buyer, "mine": mine, "foreign": foreign}


@pytest.mark.django_db
def test_tier66_seller_replies_all_pending_inquiries_in_one_click(tier66_setup):
    seller = tier66_setup["seller"]
    buyer = tier66_setup["buyer"]
    client = login_api_client(seller, "SellerPassword66!Secure")

    res = client.post("/api/v1/seller/inquiries/bulk-reply/", {"template": "availability"}, format="json")
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["replied_count"] == 3
    assert body["pending_remaining"] == 0
    assert body["template_label_es"] == "Confirmar disponibilidad"

    answered = SellerContactRequest.objects.filter(listing__owner=seller, status="answered")
    assert answered.count() == 4  # 3 nuevas + la que ya estaba respondida
    assert all(row.replied_at is not None for row in answered)

    # Cada respuesta se personaliza con el nombre del interesado y el vehículo consultado.
    # (El campo está cifrado en reposo: se comprueba sobre el valor descifrado por el ORM.)
    replies = [row.reply_message for row in SellerContactRequest.objects.filter(listing__owner=seller)]
    assert any("Porsche Macan GTS #0" in text and "Lucia Compradora" in text for text in replies)

    # El comprador recibe un único aviso por cada respuesta, sin duplicados.
    notifications = InAppNotification.objects.filter(recipient=buyer, category="inquiry_reply")
    assert notifications.count() == 3
    assert all("Respuesta del vendedor" in n.title for n in notifications)

    assert AuditLog.objects.filter(action="seller_inquiries_bulk_replied").exists()

    # Idempotente: repetir no duplica respuestas ni avisos.
    again = client.post("/api/v1/seller/inquiries/bulk-reply/", {"template": "availability"}, format="json")
    assert again.status_code == 200
    assert again.json()["replied_count"] == 0
    assert InAppNotification.objects.filter(recipient=buyer, category="inquiry_reply").count() == 3


@pytest.mark.django_db
def test_tier66_bulk_reply_never_touches_other_sellers_inbox(tier66_setup):
    seller = tier66_setup["seller"]
    foreign = tier66_setup["foreign"]
    client = login_api_client(seller, "SellerPassword66!Secure")

    foreign_inquiry = SellerContactRequest.objects.get(listing=foreign)
    res = client.post(
        "/api/v1/seller/inquiries/bulk-reply/",
        {"template": "history", "ids": [foreign_inquiry.pk]},
        format="json",
    )
    assert res.status_code == 200
    assert res.json()["replied_count"] == 0

    foreign_inquiry.refresh_from_db()
    assert foreign_inquiry.status == "new"
    assert foreign_inquiry.reply_message == ""

    # El vendedor puede responder una selección concreta de su propia bandeja.
    own = SellerContactRequest.objects.filter(listing__owner=seller, status="new").order_by("id").first()
    selected = client.post(
        "/api/v1/seller/inquiries/bulk-reply/",
        {"template": "visit", "ids": [own.pk]},
        format="json",
    )
    assert selected.status_code == 200
    assert selected.json()["replied_count"] == 1
    assert selected.json()["pending_remaining"] == 2
    own.refresh_from_db()
    assert "prueba dinámica" in own.reply_message


@pytest.mark.django_db
def test_tier66_bulk_reply_validates_template_selection_and_permissions(tier66_setup):
    client = login_api_client(tier66_setup["seller"], "SellerPassword66!Secure")

    bad_template = client.post(
        "/api/v1/seller/inquiries/bulk-reply/", {"template": "libre"}, format="json"
    )
    assert bad_template.status_code == 400
    assert bad_template.json()["error"]["code"] == "invalid_template"

    empty_ids = client.post(
        "/api/v1/seller/inquiries/bulk-reply/", {"template": "visit", "ids": []}, format="json"
    )
    assert empty_ids.status_code == 400
    assert empty_ids.json()["error"]["code"] == "invalid_bulk_selection"

    broken_ids = client.post(
        "/api/v1/seller/inquiries/bulk-reply/", {"template": "visit", "ids": ["x"]}, format="json"
    )
    assert broken_ids.status_code == 400
    assert broken_ids.json()["error"]["code"] == "invalid_bulk_selection"

    anon = APIClient()
    assert (
        anon.post("/api/v1/seller/inquiries/bulk-reply/", {"template": "visit"}, format="json").status_code
        in (401, 403)
    )
    # Nada se ha respondido con las peticiones inválidas.
    assert SellerContactRequest.objects.filter(listing__owner=tier66_setup["seller"], status="new").count() == 2


@pytest.mark.django_db
def test_tier66_seller_inbox_summary_reflects_bulk_reply(tier66_setup):
    client = login_api_client(tier66_setup["seller"], "SellerPassword66!Secure")
    before = client.get("/api/v1/seller/inquiries/").json()["summary"]
    assert before["pending_count"] == 3

    client.post("/api/v1/seller/inquiries/bulk-reply/", {"template": "availability"}, format="json")

    after = client.get("/api/v1/seller/inquiries/").json()["summary"]
    assert after["pending_count"] == 0
    assert after["response_rate_pct"] == 100
    assert "Bandeja al día" in after["status_label_es"]


def test_tier66_aead_key_derivation_is_memoized():
    """HKDF se deriva una sola vez por (contexto, clave) y se reutiliza en cada descifrado."""
    crypto._FIELD_KEY_CACHE.clear()
    crypto._PREVIOUS_KEYS_CACHE = None

    derivations = {"count": 0}
    original = crypto.HKDF

    def counting_hkdf(*args, **kwargs):
        derivations["count"] += 1
        return original(*args, **kwargs)

    crypto.HKDF = counting_hkdf
    try:
        token = crypto.encrypt_field_value("Mensaje confidencial del comprador", context="inquiry_message")
        first = crypto.decrypt_field_value(token, context="inquiry_message")
        assert first == "Mensaje confidencial del comprador"
        assert derivations["count"] == 1

        for _ in range(25):
            assert crypto.decrypt_field_value(token, context="inquiry_message") == first
        # Veinticinco descifrados más sin ninguna derivación adicional.
        assert derivations["count"] == 1

        # Otro contexto deriva su propia clave, sin reutilizar la anterior.
        crypto.decrypt_field_value(
            crypto.encrypt_field_value("Nota de moderación", context="listing_moderation_notes"),
            context="listing_moderation_notes",
        )
        assert derivations["count"] == 2
    finally:
        crypto.HKDF = original
        crypto._FIELD_KEY_CACHE.clear()
        crypto._PREVIOUS_KEYS_CACHE = None


def test_tier66_key_rotation_still_works_with_previous_keys(settings, monkeypatch):
    """La memorización no rompe la rotación de claves: el material anterior sigue descifrando."""
    crypto._FIELD_KEY_CACHE.clear()
    crypto._PREVIOUS_KEYS_CACHE = None

    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_KEY", "clave-antigua-v1")
    old_token = crypto.encrypt_field_value("Dato heredado", context="user_phone")
    assert crypto.decrypt_field_value(old_token, context="user_phone") == "Dato heredado"

    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_KEY", "clave-nueva-v2")
    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS", "clave-antigua-v1")
    # Descifra con la clave anterior declarada en el keyring.
    assert crypto.decrypt_field_value(old_token, context="user_phone") == "Dato heredado"
    # Y re-cifra con la clave primaria actual, verificando que descifra correctamente.
    fresh = crypto.reencrypt_with_primary_key(old_token, context="user_phone")
    assert crypto.decrypt_field_value(fresh, context="user_phone") == "Dato heredado"
    assert not crypto.needs_primary_key_reencryption(fresh, context="user_phone")

    crypto._FIELD_KEY_CACHE.clear()
    crypto._PREVIOUS_KEYS_CACHE = None


@pytest.mark.django_db
def test_tier66_encrypted_columns_stay_at_41():
    from django.apps import apps as django_apps

    from vertice_config.crypto import EncryptedJSONField, EncryptedTextField

    text_fields = sum(
        1
        for model in django_apps.get_models()
        for field in model._meta.get_fields()
        if hasattr(field, "get_internal_type") and type(field) is EncryptedTextField
    )
    json_fields = sum(
        1
        for model in django_apps.get_models()
        for field in model._meta.get_fields()
        if hasattr(field, "get_internal_type") and type(field) is EncryptedJSONField
    )
    assert (text_fields, json_fields, text_fields + json_fields) == (31, 10, 41)
