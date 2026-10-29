"""Tier 17 TDD: Aislamiento estricto de cuestiones técnicas respecto a la persona administradora.

Garantiza en el backend que la administración de la plataforma sea 100 % funcional:
1. El hub administrativo (/api/v1/admin/config/) oculta secciones y parámetros técnicos de infraestructura
   (caché, almacenamiento en disco/CDN, webhooks, JSON-LD, robots internos, locales técnicos, seguridad de bajo nivel)
   y rechaza con HTTP 403 cualquier intento de mutarlos.
2. El panel analítico (/api/v1/admin/analytics/overview/) expone únicamente indicadores comerciales y operativos
   (inventario, valor de cartera, consultas, tasa de respuesta, citas y comunidad), sin colas Outbox ni hashes SHA-256.
3. La persona administradora ('admin') tiene bloqueado (HTTP 403) el endpoint técnico de verificación criptográfica
   SHA-256 (/api/v1/admin/audit-logs/verify-integrity/), y el listado de actividad (/api/v1/admin/audit-logs/)
   entrega etiquetas funcionales en español sin exponer hashes criptográficos ni metadatos internos crudos.
4. La creación de características dinámicas, categorías y marcas genera automáticamente las claves internas (slug/key)
   en el backend a partir del nombre funcional en español, sin exigir slugs al administrador.
5. La cola de reportes e incidencias entrega etiquetas funcionales en español calculadas en el backend.
"""
from __future__ import annotations

import pytest

from apps.audit.services import record_audit_event
from apps.catalog.models import Brand, ListingAbuseReport, VehicleCategory, VehicleListing
from tests.conftest import login_api_client

FORBIDDEN_TECHNICAL_CONFIG_KEYS = {
    "cache_ttl_seconds",
    "media_storage_mode",
    "external_cdn_domain",
    "dealer_webhook_notifications_enabled",
    "enable_vehicle_jsonld",
    "disallow_private_routes_indexing",
    "default_locale",
    "timezone",
    "currency_code",
    "font_mono",
}


@pytest.mark.django_db
def test_admin_config_hub_hides_and_locks_technical_infrastructure_parameters(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    super_client = login_api_client(users["superadmin"], "SafePassword!2026#Sup", complete_mfa=True, reauth=True)

    for client in (admin_client, super_client):
        hub_resp = client.get("/api/v1/admin/config/")
        assert hub_resp.status_code == 200
        hub = hub_resp.json()

        # Ninguna sección puramente técnica debe aparecer en el panel funcional de administración
        meta_keys = {m["key"] for m in hub["sectionsMeta"]}
        assert "security_critical" not in meta_keys
        assert "audit" not in meta_keys
        assert "security_critical" not in hub["published"]
        assert "audit" not in hub["published"]

        # Ningún parámetro técnico de infraestructura puede filtrarse en ninguna sección publicada ni en borrador
        for state_map in (hub["published"], hub["draft"]):
            for _sec_name, sec_values in state_map.items():
                leaked = FORBIDDEN_TECHNICAL_CONFIG_KEYS.intersection(sec_values.keys())
                assert not leaked, f"Parámetros técnicos expuestos indebidamente: {leaked}"

    # Cualquier intento de modificar claves técnicas mediante PATCH es rechazado por el servidor (HTTP 403)
    locked_attempts = [
        ("operational", {"cache_ttl_seconds": 15}),
        ("integrations", {"media_storage_mode": "s3_bucket"}),
        ("integrations", {"external_cdn_domain": "cdn.example.com"}),
        ("integrations", {"dealer_webhook_notifications_enabled": True}),
        ("seo", {"enable_vehicle_jsonld": False}),
        ("seo", {"disallow_private_routes_indexing": False}),
    ]
    for sec_key, values in locked_attempts:
        resp = admin_client.patch(
            f"/api/v1/admin/config/sections/{sec_key}/",
            {"values": values},
            format="json",
        )
        assert resp.status_code == 403
        assert resp.json()["error"]["code"] == "technical_parameter_locked"

    # Los ajustes funcionales de esas mismas secciones siguen siendo 100 % editables
    ok_privacy = admin_client.patch(
        "/api/v1/admin/config/sections/integrations/",
        {"values": {"analytics_consent_required": True, "analytics_enabled": True}},
        format="json",
    )
    assert ok_privacy.status_code == 200

    ok_regional = admin_client.patch(
        "/api/v1/admin/config/sections/regional/",
        {"values": {"reference_tin_pct": 5.95, "transfer_tax_rates_by_region": {"Extremadura": 6.0, "Madrid": 4.0}}},
        format="json",
    )
    assert ok_regional.status_code == 200


@pytest.mark.django_db
def test_admin_analytics_overview_exposes_only_functional_commercial_kpis(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True)
    resp = admin_client.get("/api/v1/admin/analytics/overview/")
    assert resp.status_code == 200
    data = resp.json()

    # Bloques funcionales presentes y calculados en el servidor
    assert "inventory" in data
    assert "inquiries" in data
    assert "responseRatePct" in data["inquiries"]
    assert "appointments" in data
    assert "community" in data

    # Cero filtración de colas asíncronas, dead-letter, sesiones crudas o hashes criptográficos SHA-256
    assert "outbox" not in data
    assert "auditIntegrity" not in data
    assert "activeSessions" not in data


@pytest.mark.django_db
def test_administrator_cannot_access_cryptographic_chain_and_audit_logs_are_humanized(users):
    record_audit_event(
        domain="config",
        action="publish",
        summary="Publicación de ajustes comerciales de portada.",
        actor=users["admin"],
    )

    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True)

    # La persona administradora ('admin') tiene prohibido el endpoint técnico de cadena SHA-256
    crypto_resp = admin_client.get("/api/v1/admin/audit-logs/verify-integrity/")
    assert crypto_resp.status_code == 403

    # El historial de actividad entrega etiquetas en español llano sin exponer hashes criptográficos
    logs_resp = admin_client.get("/api/v1/admin/audit-logs/")
    assert logs_resp.status_code == 200
    results = logs_resp.json()["results"]
    assert len(results) >= 1
    first = results[0]
    assert "domain_label" in first
    assert "action_label" in first
    assert "actor_role_label" in first
    assert "outcome_label" in first
    assert "prev_hash" not in first
    assert "entry_hash" not in first


