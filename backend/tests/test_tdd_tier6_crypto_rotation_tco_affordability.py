"""
Suite TDD Tier 6:
1. Cifrado autenticado AES-256-GCM en reposo de DeveloperLiabilityNotice, notificaciones, Outbox e Idempotencia + comando CLI `rotate_encrypted_fields`.
2. Motor 100 % Backend de presupuesto inverso (`POST /api/v1/catalog/affordability/`) y filtros SQL en catálogo por cuota mensual (`max_monthly_eur`) y distintivo DGT (`environmental_badge`).
3. Motores 100 % Backend de Coste Anual de Uso y Mantenimiento (`POST /api/v1/catalog/listings/<slug>/ownership-cost/`) y Entrega de Vehículo Actual como Parte de Pago (`POST /api/v1/catalog/listings/<slug>/trade-in-quote/`).
"""
from __future__ import annotations

from io import StringIO

import pytest
from django.conf import settings
from django.core.management import call_command
from django.db import connection
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.audit.models import AuditLog, IdempotencyRecord
from apps.audit.services import verify_audit_chain_integrity
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from apps.legal_internal.models import DeveloperLiabilityNotice
from apps.notifications.models import InAppNotification, OutboxEvent


@pytest.mark.django_db
def test_confidential_internal_notice_and_notifications_encrypted_at_rest_and_rotate_cli(monkeypatch):
    key_v1 = "vertice-tier6-key-v1-alpha-99887766554433221100-secure"
    key_v2 = "vertice-tier6-key-v2-omega-11223344556677889900-rotated"
    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_KEY", key_v1)
    # Los roles creados por las migraciones usan la clave vigente antes del test.
    monkeypatch.setenv(
        "DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS",
        settings.FIELD_ENCRYPTION_KEY or settings.SECRET_KEY,
    )

    call_command("seed_vertice")

    user = User.objects.create_user(
        email="custodio.tier6@test.local",
        password="TestPassword!2026#Sec",
        full_name="Custodio Criptográfico",
        phone="+34 611 222 333",
    )
    notice = DeveloperLiabilityNotice.get_or_bootstrap()
    notif = InAppNotification.objects.create(
        recipient=user,
        category="inquiry",
        title="Nueva consulta privada",
        body="Mensaje confidencial sobre matrícula 1234-MNP y reserva señalizada.",
    )
    outbox = OutboxEvent.objects.create(
        event_type="seller.private_lead",
        recipient=user.email,
        payload={"buyer_phone": "+34 699 888 777", "offer_eur": 34500},
    )
    idem = IdempotencyRecord.objects.create(
        actor_scope=f"user:{user.pk}",
        endpoint_scope="POST:/api/v1/catalog/inquiries/",
        idempotency_key="idem-tier6-secret-001",
        payload_hash="a" * 64,
        status_code=201,
        response_body={"inquiryId": "sec-999", "privateNote": "Datos reservados del comprador"},
        created_at=timezone.now(),
    )

    # Inspección cruda de columnas SQL: CERO texto plano sensible en disco
    with connection.cursor() as cur:
        cur.execute(
            "SELECT title, body, legal_review_advisory FROM legal_internal_developerliabilitynotice WHERE id = %s",
            [notice.pk],
        )
        raw_title, raw_body, raw_adv = cur.fetchone()
        assert str(raw_title).startswith("enc:v1:")
        assert str(raw_body).startswith("enc:v1:")
        assert str(raw_adv).startswith("enc:v1:")
        assert "AVISO INTERNO PARA ADMINISTRADORES" not in str(raw_title)
        assert "responsabilidad" not in str(raw_body)

        cur.execute("SELECT body FROM notifications_inappnotification WHERE id = %s", [notif.pk])
        (raw_notif_body,) = cur.fetchone()
        assert str(raw_notif_body).startswith("enc:v1:")
        assert "1234-MNP" not in str(raw_notif_body)

        cur.execute("SELECT payload FROM notifications_outboxevent WHERE id = %s", [outbox.pk])
        (raw_outbox_payload,) = cur.fetchone()
        assert str(raw_outbox_payload).startswith("enc:v1:")
        assert "699 888 777" not in str(raw_outbox_payload)

        cur.execute("SELECT response_body FROM audit_idempotencyrecord WHERE id = %s", [idem.pk])
        (raw_idem_resp,) = cur.fetchone()
        assert str(raw_idem_resp).startswith("enc:v1:")
        assert "Datos reservados" not in str(raw_idem_resp)

    # Rotación de clave maestra y re-cifrado atómico mediante CLI `rotate_encrypted_fields`
    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_KEY", key_v2)
    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS", key_v1)

    out_dry = StringIO()
    call_command("rotate_encrypted_fields", "--dry-run", stdout=out_dry)
    assert "pendientes de re-cifrado" in out_dry.getvalue()

    out_exec = StringIO()
    call_command("rotate_encrypted_fields", stdout=out_exec)
    assert "re-cifrados" in out_exec.getvalue()

    # Retiramos por completo la clave antigua v1: todo debe descifrarse limpiamente solo con v2
    monkeypatch.setenv("DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS", "")

    notice.refresh_from_db()
    notif.refresh_from_db()
    outbox.refresh_from_db()
    idem.refresh_from_db()
    user.refresh_from_db()

    assert "AVISO INTERNO PARA ADMINISTRADORES" in notice.title
    assert "VÉRTICE Motors" in notice.body
    assert "1234-MNP" in notif.body
    assert outbox.payload["offer_eur"] == 34500
    assert idem.response_body["inquiryId"] == "sec-999"
    assert user.phone == "+34 611 222 333"

    assert AuditLog.objects.filter(action="crypto.keyring_reencrypt").exists()
    chain_check = verify_audit_chain_integrity()
    assert chain_check["valid"] is True


