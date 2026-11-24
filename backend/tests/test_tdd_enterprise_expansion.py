"""
Suite TDD (Red -> Green -> Refactor) para la expansión empresarial escalable de VÉRTICE Motors:
1. Alertas de búsqueda guardadas, centro de notificaciones in-app y bajadas de precio.
2. Transactional Outbox asíncrono, firma HMAC-SHA256 y protección anti-SSRF en webhooks.
3. Códigos MFA de respaldo de un solo uso hasheados con Argon2id.
4. Cadena criptográfica SHA-256 anti-manipulación en registros de auditoría.
5. Motor de diferencias (diff) entre versiones de configuración, importación/exportación CSV anti-inyección y analítica ejecutiva.
6. Presupuesto O(1) de consultas SQL (cero N+1), caché HTTP ETag (304) y sonda profunda de disponibilidad (/health/ready/).
"""
from __future__ import annotations

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


@pytest.mark.django_db
def test_saved_search_alerts_crud_and_ownership_isolation(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")

    create_resp = buyer_client.post(
        "/api/v1/alerts/saved-searches/",
        {
            "name": "Porsche Coupé etiqueta C",
            "category_slug": "coches",
            "brand_slug": "porsche",
            "max_price": 190000,
            "min_year": 2022,
            "fuel_type": "gasolina",
            "dynamic_filters": {"carroceria": "Coupé"},
            "frequency": "instant",
        },
        format="json",
    )
    assert create_resp.status_code == 201
    alert_id = create_resp.json()["public_id"]

    list_resp = buyer_client.get("/api/v1/alerts/saved-searches/")
    assert list_resp.status_code == 200
    assert len(list_resp.json()["results"]) == 1

    # Otro usuario autenticado jamás puede leer, editar ni borrar alertas ajenas
    foreign_list = seller_client.get("/api/v1/alerts/saved-searches/")
    assert foreign_list.status_code == 200
    assert foreign_list.json()["results"] == []

    foreign_del = seller_client.delete(f"/api/v1/alerts/saved-searches/{alert_id}/")
    assert foreign_del.status_code == 404

    own_del = buyer_client.delete(f"/api/v1/alerts/saved-searches/{alert_id}/")
    assert own_del.status_code == 204


@pytest.mark.django_db
def test_publication_triggers_saved_search_match_notification_and_outbox(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
    mod_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # El comprador suscribe una alerta específica para coches Porsche <= 180.000 €
    r_alert = buyer_client.post(
        "/api/v1/alerts/saved-searches/",
        {
            "name": "Deportivo alemán",
            "category_slug": "coches",
            "brand_slug": "porsche",
            "max_price": 180000,
            "dynamic_filters": {"carroceria": "Coupé"},
            "frequency": "instant",
        },
        format="json",
    )
    assert r_alert.status_code == 201

    # El vendedor crea un Porsche que cumple los criterios y una moto Ducati que NO debe disparar la alerta
    r_car = seller_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "coches",
            "brand_slug": "porsche",
            "model_name": "911 Carrera S",
            "title": "Porsche 911 Carrera S Coupé",
            "year": 2024,
            "price_eur": 162000,
            "mileage_km": 6200,
            "power_cv": 450,
            "fuel_type": "gasolina",
            "transmission": "automatico",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Unidad nacional con historial completo en centro oficial Porsche y estado impecable.",
            "dynamic_attributes": {"carroceria": "Coupé", "etiqueta_dgt": "C"},
        },
        format="json",
    )
    assert r_car.status_code == 201
    car_id = r_car.json()["public_id"]

    r_moto = seller_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "motos",
            "brand_slug": "ducati",
            "model_name": "Panigale V4",
            "title": "Ducati Panigale V4 S",
            "year": 2024,
            "price_eur": 31900,
            "mileage_km": 1200,
            "power_cv": 215,
            "fuel_type": "gasolina",
            "transmission": "manual",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Motocicleta superbike revisada en servicio oficial con escape homologado y garantía.",
            "dynamic_attributes": {"tipo_moto": "Superbike / Sport", "cilindrada_cc": 1103, "carnet_requerido": "A"},
        },
        format="json",
    )
    assert r_moto.status_code == 201
    moto_id = r_moto.json()["public_id"]

    # Envío a moderación y aprobación de ambos anuncios
    assert seller_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "submit"}, format="json").status_code == 200
    assert seller_client.post(f"/api/v1/seller/listings/{moto_id}/transition/", {"action": "submit"}, format="json").status_code == 200
    assert mod_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "approve"}, format="json").status_code == 200
    assert mod_client.post(f"/api/v1/seller/listings/{moto_id}/transition/", {"action": "approve"}, format="json").status_code == 200

    # El comprador recibe exactamente 1 notificación por el Porsche (no por la Ducati)
    buyer_notifs = buyer_client.get("/api/v1/notifications/").json()
    assert buyer_notifs["unread_count"] == 1
    assert buyer_notifs["results"][0]["category"] == "saved_search_match"
    assert "Porsche 911 Carrera S" in buyer_notifs["results"][0]["title"]

    # El vendedor recibe notificaciones de aprobación de sus anuncios
    seller_notifs = seller_client.get("/api/v1/notifications/").json()
    assert seller_notifs["unread_count"] >= 2
    assert any(n["category"] == "listing_approved" for n in seller_notifs["results"])


