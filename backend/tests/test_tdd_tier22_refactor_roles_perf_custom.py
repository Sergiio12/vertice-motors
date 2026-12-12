"""Suite TDD Tier 22: dos roles estrictos (admin/user), solicitudes de publicación, aislamiento de borradores,
cinta superior técnica/funcional de administración, CRUD/sanciones totales, personalización 100 % y rendimiento."""
from __future__ import annotations

import pyotp
import pytest
from rest_framework.test import APIClient

from apps.accounts.models import RoleDefinition, User, UserSession
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from tests.conftest import login_api_client


def _make_admin_and_user(seeded_db):
    admin = User.objects.create_user(
        email="admin.t22@verticemotors.local",
        password="SafePassword!2026#Adm",
        full_name="Elena Administradora",
        role_slug="admin",
        mfa_enabled=True,
        mfa_secret=pyotp.random_base32(),
    )
    regular_user = User.objects.create_user(
        email="user.t22@verticemotors.local",
        password="SafePassword!2026#Usr",
        full_name="Carlos Usuario",
        role_slug="user",
    )
    return admin, regular_user


@pytest.mark.django_db
def test_strict_two_roles_admin_and_user_only(seeded_db):
    slugs = set(RoleDefinition.objects.values_list("slug", flat=True))
    assert slugs == {"admin", "user"}

    anon = APIClient()
    # Intento malicioso de pasar role_slug en el registro público es rechazado (400)
    esc_resp = anon.post(
        "/api/v1/auth/register/",
        {
            "email": "intento.admin@verticemotors.local",
            "password": "SafePassword!2026#New",
            "full_name": "Intento Escalada",
            "role_slug": "admin",
        },
        format="json",
    )
    assert esc_resp.status_code == 400

    # Registro legítimo siempre asigna el rol 'user'
    reg_resp = anon.post(
        "/api/v1/auth/register/",
        {
            "email": "nuevo.usuario@verticemotors.local",
            "password": "SafePassword!2026#New",
            "full_name": "Nuevo Usuario",
            "accept_terms": True,
        },
        format="json",
    )
    assert reg_resp.status_code == 201
    created = User.objects.get(email="nuevo.usuario@verticemotors.local")
    assert created.role_slug == "user"

    admin, _ = _make_admin_and_user(seeded_db)
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    third_role_resp = admin_client.post(
        "/api/v1/admin/roles/",
        {
            "slug": "moderator",
            "name": "Moderador",
            "hierarchy_level": 50,
            "permissions": ["moderation.review_listings"],
        },
        format="json",
    )
    assert third_role_resp.status_code in (400, 403, 405)
    assert set(RoleDefinition.objects.values_list("slug", flat=True)) == {"admin", "user"}