@pytest.mark.django_db
def test_server_affordability_calculator_and_catalog_dgt_monthly_filters():
    call_command("seed_vertice", "--with-demo-data")
    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    cat_cars = VehicleCategory.objects.get(slug="coches")
    brand_porsche = Brand.objects.get(slug="porsche")

    # Añadimos un coche eléctrico con Etiqueta 0 y un híbrido con Etiqueta ECO para verificar los filtros SQL DGT
    ev_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="Taycan Base",
        title="Porsche Taycan Eléctrico Urbano",
        status="published",
        year=2024,
        price_eur=48900,
        mileage_km=15000,
        power_cv=408,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
    )
    eco_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="Cayenne E-Hybrid",
        title="Porsche Cayenne Híbrido ECO",
        status="published",
        year=2023,
        price_eur=27500,
        mileage_km=39000,
        power_cv=340,
        fuel_type="hibrido",
        transmission="automatico",
        province="Cáceres",
        city="Cáceres",
    )

    client = APIClient()

    # 1. Motor inverso 100 % Backend de presupuesto mensual ("¿Qué vehículo me puedo permitir?")
    aff_resp = client.post(
        "/api/v1/catalog/affordability/",
        {
            "max_monthly_eur": 450,
            "down_payment_eur": 6000,
            "months": 72,
            "region": "Extremadura",
            "sale_mode": "private",
        },
        format="json",
    )
    assert aff_resp.status_code == 200
    aff = aff_resp.json()
    assert aff["max_vehicle_price_eur"] > 20000
    assert aff["estimated_transfer_eur"] > 0
    assert aff["max_total_budget_eur"] >= aff["max_vehicle_price_eur"] + aff["estimated_transfer_eur"]
    assert aff["effective_tae_pct"] >= aff["reference_tin_pct"]
    assert len(aff["summary_es"]) > 25
    assert isinstance(aff["recommended_listings"], list)

    # 2. Filtro SQL de catálogo por cuota mensual máxima (`?max_monthly_eur=400`)
    monthly_resp = client.get("/api/v1/catalog/listings/?max_monthly_eur=400")
    assert monthly_resp.status_code == 200
    m_results = monthly_resp.json()["results"]
    assert len(m_results) >= 1
    assert all(item["monthly_from_eur"] <= 400 for item in m_results)

    # 3. Filtro SQL de catálogo por etiqueta ambiental oficial DGT (`?environmental_badge=0` y `ECO`)
    dgt0_resp = client.get("/api/v1/catalog/listings/?environmental_badge=0")
    assert dgt0_resp.status_code == 200
    dgt0_results = dgt0_resp.json()["results"]
    assert any(item["slug"] == ev_car.slug for item in dgt0_results)
    assert all(item["environmental_badge"]["code"] == "0" for item in dgt0_results)

    dgteco_resp = client.get("/api/v1/catalog/listings/?environmental_badge=ECO")
    assert dgteco_resp.status_code == 200
    dgteco_results = dgteco_resp.json()["results"]
    assert any(item["slug"] == eco_car.slug for item in dgteco_results)
    assert all(item["environmental_badge"]["code"] == "ECO" for item in dgteco_results)


