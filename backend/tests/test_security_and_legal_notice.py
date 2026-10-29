"""Suite exhaustiva de pruebas de seguridad (Sección 10) y del aviso interno exclusivo (Sección 5)."""
from __future__ import annotations

from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from apps.audit.models import AuditLog
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from apps.legal_internal.models import INITIAL_DEVELOPER_NOTICE_BODY
from tests.conftest import login_api_client, make_valid_png_bytes
from vertice_config.exceptions import safe_exception_handler


def test_anonymous_access_rejected_on_private_and_admin_endpoints(seeded_db):
    anon = APIClient()
    private_endpoints = [
        ("get", "/api/v1/seller/listings/"),
        ("post", "/api/v1/seller/listings/"),
        ("get", "/api/v1/seller/inquiries/"),
        ("get", "/api/v1/favorites/"),
        ("get", "/api/v1/admin/config/"),
        ("post", "/api/v1/admin/config/publish/"),
        ("get", "/api/v1/admin/users/"),
        ("get", "/api/v1/admin/audit-logs/"),
        ("get", "/api/v1/admin/internal-legal-notice/"),
        ("put", "/api/v1/admin/internal-legal-notice/"),
    ]
    for method, url in private_endpoints:
        resp = getattr(anon, method)(url, format="json")
        assert resp.status_code in (401, 403), f"{method.upper()} {url} devolvió {resp.status_code}"


def test_internal_legal_notice_strictly_restricted_across_all_roles_and_mfa(users):
    # 1. Anónimo -> 401/403
    anon = APIClient()
    assert anon.get("/api/v1/admin/internal-legal-notice/").status_code in (401, 403)

    # 2. Comprador, Vendedor y Moderador -> 403 estricto (los permisos de moderación NO conceden acceso)
    for role_key, pwd in [
        ("buyer", "SafePassword!2026#Buy"),
        ("seller_a", "SafePassword!2026#SelA"),
        ("moderator", "SafePassword!2026#Mod"),
    ]:
        client = login_api_client(users[role_key], pwd)
        resp = client.get("/api/v1/admin/internal-legal-notice/")
        assert resp.status_code == 403
        assert "no asume, por la mera puesta" not in resp.content.decode("utf-8")

    # 3. Admin sin haber completado desafío MFA -> no obtiene sesión autenticada
    partial_admin = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=False)
    assert partial_admin.get("/api/v1/admin/internal-legal-notice/").status_code in (401, 403)

    # 4. Admin con MFA verificado -> PUEDE leer (v1), pero NO puede editar sin permiso específico de edición
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    read_resp = admin_client.get("/api/v1/admin/internal-legal-notice/")
    assert read_resp.status_code == 200
    assert INITIAL_DEVELOPER_NOTICE_BODY in read_resp.json()["body"]
    assert read_resp["Cache-Control"] == "no-store, private"
    assert "noindex" in read_resp["X-Robots-Tag"]

    edit_denied = admin_client.put(
        "/api/v1/admin/internal-legal-notice/",
        {
            "title": "Intento no autorizado",
            "body": INITIAL_DEVELOPER_NOTICE_BODY,
            "change_reason": "Intento sin permiso edit_developer_liability_notice",
        },
        format="json",
    )
    assert edit_denied.status_code == 403

    # 5. Superadmin con MFA pero SIN reautenticación reciente -> 403 al editar
    sup_no_reauth = login_api_client(users["superadmin"], "SafePassword!2026#Sup", complete_mfa=True, reauth=False)
    assert (
        sup_no_reauth.put(
            "/api/v1/admin/internal-legal-notice/",
            {
                "title": "AVISO INTERNO ACTUALIZADO",
                "body": INITIAL_DEVELOPER_NOTICE_BODY + " Revisado.",
                "change_reason": "Revisión jurídica contractual",
            },
            format="json",
        ).status_code
        == 403
    )

    # 6. Superadmin con MFA + reautenticación -> actualiza a v2 y registra versión + auditoría
    sup_reauth = login_api_client(users["superadmin"], "SafePassword!2026#Sup", complete_mfa=True, reauth=True)
    ok_edit = sup_reauth.put(
        "/api/v1/admin/internal-legal-notice/",
        {
            "title": "AVISO INTERNO PARA ADMINISTRADORES — USO Y RESPONSABILIDAD (REV. 2)",
            "body": INITIAL_DEVELOPER_NOTICE_BODY + " Revisado con asesoría jurídica.",
            "change_reason": "Validación con asesoría jurídica del cliente",
        },
        format="json",
    )
    assert ok_edit.status_code == 200
    assert ok_edit.json()["current_version"] == 2
    assert len(ok_edit.json()["versions"]) == 2
    assert AuditLog.objects.filter(domain="legal_internal", action="internal_notice_updated").exists()
    assert AuditLog.objects.filter(domain="legal_internal", action="internal_notice_access_denied").count() >= 3