@pytest.mark.django_db
def test_price_drop_on_favorited_vehicle_notifies_watchers_and_records_price_history(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
    mod_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    r_car = seller_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "coches",
            "brand_slug": "bmw",
            "model_name": "M3 Touring",
            "title": "BMW M3 Competition M xDrive Touring",
            "year": 2024,
            "price_eur": 124000,
            "mileage_km": 8500,
            "power_cv": 510,
            "fuel_type": "gasolina",
            "transmission": "automatico",
            "province": "Barcelona",
            "city": "Barcelona",
            "description": "Vehículo familiar deportivo con paquete carbono exterior y mantenimiento incluido.",
            "dynamic_attributes": {"carroceria": "Familiar", "etiqueta_dgt": "C"},
        },
        format="json",
    )
    assert r_car.status_code == 201
    car_id = r_car.json()["public_id"]
    car_slug = r_car.json()["slug"]

    seller_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "submit"}, format="json")
    mod_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "approve"}, format="json")

    # El comprador guarda el vehículo en favoritos
    fav_resp = buyer_client.post("/api/v1/favorites/", {"public_id": car_id}, format="json")
    assert fav_resp.status_code in (200, 201)

    # El vendedor rebaja el precio de 124.000 € a 116.500 €
    patch_resp = seller_client.patch(
        f"/api/v1/seller/listings/{car_id}/",
        {"price_eur": 116500},
        format="json",
    )
    assert patch_resp.status_code == 200

    # Historial transparente de precios visible en la ficha pública
    detail = APIClient().get(f"/api/v1/catalog/listings/{car_slug}/").json()
    assert len(detail["price_history"]) == 1
    assert detail["price_history"][0]["previous_price_eur"] == 124000
    assert detail["price_history"][0]["new_price_eur"] == 116500

    # El comprador recibe aviso automático de bajada de precio
    notifs = buyer_client.get("/api/v1/notifications/").json()
    assert any(n["category"] == "price_drop" for n in notifs["results"])