@pytest.mark.django_db
def test_server_annual_ownership_cost_and_trade_in_upgrade_quote():
    call_command("seed_vertice", "--with-demo-data")
    seller = User.objects.filter(email="vendedor.demo@verticemotors.local").first()
    cat_cars = VehicleCategory.objects.get(slug="coches")
    brand_porsche = Brand.objects.get(slug="porsche")

    ev_car = VehicleListing.objects.create(
        owner=seller,
        category=cat_cars,
        brand=brand_porsche,
        model_name="Taycan 4S",
        title="Porsche Taycan 4S CERO",
        status="published",
        year=2025,
        price_eur=82000,
        mileage_km=6000,
        power_cv=544,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
    )
    gas_car = (
        VehicleListing.objects.filter(
            status="published", category__slug="coches", fuel_type__iexact="gasolina"
        )
        .exclude(pk=ev_car.pk)
        .first()
    )
    assert gas_car is not None

    client = APIClient()

    # 1. Coste Anual de Uso y Propiedad (TCO) calculado 100 % en el servidor
    tco_ev = client.post(
        f"/api/v1/catalog/listings/{ev_car.slug}/ownership-cost/",
        {"annual_km": 15000},
        format="json",
    )
    assert tco_ev.status_code == 200
    ev_data = tco_ev.json()
    assert ev_data["annual_km"] == 15000
    assert ev_data["total_annual_eur"] > 0
    assert ev_data["total_monthly_eur"] > 0
    assert ev_data["itv_annual_eur"] == 0  # Exento primeros 4 años según RD 920/2017
    assert len(ev_data["breakdown"]) == 4

    tco_gas = client.post(
        f"/api/v1/catalog/listings/{gas_car.slug}/ownership-cost/",
        {"annual_km": 15000},
        format="json",
    )
    assert tco_gas.status_code == 200
    gas_data = tco_gas.json()
    # Un eléctrico bonificado consume menos energía/IVTM que un gasolina potente a igualdad de km
    assert ev_data["energy_annual_eur"] < gas_data["energy_annual_eur"]
    assert ev_data["municipal_tax_ivtm_eur"] < gas_data["municipal_tax_ivtm_eur"]

    # 2. Presupuesto entregando vehículo actual como parte de pago (`trade-in-quote`) 100 % en servidor
    trade_resp = client.post(
        f"/api/v1/catalog/listings/{ev_car.slug}/trade-in-quote/",
        {
            "region": "Madrid",
            "sale_mode": "professional",
            "months": 60,
            "trade_category_slug": "coches",
            "trade_brand_slug": "porsche",
            "trade_model_name": "Macan",
            "trade_year": 2020,
            "trade_mileage_km": 68000,
            "trade_power_cv": 265,
            "trade_fuel_type": "Gasolina",
            "trade_transmission": "Automático",
        },
        format="json",
    )
    assert trade_resp.status_code == 200
    tbody = trade_resp.json()
    assert tbody["trade_in"]["min_allowance_eur"] <= tbody["trade_in"]["recommended_allowance_eur"] <= tbody["trade_in"]["max_allowance_eur"]
    assert tbody["net_difference_eur"] < tbody["target_total_acquisition_eur"]
    assert tbody["financing_on_balance"]["monthly_installment_eur"] > 0
    assert len(tbody["summary_es"]) > 25
