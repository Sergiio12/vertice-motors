"""
Suite TDD Tier 47 — Aislamiento Draft en Reportes, Evolución Verificada de Precio 100 % Servidor, Rebajas en Portada y Resumen Ejecutivo de Consultas/Citas:
1. POST /api/v1/catalog/listings/<slug>/report/ devuelve 404 estricto sobre vehículos draft/pending_moderation/withdrawn (evitando enumeración por oráculo de reporte).
2. GET /api/v1/catalog/listings/<slug>/ calcula price_evolution_summary 100 % en backend (initial_price_eur, total_drop_eur, total_drop_pct, trend, headline_es y events con delta_eur/delta_pct).
3. GET /api/v1/catalog/home-curated/ adjunta price_drop_highlights 100 % en servidor solo sobre anuncios publicados (nunca borradores).
4. GET /api/v1/seller/inquiries/, /api/v1/inquiries/mine/, /api/v1/appointments/mine/ y /api/v1/seller/appointments/ adjuntan summary 100 % en servidor conservando results.
"""
from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.catalog.models import (
    Brand,
    ListingAbuseReport,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    ViewingAppointment,
)
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_report_draft_isolation_price_evolution_home_drops_and_communications_summary(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")

    seller_pw = "SafeSeller!2026#T47"
    seller = User.objects.create_user(
        email="seller.t47@test.local",
        password=seller_pw,
        full_name="Vendedor T47",
        role_slug="user",
        email_verified=True,
    )
    buyer_pw = "SafeBuyer!2026#T47"
    buyer = User.objects.create_user(
        email="buyer.t47@test.local",
        password=buyer_pw,
        full_name="Comprador T47",
        role_slug="user",
        email_verified=True,
    )

    pub_listing = VehicleListing.objects.create(
        slug="porsche-911-carrera-t47",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="911",
        title="Porsche 911 Carrera GTS T47",
        year=2024,
        mileage_km=6800,
        fuel_type="gasolina",
        transmission="automatico",
        power_cv=480,
        price_eur=162900,
        province="Madrid",
        city="Madrid",
        status="published",
        published_at=timezone.now(),
    )
    draft_listing = VehicleListing.objects.create(
        slug="porsche-taycan-draft-t47",
        owner=seller,
        category=cat,
        brand=brand,
        model_name="Taycan",
        title="Porsche Taycan Borrador Privado T47",
        year=2025,
        mileage_km=1200,
        fuel_type="electrico",
        transmission="automatico",
        power_cv=598,
        price_eur=112000,
        province="Madrid",
        city="Madrid",
        status="draft",
    )

    now = timezone.now()
    h1 = ListingPriceHistory.objects.create(
        listing=pub_listing,
        previous_price_eur=172900,
        new_price_eur=167900,
    )
    ListingPriceHistory.objects.filter(pk=h1.pk).update(created_at=now - timedelta(days=9))
    h2 = ListingPriceHistory.objects.create(
        listing=pub_listing,
        previous_price_eur=167900,
        new_price_eur=162900,
    )
    ListingPriceHistory.objects.filter(pk=h2.pk).update(created_at=now - timedelta(days=2))

    # También registramos rebaja sobre el borrador para verificar que JAMÁS se filtra en home-curated
    ListingPriceHistory.objects.create(
        listing=draft_listing,
        previous_price_eur=125000,
        new_price_eur=112000,
    )

    anon = APIClient()

    # 1. Aislamiento estricto 404 en /report/ sobre borrador (anti-enumeración de slugs privados)
    r_report_draft = anon.post(
        f"/api/v1/catalog/listings/{draft_listing.slug}/report/",
        {"reason": "precio_enganoso", "details": "Intento sobre borrador privado no publicado."},
        format="json",
    )
    assert r_report_draft.status_code == 404
    assert ListingAbuseReport.objects.filter(listing=draft_listing).count() == 0

    r_report_pub = anon.post(
        f"/api/v1/catalog/listings/{pub_listing.slug}/report/",
        {"reason": "datos_incorrectos", "details": "Revisión puntual de potencia declarada en ficha."},
        format="json",
    )
    assert r_report_pub.status_code == 201

    # 2. Detalle público devuelve price_evolution_summary 100 % calculado en servidor
    r_detail = anon.get(f"/api/v1/catalog/listings/{pub_listing.slug}/")
    assert r_detail.status_code == 200
    detail_data = r_detail.json()
    evo = detail_data.get("price_evolution_summary")
    assert evo is not None
    assert evo["has_history"] is True
    assert evo["events_count"] == 2
    assert evo["initial_price_eur"] == 172900
    assert evo["current_price_eur"] == 162900
    assert evo["total_drop_eur"] == 10000
    assert evo["total_drop_pct"] == pytest.approx(5.8, abs=0.2)
    assert evo["trend"] == "dropped"
    assert "10.000 €" in evo["headline_es"]
    assert len(evo["events"]) == 2
    assert evo["events"][0]["direction"] == "down"
    assert evo["events"][0]["delta_eur"] == -5000
    assert evo["events"][0]["delta_pct"] == pytest.approx(-3.0, abs=0.2)

    # 3. Portada curada devuelve price_drop_highlights solo sobre vehículos publicados
    r_curated = anon.get("/api/v1/catalog/home-curated/")
    assert r_curated.status_code == 200
    curated_data = r_curated.json()
    drops = curated_data.get("price_drop_highlights")
    assert isinstance(drops, list)
    drop_slugs = [d["slug"] for d in drops]
    assert pub_listing.slug in drop_slugs
    assert draft_listing.slug not in drop_slugs
    matched_drop = next(d for d in drops if d["slug"] == pub_listing.slug)
    assert matched_drop["drop_eur"] == 5000
    assert matched_drop["drop_pct"] > 0
    assert matched_drop["monthly_from_eur"] > 0

    # 4. Resúmenes ejecutivos 100 % servidor en consultas y citas de comprador y vendedor
    inq_answered = SellerContactRequest.objects.create(
        listing=pub_listing,
        sender_user=buyer,
        sender_name="Comprador T47",
        sender_email=buyer.email,
        topic="estado",
        message="¿Dispone de historial de revisiones al día?",
        status="answered",
        reply_message="Sí, libro completo sellado en Madrid.",
        replied_at=now,
    )
    SellerContactRequest.objects.filter(pk=inq_answered.pk).update(created_at=now - timedelta(minutes=35))

    SellerContactRequest.objects.create(
        listing=pub_listing,
        sender_user=buyer,
        sender_name="Comprador T47",
        sender_email=buyer.email,
        topic="prueba",
        message="¿Podríamos verlo este viernes por la tarde?",
        status="new",
    )

    ViewingAppointment.objects.create(
        listing=pub_listing,
        requester_user=buyer,
        requester_name="Comprador T47",
        requester_email=buyer.email,
        appointment_kind="visita_presencial",
        scheduled_for=now + timedelta(days=3),
        status="confirmed",
    )
    ViewingAppointment.objects.create(
        listing=pub_listing,
        requester_user=buyer,
        requester_name="Comprador T47",
        requester_email=buyer.email,
        appointment_kind="videollamada",
        scheduled_for=now + timedelta(days=5),
        status="pending",
    )

    seller_client = login_api_client(seller, seller_pw)
    r_seller_inq = seller_client.get("/api/v1/seller/inquiries/")
    assert r_seller_inq.status_code == 200
    s_inq_summary = r_seller_inq.json().get("summary")
    assert s_inq_summary is not None
    assert s_inq_summary["total_count"] == 2
    assert s_inq_summary["pending_count"] == 1
    assert s_inq_summary["answered_count"] == 1
    assert s_inq_summary["response_rate_pct"] == 50
    assert s_inq_summary["avg_response_minutes"] == 35

    r_seller_appt = seller_client.get("/api/v1/seller/appointments/")
    assert r_seller_appt.status_code == 200
    s_appt_summary = r_seller_appt.json().get("summary")
    assert s_appt_summary is not None
    assert s_appt_summary["total_count"] == 2
    assert s_appt_summary["pending_count"] == 1
    assert s_appt_summary["confirmed_count"] == 1

    buyer_client = login_api_client(buyer, buyer_pw)
    r_buyer_inq = buyer_client.get("/api/v1/inquiries/mine/")
    assert r_buyer_inq.status_code == 200
    b_inq_summary = r_buyer_inq.json().get("summary")
    assert b_inq_summary is not None
    assert b_inq_summary["total_count"] == 2
    assert b_inq_summary["answered_count"] == 1
    assert b_inq_summary["awaiting_reply_count"] == 1

    # La bandeja del comprador pagina en servidor sin perder los totales del resumen.
    r_buyer_page = buyer_client.get("/api/v1/inquiries/mine/?page=2&page_size=1")
    assert r_buyer_page.status_code == 200
    page_payload = r_buyer_page.json()
    assert page_payload["count"] == 2
    assert page_payload["pages"] == 2
    assert page_payload["page"] == 2
    assert len(page_payload["results"]) == 1
    assert page_payload["summary"]["total_count"] == 2

    r_buyer_appt = buyer_client.get("/api/v1/appointments/mine/")
    assert r_buyer_appt.status_code == 200
    b_appt_summary = r_buyer_appt.json().get("summary")
    assert b_appt_summary is not None
    assert b_appt_summary["total_count"] == 2
    assert b_appt_summary["confirmed_count"] == 1
    assert b_appt_summary["pending_count"] == 1