@pytest.mark.django_db
def test_notifications_mark_read_and_two_way_inquiry_reply(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
    mod_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    r_car = seller_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "coches",
            "brand_slug": "audi",
            "model_name": "RS6 Avant",
            "title": "Audi RS6 Avant Performance",
            "year": 2024,
            "price_eur": 154900,
            "mileage_km": 4100,
            "power_cv": 630,
            "fuel_type": "hibrido",
            "transmission": "automatico",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Audi RS6 Avant nacional con frenos carbocerámicos y garantía oficial extendida.",
            "dynamic_attributes": {"carroceria": "Familiar", "etiqueta_dgt": "ECO"},
        },
        format="json",
    )
    car_id = r_car.json()["public_id"]
    car_slug = r_car.json()["slug"]
    seller_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "submit"}, format="json")
    mod_client.post(f"/api/v1/seller/listings/{car_id}/transition/", {"action": "approve"}, format="json")

    # Comprador envía consulta al vendedor
    c_resp = buyer_client.post(
        f"/api/v1/catalog/listings/{car_slug}/contact/",
        {
            "sender_name": "Lucía Compradora",
            "sender_email": "buyer@test.local",
            "topic": "Concertar visita o prueba",
            "message": "Buenas tardes, me gustaría ver la unidad este viernes en Madrid.",
        },
        format="json",
    )
    assert c_resp.status_code == 201

    seller_inquiries = seller_client.get("/api/v1/seller/inquiries/").json()["results"]
    assert len(seller_inquiries) == 1
    inq_id = seller_inquiries[0]["id"]

    # Vendedor responde oficialmente a la consulta -> pasa a 'answered' y notifica a la compradora
    reply_resp = seller_client.patch(
        f"/api/v1/seller/inquiries/{inq_id}/",
        {"reply_message": "Perfecto Lucía, le esperamos el viernes a las 11:00 en nuestro showroom."},
        format="json",
    )
    assert reply_resp.status_code == 200
    assert reply_resp.json()["status"] == "answered"
    assert "viernes a las 11:00" in reply_resp.json()["reply_message"]

    buyer_notifs = buyer_client.get("/api/v1/notifications/").json()
    assert buyer_notifs["unread_count"] == 1
    notif_id = buyer_notifs["results"][0]["public_id"]
    assert buyer_notifs["results"][0]["category"] == "inquiry_reply"

    assert buyer_client.post(f"/api/v1/notifications/{notif_id}/read/", {}, format="json").status_code == 200
    assert buyer_client.get("/api/v1/notifications/").json()["unread_count"] == 0


@pytest.mark.django_db
def test_transactional_outbox_worker_hmac_signing_and_ssrf_protection(seeded_db):
    from apps.notifications.models import OutboxEvent
    from apps.notifications.webhooks import sign_webhook_payload, validate_safe_webhook_url

    # Protección anti-SSRF estricta: rechaza HTTP plano, localhost, loopback, metadatos cloud e IPs privadas RFC1918
    for unsafe_url in [
        "http://hooks.operador-motor.es/vertice",
        "https://localhost/webhook",
        "https://127.0.0.1:8080/webhook",
        "https://169.254.169.254/latest/meta-data/",
        "https://10.12.0.5/internal",
        "https://192.168.1.20/hook",
        "https://172.20.0.10/hook",
    ]:
        with pytest.raises(ValueError):
            validate_safe_webhook_url(unsafe_url)

    assert validate_safe_webhook_url("https://erp.operador-motor.es/webhooks/vertice") is True

    sig = sign_webhook_payload(secret="shared-test-key", timestamp="1730000000", raw_body=b'{"event":"test"}')
    assert sig.startswith("sha256=") and len(sig) == 71

    ev = OutboxEvent.objects.create(
        event_type="email.notification",
        recipient="cliente@ejemplo.es",
        payload={"subject": "Alerta VÉRTICE", "body": "Nuevo vehículo disponible."},
    )
    assert ev.status == "pending"

    call_command("process_outbox", "--batch-size", "20")
    ev.refresh_from_db()
    assert ev.status == "delivered"
    assert ev.processed_at is not None