@pytest.mark.django_db
def test_user_cannot_view_draft_listings_and_submits_publication_requests(seeded_db):
    admin, regular_user = _make_admin_and_user(seeded_db)
    cat_car = VehicleCategory.objects.get(slug="coches")
    cat_moto = VehicleCategory.objects.get(slug="motos")
    brand_car = Brand.objects.filter(categories=cat_car).first()
    brand_moto = Brand.objects.filter(categories=cat_moto).first()

    draft_by_admin = VehicleListing.objects.create(
        owner=admin,
        category=cat_car,
        brand=brand_car,
        title=f"{brand_car.name} 911 Carrera Borrador",
        model_name="911 Carrera Borrador",
        year=2024,
        price_eur=135000,
        mileage_km=4200,
        fuel_type="gasolina",
        transmission="automatico",
        power_cv=385,
        province="Madrid",
        city="Madrid",
        description="Unidad interna en preparación administrativa antes de publicar.",
        status="draft",
    )
    draft_assigned_to_user = VehicleListing.objects.create(
        owner=regular_user,
        category=cat_car,
        brand=brand_car,
        title=f"{brand_car.name} Borrador No Visible Usuario",
        model_name="Borrador No Visible Usuario",
        year=2023,
        price_eur=42000,
        mileage_km=18000,
        fuel_type="hibrido",
        transmission="automatico",
        power_cv=220,
        province="Cáceres",
        city="Cáceres",
        description="Ningún usuario ordinario puede visualizar borradores bajo ningún concepto.",
        status="draft",
    )
    published_car = VehicleListing.objects.create(
        owner=admin,
        category=cat_car,
        brand=brand_car,
        title=f"{brand_car.name} Taycan 4S Publicado",
        model_name="Taycan 4S Publicado",
        year=2024,
        price_eur=108900,
        mileage_km=9500,
        fuel_type="electrico",
        transmission="automatico",
        power_cv=544,
        province="Madrid",
        city="Madrid",
        description="Vehículo publicado visible para cualquier usuario.",
        status="published",
    )

    anon = APIClient()
    user_client = login_api_client(regular_user, "SafePassword!2026#Usr")
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # Usuario y visitante pueden consultar vehículos publicados
    assert anon.get(f"/api/v1/catalog/listings/{published_car.slug}/").status_code == 200
    assert user_client.get(f"/api/v1/catalog/listings/{published_car.slug}/").status_code == 200

    # Usuario JAMÁS puede consultar vehículos en borrador (ni ajenos ni propios)
    assert anon.get(f"/api/v1/catalog/listings/{draft_by_admin.slug}/").status_code == 404
    assert user_client.get(f"/api/v1/catalog/listings/{draft_by_admin.slug}/").status_code == 404
    assert user_client.get(f"/api/v1/catalog/listings/{draft_assigned_to_user.slug}/").status_code == 404

    user_own_list = user_client.get("/api/v1/seller/listings/")
    assert user_own_list.status_code == 200
    assert all(item["status"] != "draft" for item in user_own_list.json()["results"])

    # Administrador sí puede consultar cualquier borrador
    assert admin_client.get(f"/api/v1/catalog/listings/{draft_by_admin.slug}/").status_code == 200

    # Usuario envía solicitud de publicación de motocicleta -> queda pendiente de aprobación administrativa
    req_resp = user_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "motos",
            "brand_slug": brand_moto.slug,
            "model_name": "Panigale V4 S",
            "year": 2024,
            "price_eur": 28900,
            "mileage_km": 3100,
            "fuel_type": "gasolina",
            "transmission": "manual",
            "power_cv": 215,
            "province": "Cáceres",
            "city": "Cáceres",
            "description": "Motocicleta de único propietario con mantenimiento oficial al día y revisión completa.",
            "dynamic_attributes": {
                "cilindrada_cc": 1103,
                "tipo_moto": "Superbike / Sport",
                "carnet_requerido": "A",
            },
        },
        format="json",
    )
    assert req_resp.status_code == 201
    req_data = req_resp.json()
    assert req_data["status"] == "pending_moderation"
    pub_id = req_data["public_id"]
    req_slug = req_data["slug"]

    # Antes de la aprobación, no aparece publicada en el catálogo general y el usuario no puede autoaprobarla
    self_approve = user_client.post(
        f"/api/v1/seller/listings/{pub_id}/transition/",
        {"action": "approve"},
        format="json",
    )
    assert self_approve.status_code in (400, 403)
    assert anon.get(f"/api/v1/catalog/listings/{req_slug}/").status_code == 404

    # El administrador revisa y aprueba la solicitud -> pasa a publicada y es visible
    approve_resp = admin_client.post(
        f"/api/v1/admin/moderation/listings/{pub_id}/decision/",
        {"action": "approve", "notes": "Documentación y fotografías verificadas."},
        format="json",
    )
    assert approve_resp.status_code == 200
    assert approve_resp.json()["status"] == "published"
    assert user_client.get(f"/api/v1/catalog/listings/{req_slug}/").status_code == 200