@pytest.mark.django_db
def test_backend_auto_generates_slugs_and_keys_for_attributes_brands_and_categories(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True)

    # 1. Crear característica de vehículo SIN enviar 'key' (el servidor la genera automáticamente)
    attr_resp = admin_client.post(
        "/api/v1/admin/catalog/attributes/",
        {
            "category_slug": "coches",
            "label": "Autonomía homologada",
            "field_type": "number",
            "unit": "km",
            "is_required": False,
            "is_filterable": False,
        },
        format="json",
    )
    assert attr_resp.status_code == 201
    attr_data = attr_resp.json()
    assert attr_data["key"] == "autonomia_homologada"
    assert attr_data["category_name"] == "Coches"
    assert attr_data["field_type_label"] == "Valor numérico"

    # Si se añade otra con etiqueta equivalente, el backend desambigua sin error 500 ni pedir slug
    attr_dup_resp = admin_client.post(
        "/api/v1/admin/catalog/attributes/",
        {
            "category_slug": "coches",
            "label": "Autonomía homologada",
            "field_type": "text",
        },
        format="json",
    )
    assert attr_dup_resp.status_code == 201
    assert attr_dup_resp.json()["key"] == "autonomia_homologada_2"

    # 2. Crear nueva marca oficial SIN enviar 'slug'
    brand_resp = admin_client.post(
        "/api/v1/admin/catalog/brands/",
        {
            "name": "Alpine",
            "country_origin": "Francia",
            "category_slugs": ["coches"],
            "is_active": True,
        },
        format="json",
    )
    assert brand_resp.status_code == 201
    assert brand_resp.json()["slug"] == "alpine"


@pytest.mark.django_db
def test_moderation_reports_expose_plain_spanish_labels(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    listing = VehicleListing.objects.create(
        owner=users["seller_a"],
        category=cat,
        brand=brand,
        model_name="911 Carrera",
        title="Porsche 911 Carrera Revisión",
        year=2022,
        price_eur=119000,
        mileage_km=18000,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad nacional con libro sellado en centro oficial.",
        status="published",
    )
    ListingAbuseReport.objects.create(
        listing=listing,
        reporter_user=users["buyer"],
        reason="kilometraje_manipulado",
        details="El kilometraje indicado no coincide con la fotografía del cuadro.",
    )

    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True)
    rep_resp = admin_client.get("/api/v1/admin/moderation/reports/")
    assert rep_resp.status_code == 200
    item = rep_resp.json()["results"][0]
    assert item["reason_label"] == "Inconsistencia de kilometraje o historial"
    assert item["status_label"] == "Pendiente de revisión"
    assert item["listing_status_label"] == "Publicado"