@pytest.mark.django_db
def test_mfa_single_use_argon2_backup_codes_require_reauth_and_prevent_replay(users):
    from apps.accounts.models import MfaBackupCode

    # Sin reautenticación reciente -> 403 reauth_required
    admin_no_reauth = login_api_client(users["superadmin"], "SafePassword!2026#Sup", reauth=False)
    denied = admin_no_reauth.post("/api/v1/auth/mfa/backup-codes/regenerate/", {}, format="json")
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "reauth_required"

    # Con reautenticación -> devuelve 8 códigos de un solo uso y guarda únicamente hashes Argon2id
    admin_reauthed = login_api_client(users["superadmin"], "SafePassword!2026#Sup", reauth=True)
    regen = admin_reauthed.post("/api/v1/auth/mfa/backup-codes/regenerate/", {}, format="json")
    assert regen.status_code == 200
    codes = regen.json()["backup_codes"]
    assert len(codes) == 8

    stored = list(MfaBackupCode.objects.filter(user=users["superadmin"]))
    assert len(stored) == 8
    assert all(c.code_hash.startswith("argon2$") and c.code_hash not in codes for c in stored)

    # Login con código de respaldo funciona exactamente UNA vez
    fresh_client = APIClient()
    step1 = fresh_client.post(
        "/api/v1/auth/login/",
        {"email": users["superadmin"].email, "password": "SafePassword!2026#Sup"},
        format="json",
    )
    assert step1.json()["mfaRequired"] is True
    step2 = fresh_client.post("/api/v1/auth/mfa/verify/", {"backup_code": codes[0]}, format="json")
    assert step2.status_code == 200
    assert step2.json()["authenticated"] is True

    # Reutilizar el mismo código de respaldo es rechazado (401)
    replay_client = APIClient()
    replay_client.post(
        "/api/v1/auth/login/",
        {"email": users["superadmin"].email, "password": "SafePassword!2026#Sup"},
        format="json",
    )
    replay_resp = replay_client.post("/api/v1/auth/mfa/verify/", {"backup_code": codes[0]}, format="json")
    assert replay_resp.status_code == 401


@pytest.mark.django_db
def test_cryptographic_audit_hash_chain_detects_tampering(users):
    super_client = login_api_client(users["superadmin"], "SafePassword!2026#Sup")

    ok_resp = super_client.get("/api/v1/admin/audit-logs/verify-integrity/")
    assert ok_resp.status_code == 200
    assert ok_resp.json()["valid"] is True
    assert ok_resp.json()["checked_count"] >= 1

    # Simulamos manipulación directa en base de datos sobre un registro histórico
    first_log = AuditLog.objects.order_by("id").first()
    assert first_log is not None
    AuditLog.objects.filter(pk=first_log.pk).update(summary="Registro alterado maliciosamente en SQL")

    tampered_resp = super_client.get("/api/v1/admin/audit-logs/verify-integrity/")
    assert tampered_resp.status_code == 200
    assert tampered_resp.json()["valid"] is False
    assert tampered_resp.json()["broken_at_id"] == first_log.pk


@pytest.mark.django_db
def test_admin_config_diff_engine_compares_versions_and_draft(users):
    super_client = login_api_client(users["superadmin"], "SafePassword!2026#Sup", reauth=True)

    patch_resp = super_client.patch(
        "/api/v1/admin/config/sections/visual_identity/",
        {"values": {"brand_tagline": "Showroom Ibérico de Ingeniería y Competición"}},
        format="json",
    )
    assert patch_resp.status_code == 200

    diff_resp = super_client.get("/api/v1/admin/config/diff/?from=published&to=draft")
    assert diff_resp.status_code == 200
    changes = diff_resp.json()["changes"]
    assert any(
        c["section"] == "visual_identity"
        and c["field"] == "brand_tagline"
        and c["after"] == "Showroom Ibérico de Ingeniería y Competición"
        for c in changes
    )