def test_internal_legal_notice_never_exposed_in_public_apis_sitemap_robots(seeded_db):
    anon = APIClient()
    sensitive_snippet = "no asume, por la mera puesta a disposición del software"

    public_urls = [
        "/api/v1/config/public/",
        "/api/v1/catalog/metadata/",
        "/api/v1/catalog/listings/",
        "/api/v1/cms/faqs/",
        "/api/v1/cms/pages/aviso-legal-operador/",
        "/api/v1/cms/pages/privacidad/",
        "/robots.txt",
        "/sitemap.xml",
    ]
    for url in public_urls:
        resp = anon.get(url)
        assert resp.status_code == 200
        body_text = resp.content.decode("utf-8")
        assert sensitive_snippet not in body_text, f"Filtración detectada en {url}"
        assert "internal-legal-notice" not in body_text


def test_self_profile_and_registration_privilege_escalation_blocked(users):
    # Intento de registrarse como admin/superadmin
    anon = APIClient()
    reg_attempt = anon.post(
        "/api/v1/auth/register/",
        {
            "email": "attacker@test.local",
            "password": "StrongAttacker!2026#Pw",
            "full_name": "Atacante",
            "account_kind": "buyer",
            "accept_terms": True,
            "role_slug": "superadmin",
            "is_superuser": True,
        },
        format="json",
    )
    assert reg_attempt.status_code == 400

    # Intento de escalada modificando el propio perfil
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    patch_attempt = buyer_client.patch(
        "/api/v1/auth/profile/",
        {"full_name": "Lucía", "role_slug": "superadmin", "custom_permissions": ["security.manage_critical"]},
        format="json",
    )
    assert patch_attempt.status_code == 400
    users["buyer"].refresh_from_db()
    assert users["buyer"].role_slug == "buyer"


def test_admin_cannot_escalate_privileges_or_modify_superadmin(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # Admin intenta suspender o modificar al superadmin -> 403
    resp_sup = admin_client.patch(
        f"/api/v1/admin/users/{users['superadmin'].public_id}/",
        {"account_status": "suspended"},
        format="json",
    )
    assert resp_sup.status_code == 403

    # Admin intenta cambiar rol de comprador a admin (carece de `users.manage_roles`) -> 403
    resp_role = admin_client.patch(
        f"/api/v1/admin/users/{users['buyer'].public_id}/",
        {"role_slug": "admin"},
        format="json",
    )
    assert resp_role.status_code == 403


def test_role_manipulation_requires_superadmin_and_blocks_superadmin_tampering(users):
    sup_client = login_api_client(users["superadmin"], "SafePassword!2026#Sup", complete_mfa=True, reauth=True)

    # El rol del sistema `superadmin` no puede degradarse
    tamper = sup_client.patch(
        "/api/v1/admin/roles/superadmin/",
        {"permissions": []},
        format="json",
    )
    assert tamper.status_code == 400

    # Creación legítima de un rol comercial acotado
    created = sup_client.post(
        "/api/v1/admin/roles/",
        {
            "slug": "gestor-flota",
            "name": "Gestor de Flota",
            "description": "Gestiona catálogo sin privilegios críticos.",
            "hierarchy_level": 35,
            "requires_mfa": False,
            "permissions": ["marketplace.create_listings", "marketplace.manage_own_listings"],
        },
        format="json",
    )
    assert created.status_code == 201


def test_foreign_listing_access_and_protected_fields_blocked(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")

    seller_a_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")

    # Intento de inyectar `status="published"` e `is_featured=True` al crear anuncio -> 400 bloqueado
    mass_assign = seller_a_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": cat.slug,
            "brand_slug": brand.slug,
            "model_name": "911 GT3",
            "title": "Porsche 911 GT3 Touring Manual",
            "year": 2024,
            "price_eur": 215000,
            "mileage_km": 3200,
            "power_cv": 510,
            "fuel_type": "gasolina",
            "transmission": "manual",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Unidad nacional en perfecto estado mecánico y documental con libro sellado.",
            "dynamic_attributes": {"carroceria": "Coupé", "etiqueta_dgt": "C"},
            "status": "published",
            "is_featured": True,
        },
        format="json",
    )
    assert mass_assign.status_code == 400

    # Creación válida en borrador
    ok_create = seller_a_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": cat.slug,
            "brand_slug": brand.slug,
            "model_name": "911 GT3",
            "title": "Porsche 911 GT3 Touring Manual",
            "year": 2024,
            "price_eur": 215000,
            "mileage_km": 3200,
            "power_cv": 510,
            "fuel_type": "gasolina",
            "transmission": "manual",
            "province": "Madrid",
            "city": "Madrid",
            "description": "Unidad nacional en perfecto estado mecánico y documental con libro sellado.",
            "dynamic_attributes": {"carroceria": "Coupé", "etiqueta_dgt": "C"},
        },
        format="json",
    )
    assert ok_create.status_code == 201
    listing_data = ok_create.json()
    assert listing_data["status"] == "draft"
    assert listing_data["is_featured"] is False

    # Un visitante u otro vendedor NO puede ver el borrador público ni editarlo ni transicionarlo
    seller_b_client = login_api_client(users["seller_b"], "SafePassword!2026#SelB")
    assert seller_b_client.get(f"/api/v1/catalog/listings/{listing_data['slug']}/").status_code == 404
    assert (
        seller_b_client.patch(
            f"/api/v1/seller/listings/{listing_data['public_id']}/",
            {"price_eur": 1000},
            format="json",
        ).status_code
        == 403
    )
    assert (
        seller_b_client.post(
            f"/api/v1/seller/listings/{listing_data['public_id']}/transition/",
            {"action": "withdraw"},
            format="json",
        ).status_code
        == 403
    )