@pytest.mark.django_db
def test_admin_full_crud_sanctions_and_xenforo_status_ribbon(seeded_db):
    admin, regular_user = _make_admin_and_user(seeded_db)
    user_client = login_api_client(regular_user, "SafePassword!2026#Usr")
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # Cinta superior tipo XenForo: exclusiva para administrador, estrictamente funcional (cero detalles técnicos)
    assert APIClient().get("/api/v1/admin/status-ribbon/").status_code in (401, 403)
    assert user_client.get("/api/v1/admin/status-ribbon/").status_code == 403

    ribbon_resp = admin_client.get("/api/v1/admin/status-ribbon/")
    assert ribbon_resp.status_code == 200
    ribbon = ribbon_resp.json()
    assert "functional" in ribbon
    assert "technical" not in ribbon
    raw_ribbon = str(ribbon).lower()
    for forbidden_tech in ("django", "drf", "sqlite", "postgres", "ecdh", "aes-256", "sha-256", "db_latency"):
        assert forbidden_tech not in raw_ribbon
    assert "published_listings" in ribbon["functional"]
    assert "draft_listings" in ribbon["functional"]
    assert "pending_requests" in ribbon["functional"]
    assert "active_users" in ribbon["functional"]
    assert "sanctioned_users" in ribbon["functional"]

    # Administrador crea un vehículo directamente en borrador, lo edita y lo elimina
    cat_car = VehicleCategory.objects.get(slug="coches")
    brand_car = Brand.objects.filter(categories=cat_car).first()
    create_resp = admin_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": "coches",
            "brand_slug": brand_car.slug,
            "model_name": "Unidad Admin Borrador",
            "year": 2025,
            "price_eur": 64500,
            "mileage_km": 1200,
            "fuel_type": "hibrido",
            "transmission": "automatico",
            "power_cv": 310,
            "province": "Madrid",
            "city": "Madrid",
            "description": "Vehículo creado directamente en borrador por administración para revisión fotográfica.",
            "status": "draft",
            "dynamic_attributes": {
                "carroceria": "SUV",
                "etiqueta_dgt": "ECO",
                "puertas": 5,
                "traccion": "Total (AWD)",
            },
        },
        format="json",
    )
    assert create_resp.status_code == 201
    assert create_resp.json()["status"] == "draft"
    listing_pub_id = create_resp.json()["public_id"]

    edit_resp = admin_client.patch(
        f"/api/v1/seller/listings/{listing_pub_id}/",
        {"price_eur": 62900, "status": "published"},
        format="json",
    )
    assert edit_resp.status_code == 200
    assert edit_resp.json()["status"] == "published"

    del_resp = admin_client.delete(f"/api/v1/seller/listings/{listing_pub_id}/")
    assert del_resp.status_code == 204
    assert not VehicleListing.objects.filter(public_id=listing_pub_id).exists()

    # Sanción administrativa de usuario: revoca sesiones activas e impide operar
    assert UserSession.objects.filter(user=regular_user, is_revoked=False).exists()
    sanction_resp = admin_client.patch(
        f"/api/v1/admin/users/{regular_user.public_id}/",
        {
            "account_status": "suspended",
            "sanction_reason": "Incumplimiento reiterado de las normas de publicación.",
        },
        format="json",
    )
    assert sanction_resp.status_code == 200
    assert sanction_resp.json()["account_status"] == "suspended"
    assert sanction_resp.json()["sanction_reason"] == "Incumplimiento reiterado de las normas de publicación."
    assert not UserSession.objects.filter(user=regular_user, is_revoked=False).exists()

    # Sesión revocada o cuenta sancionada no puede operar ni volver a iniciar sesión
    assert user_client.get("/api/v1/seller/listings/").status_code in (401, 403)
    blocked_login = APIClient().post(
        "/api/v1/auth/login/",
        {"email": regular_user.email, "password": "SafePassword!2026#Usr"},
        format="json",
    )
    assert blocked_login.status_code == 403

    # Eliminación lógica y anonimización de cuenta de usuario por el administrador
    del_user_resp = admin_client.delete(f"/api/v1/admin/users/{regular_user.public_id}/")
    assert del_user_resp.status_code == 204
    regular_user.refresh_from_db()
    assert regular_user.account_status == "deleted"
    assert not regular_user.is_active
    assert regular_user.email.startswith("deleted-")