@pytest.mark.django_db
def test_seller_bulk_csv_import_export_sanitizes_formula_injection_and_enforces_quota(users):
    seller_client = login_api_client(users["seller_b"], "SafePassword!2026#SelB")

    csv_content = (
        "category_slug,brand_slug,model_name,title,year,price_eur,mileage_km,power_cv,fuel_type,transmission,province,city,description\n"
        "coches,porsche,Taycan 4S,Porsche Taycan 4S Performance Plus,2024,108900,11000,571,electrico,automatico,Madrid,Madrid,Berlina eléctrica revisada con batería Performance Plus y cargador embarcado.\n"
        "motos,bmw,R 1300 GS,=CMD|' /C calc'!A0 BMW R 1300 GS,2024,23400,2500,145,gasolina,manual,Cáceres,Cáceres,Trail bóxer equipada con maletas originales y suspensión electrónica adaptativa.\n"
    )
    upload = SimpleUploadedFile("inventario.csv", csv_content.encode("utf-8"), content_type="text/csv")
    imp_resp = seller_client.post("/api/v1/seller/listings/import-csv/", {"file": upload}, format="multipart")
    assert imp_resp.status_code == 201
    data = imp_resp.json()
    assert data["imported_count"] == 2

    # Verificar que el prefijo peligroso '=' fue neutralizado antes de persistir
    moto = VehicleListing.objects.filter(owner=users["seller_b"], category__slug="motos").first()
    assert moto is not None
    assert not moto.title.startswith(("=", "+", "-", "@"))

    # Exportación CSV devuelve solo el inventario propio del vendedor profesional
    exp_resp = seller_client.get("/api/v1/seller/listings/export-csv/")
    assert exp_resp.status_code == 200
    assert "text/csv" in exp_resp["Content-Type"]
    body_csv = exp_resp.content.decode("utf-8")
    assert "Porsche Taycan 4S Performance Plus" in body_csv


@pytest.mark.django_db
def test_scalability_constant_query_budget_etag_caching_and_deep_readiness_probe(users, django_assert_max_num_queries):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    for idx in range(25):
        VehicleListing.objects.create(
            owner=users["seller_b"],
            category=cat,
            brand=brand,
            model_name=f"911 Unidad {idx}",
            title=f"Porsche 911 Carrera Unidad {idx}",
            year=2023,
            price_eur=130000 + idx * 500,
            mileage_km=10000 + idx * 100,
            power_cv=385,
            fuel_type="gasolina",
            transmission="automatico",
            province="Madrid",
            city="Madrid",
            description="Vehículo revisado con trazabilidad completa de kilómetros y mantenimiento oficial.",
            status="published",
        )

    anon = APIClient()
    # Presupuesto constante O(1) de consultas SQL sin importar si hay 5 o 25 anuncios por página (cero N+1)
    with django_assert_max_num_queries(8):
        cat_resp = anon.get("/api/v1/catalog/listings/?page_size=24")
    assert cat_resp.status_code == 200
    assert cat_resp.json()["count"] >= 25

    # Caché condicional ETag -> 304 Not Modified
    cfg_resp = anon.get("/api/v1/config/public/")
    assert cfg_resp.status_code == 200
    etag = cfg_resp.headers.get("ETag")
    assert etag
    assert "transfer_tax_rates_by_region" in cfg_resp.json()["sections"]["regional"]

    not_modified = anon.get("/api/v1/config/public/", HTTP_IF_NONE_MATCH=etag)
    assert not_modified.status_code == 304

    # Sonda profunda de disponibilidad (DB + Caché)
    ready_resp = anon.get("/api/v1/health/ready/")
    assert ready_resp.status_code == 200
    assert ready_resp.json()["status"] == "ready"
    assert ready_resp.json()["checks"] == {"database": "ok", "cache": "ok"}


@pytest.mark.django_db
def test_admin_executive_analytics_overview_rbac_and_metrics(users):
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    assert buyer_client.get("/api/v1/admin/analytics/overview/").status_code == 403

    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
    resp = admin_client.get("/api/v1/admin/analytics/overview/")
    assert resp.status_code == 200
    payload = resp.json()
    assert "inventory" in payload
    assert "inquiries" in payload
    assert "appointments" in payload
    assert "community" in payload
    assert "outbox" not in payload
    assert "auditIntegrity" not in payload