def test_public_listing_does_not_leak_private_seller_data_or_moderation_notes(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    listing = VehicleListing.objects.create(
        owner=users["seller_a"],
        category=cat,
        brand=brand,
        model_name="Cayman GTS",
        title="Porsche 718 Cayman GTS 4.0",
        year=2024,
        price_eur=98000,
        mileage_km=5000,
        power_cv=400,
        fuel_type="gasolina",
        transmission="manual",
        province="Madrid",
        city="Madrid",
        description="Motor atmosférico de 4.0 litros seis cilindros bóxer con historial oficial.",
        status="published",
        moderation_notes="NOTA INTERNA: verificado permiso circulación original.",
    )
    anon = APIClient()
    resp = anon.get(f"/api/v1/catalog/listings/{listing.slug}/")
    assert resp.status_code == 200
    raw = resp.content.decode("utf-8")
    assert users["seller_a"].email not in raw
    assert "NOTA INTERNA" not in raw
    assert resp.json()["seller"]["display_name"] == "Marcos V."


def test_revoked_session_immediately_rejected(users):
    client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
    sessions_resp = client.get("/api/v1/auth/sessions/")
    assert sessions_resp.status_code == 200
    token = sessions_resp.json()["sessions"][0]["session_token"]

    # Revocar desde base de datos simulando revocación remota desde otro dispositivo
    from apps.accounts.models import UserSession

    UserSession.objects.filter(session_token=token).update(is_revoked=True)

    after_revoke = client.get("/api/v1/seller/listings/")
    assert after_revoke.status_code == 401
    assert after_revoke.json()["error"]["code"] == "session_revoked"


def test_malicious_upload_rejected_and_valid_image_sanitized(users):
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    listing = VehicleListing.objects.create(
        owner=users["seller_a"],
        category=cat,
        brand=brand,
        model_name="Macan",
        title="Porsche Macan Electric",
        year=2025,
        price_eur=89000,
        mileage_km=1200,
        power_cv=408,
        fuel_type="electrico",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="SUV eléctrico con autonomía extendida y paquete Sport.",
        status="draft",
    )
    client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")

    # 1. Script HTML/SVG malicioso renombrado a .jpg -> rechazado 400
    fake_img = SimpleUploadedFile(
        "../../evil.jpg",
        b"<html><script>alert('xss')</script></html>",
        content_type="image/jpeg",
    )
    bad_resp = client.post(
        f"/api/v1/seller/listings/{listing.public_id}/images/",
        {"image": fake_img},
        format="multipart",
    )
    assert bad_resp.status_code == 400

    # 2. Imagen PNG real válida -> recodificada a JPEG limpio con nombre UUID seguro (sin 'evil' ni '..')
    real_img = SimpleUploadedFile(
        "../traverse_name.png",
        make_valid_png_bytes(500, 360),
        content_type="image/png",
    )
    ok_resp = client.post(
        f"/api/v1/seller/listings/{listing.public_id}/images/",
        {"image": real_img, "alt_text": "Vista frontal"},
        format="multipart",
    )
    assert ok_resp.status_code == 201
    saved_url = ok_resp.json()["image_url"]
    assert ".." not in saved_url
    assert "traverse_name" not in saved_url
    assert saved_url.endswith(".jpg")


def test_unexpected_exception_returns_sanitized_json_without_stacktrace():
    exc = RuntimeError("FATAL SQL SELECT * FROM secret_table WHERE password='xyz'")
    resp = safe_exception_handler(exc, {"view": "DummyView"})
    assert resp.status_code == 500
    assert resp.data["error"]["code"] == "internal_server_error"
    assert "secret_table" not in str(resp.data)
    assert "xyz" not in str(resp.data)


def test_rate_limiting_enforced_on_sensitive_auth_endpoints(seeded_db):
    anon = APIClient()
    statuses = []
    for _ in range(22):
        r = anon.post(
            "/api/v1/auth/login/",
            {"email": "nonexistent@test.local", "password": "wrongpassword"},
            format="json",
        )
        statuses.append(r.status_code)
    assert 429 in statuses, "El rate limiting de autenticación no bloqueó intentos repetidos."