@pytest.mark.django_db
def test_admin_complete_platform_customization_colors_shapes_and_deletable_texts(seeded_db):
    admin, _ = _make_admin_and_user(seeded_db)
    admin_client = login_api_client(admin, "SafePassword!2026#Adm", complete_mfa=True, reauth=True)

    # Admin accede al 100 % de las secciones de configuración de la plataforma
    hub_resp = admin_client.get("/api/v1/admin/config/")
    assert hub_resp.status_code == 200
    published = hub_resp.json()["published"]
    for sec in ("visual_identity", "homepage", "content_pages", "catalog_schema", "security_critical", "operational", "audit"):
        assert sec in published

    # Personalización de colores, formas/estilos y eliminación de textos dejándolos vacíos ("")
    r_vis = admin_client.patch(
        "/api/v1/admin/config/sections/visual_identity/",
        {
            "values": {
                "brand_name": "VÉRTICE CLUB",
                "brand_tagline": "",
                "radius_profile": "pill",
                "button_style": "pill",
                "shadow_style": "none",
                "container_width": "wide",
                "brand_accent": "#84CC16",
                "bg_primary": "#060B08",
                "ui_labels": {
                    **published["visual_identity"]["ui_labels"],
                    "cta_explore": "",
                    "catalog_subtitle": "",
                },
            }
        },
        format="json",
    )
    assert r_vis.status_code == 200

    r_home = admin_client.patch(
        "/api/v1/admin/config/sections/homepage/",
        {
            "values": {
                "hero_title": "Catálogo seleccionado",
                "hero_subtitle": "",
                "featured_section_title": "",
            }
        },
        format="json",
    )
    assert r_home.status_code == 200

    initial_public = APIClient().get("/api/v1/config/public/").json()["sections"]
    assert initial_public["content_pages"]["announcement_enabled"] is False
    assert initial_public["content_pages"]["announcement_text"] == ""

    r_content = admin_client.patch(
        "/api/v1/admin/config/sections/content_pages/",
        {
            "values": {
                "announcement_enabled": False,
                "announcement_text": "",
            }
        },
        format="json",
    )
    assert r_content.status_code == 200

    pub_resp = admin_client.post(
        "/api/v1/admin/config/publish/",
        {"change_summary": "Personalización integral de formas, colores y textos vacíos"},
        format="json",
    )
    assert pub_resp.status_code == 200

    public_cfg = APIClient().get("/api/v1/config/public/").json()["sections"]
    assert public_cfg["visual_identity"]["brand_name"] == "VÉRTICE CLUB"
    assert public_cfg["visual_identity"]["brand_tagline"] == ""
    assert public_cfg["visual_identity"]["radius_profile"] == "pill"
    assert public_cfg["visual_identity"]["button_style"] == "pill"
    assert public_cfg["visual_identity"]["ui_labels"]["cta_explore"] == ""
    assert public_cfg["homepage"]["hero_subtitle"] == ""
    assert public_cfg["homepage"]["featured_section_title"] == ""
    assert public_cfg["content_pages"]["announcement_text"] == ""


@pytest.mark.django_db
def test_backend_performance_zero_n_plus_1_and_cached_reads(seeded_db, django_assert_num_queries):
    admin, regular_user = _make_admin_and_user(seeded_db)
    cat_car = VehicleCategory.objects.get(slug="coches")
    brand_car = Brand.objects.filter(categories=cat_car).first()
    for idx in range(10):
        VehicleListing.objects.create(
            owner=admin,
            category=cat_car,
            brand=brand_car,
            title=f"{brand_car.name} Unidad Rendimiento {idx}",
            model_name=f"Unidad Rendimiento {idx}",
            year=2024,
            price_eur=35000 + idx * 1000,
            mileage_km=10000 + idx * 500,
            fuel_type="gasolina",
            transmission="automatico",
            power_cv=220,
            province="Madrid",
            city="Madrid",
            description="Unidad de prueba para verificación de consultas constantes sin N+1.",
            status="published",
        )

    user_client = login_api_client(regular_user, "SafePassword!2026#Usr")

    # Primera lectura calienta cachés en memoria
    assert user_client.get("/api/v1/config/public/").status_code == 200
    assert user_client.get("/api/v1/catalog/metadata/").status_code == 200
    assert user_client.get("/api/v1/catalog/listings/").status_code == 200

    # Lecturas posteriores de configuración pública y metadatos: 0 consultas SQL para visitantes
    anon = APIClient()
    with django_assert_num_queries(0):
        resp_cfg = anon.get("/api/v1/config/public/")
        assert resp_cfg.status_code == 200
    with django_assert_num_queries(0):
        resp_meta = anon.get("/api/v1/catalog/metadata/")
        assert resp_meta.status_code == 200

    # Listado completo de 10+ vehículos: número constante O(1) de consultas (<= 3 visitante, <= 7 autenticado; cero N+1)
    with django_assert_num_queries(3, exact=False):
        resp_anon_list = anon.get("/api/v1/catalog/listings/")
        assert resp_anon_list.status_code == 200
        assert len(resp_anon_list.json()["results"]) >= 10

    with django_assert_num_queries(7, exact=False):
        resp_list = user_client.get("/api/v1/catalog/listings/")
        assert resp_list.status_code == 200
        assert len(resp_list.json()["results"]) >= 10
