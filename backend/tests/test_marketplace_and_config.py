"""Pruebas de configurabilidad total, validación WCAG, dependencias, reversión y flujos de negocio."""
from __future__ import annotations

from django.core.cache import cache
from rest_framework.test import APIClient

from apps.catalog.models import Brand, VehicleCategory
from tests.conftest import login_api_client


def test_public_vs_private_config_isolation_and_unauthorized_admin_access(users):
    anon = APIClient()
    pub_resp = anon.get("/api/v1/config/public/")
    assert pub_resp.status_code == 200
    sections = pub_resp.json()["sections"]

    # Secciones públicas presentes
    assert "visual_identity" in sections
    assert "modules_features" in sections

    # Secciones privadas estrictamente ausentes del endpoint público
    for private_sec in ("security_critical", "communications", "users_permissions", "audit", "integrations"):
        assert private_sec not in sections

    # Visitante o comprador no pueden activar ?preview=1
    assert anon.get("/api/v1/config/public/?preview=1").status_code == 403
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    assert buyer_client.get("/api/v1/config/public/?preview=1").status_code == 403
    assert buyer_client.get("/api/v1/admin/config/").status_code == 403

    # Moderador tampoco puede acceder al hub de configuración administrativa
    mod_client = login_api_client(users["moderator"], "SafePassword!2026#Mod")
    assert mod_client.get("/api/v1/admin/config/").status_code == 403

    # Admin ordinario ve sus secciones de negocio pero NO lee ni edita `security_critical`
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True, reauth=True)
    hub_resp = admin_client.get("/api/v1/admin/config/")
    assert hub_resp.status_code == 200
    assert "visual_identity" in hub_resp.json()["published"]
    assert "security_critical" not in hub_resp.json()["published"]
    assert (
        admin_client.patch(
            "/api/v1/admin/config/sections/security_critical/",
            {"values": {"session_timeout_minutes": 120}},
            format="json",
        ).status_code
        == 403
    )


def test_insecure_and_invalid_configurations_rejected_preserving_consistency(users):
    sup_client = login_api_client(users["superadmin"], "SafePassword!2026#Sup", complete_mfa=True, reauth=True)

    # 1. Contraste WCAG insuficiente (texto oscuro sobre fondo oscuro) -> rechazado 400
    low_contrast = sup_client.patch(
        "/api/v1/admin/config/sections/visual_identity/",
        {"values": {"text_primary": "#151A17", "bg_primary": "#0A0D0B"}},
        format="json",
    )
    assert low_contrast.status_code == 400

    # 2. Inyección XSS en titular de portada -> rechazado 400
    xss_attempt = sup_client.patch(
        "/api/v1/admin/config/sections/homepage/",
        {"values": {"hero_title": "Ofertas <script>alert(1)</script>"}},
        format="json",
    )
    assert xss_attempt.status_code == 400

    # 3. Violación de dependencias entre módulos (desactivar `catalog_public` dejando `favorites` activo) -> 400
    dep_violation = sup_client.patch(
        "/api/v1/admin/config/sections/modules_features/",
        {"values": {"catalog_public": False}},
        format="json",
    )
    assert dep_violation.status_code == 400

    # 4. Intento de desactivar MFA administrativo o auditoría -> 400
    disable_mfa = sup_client.patch(
        "/api/v1/admin/config/sections/security_critical/",
        {"values": {"require_admin_mfa": False}},
        format="json",
    )
    assert disable_mfa.status_code == 400

    # 5. Plantilla de correo con variable secreta no autorizada -> 400
    secret_tpl = sup_client.patch(
        "/api/v1/admin/config/sections/communications/",
        {
            "values": {
                "templates": {
                    "welcome_registration": {
                        "subject": "Hola",
                        "body": "Clave {{DJANGO_SECRET_KEY}}",
                    }
                }
            }
        },
        format="json",
    )
    assert secret_tpl.status_code == 400

    # Verificar que el sistema sigue consistente tras los rechazos
    pub_after = APIClient().get("/api/v1/config/public/")
    assert pub_after.status_code == 200
    assert pub_after.json()["sections"]["visual_identity"]["bg_primary"] == "#0A0D0B"


def test_visual_config_draft_preview_publish_persistence_and_rollback(users):
    admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm", complete_mfa=True)
    anon = APIClient()

    # Guardar cambio visual válido en borrador (nuevo acento lima luminoso con alto contraste sobre tinta oscura)
    draft_resp = admin_client.patch(
        "/api/v1/admin/config/sections/visual_identity/",
        {
            "values": {
                "brand_tagline": "Showroom Especializado de Ingeniería",
                "brand_accent": "#C6F752",
                "text_on_accent": "#0A0F08",
            }
        },
        format="json",
    )
    assert draft_resp.status_code == 200
    assert draft_resp.json()["hasUnpublishedChanges"] is True

    # Visitante público sigue viendo v1 publicada
    assert anon.get("/api/v1/config/public/").json()["sections"]["visual_identity"]["brand_accent"] == "#B8F23A"

    # Admin previsualiza borrador con ?preview=1 antes de publicar
    preview_data = admin_client.get("/api/v1/config/public/?preview=1").json()
    assert preview_data["isPreview"] is True
    assert preview_data["sections"]["visual_identity"]["brand_accent"] == "#C6F752"

    # Publicar a v2
    pub_resp = admin_client.post(
        "/api/v1/admin/config/publish/",
        {"change_summary": "Actualización de lema y acento lima de campaña"},
        format="json",
    )
    assert pub_resp.status_code == 200
    assert pub_resp.json()["publishedVersion"] == 2

    # Simular reinicio de caché de aplicación y verificar persistencia en BD
    cache.clear()
    after_restart = anon.get("/api/v1/config/public/").json()
    assert after_restart["version"] == 2
    assert after_restart["sections"]["visual_identity"]["brand_accent"] == "#C6F752"
    assert after_restart["sections"]["visual_identity"]["brand_tagline"] == "Showroom Especializado de Ingeniería"

    # Revertir a v1
    rb_resp = admin_client.post("/api/v1/admin/config/rollback/1/", format="json")
    assert rb_resp.status_code == 200
    assert rb_resp.json()["publishedVersion"] == 3
    assert anon.get("/api/v1/config/public/").json()["sections"]["visual_identity"]["brand_accent"] == "#B8F23A"


def test_complete_marketplace_lifecycle_seller_moderator_buyer(users):
    cat_motos = VehicleCategory.objects.get(slug="motos")
    brand_ducati = Brand.objects.get(slug="ducati")

    seller_client = login_api_client(users["seller_a"], "SafePassword!2026#SelA")
    mod_client = login_api_client(users["moderator"], "SafePassword!2026#Mod")
    buyer_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
    anon = APIClient()

    # 1. Vendedor crea anuncio de moto con atributos dinámicos validados
    create_resp = seller_client.post(
        "/api/v1/seller/listings/",
        {
            "category_slug": cat_motos.slug,
            "brand_slug": brand_ducati.slug,
            "model_name": "Streetfighter V4 S",
            "title": "Ducati Streetfighter V4 S Öhlins",
            "year": 2025,
            "price_eur": 25900,
            "mileage_km": 1800,
            "power_cv": 208,
            "fuel_type": "gasolina",
            "transmission": "manual",
            "province": "Cáceres",
            "city": "Cáceres",
            "description": "Unidad impecable con mantenimiento oficial sellado y neumáticos Pirelli nuevos.",
            "commercial_tags": ["Entrega inmediata", "Único propietario"],
            "dynamic_attributes": {
                "tipo_moto": "Naked",
                "cilindrada_cc": 1103,
                "carnet_requerido": "A",
                "peso_kg": 197,
            },
        },
        format="json",
    )
    assert create_resp.status_code == 201
    listing = create_resp.json()
    pub_id = listing["public_id"]
    slug = listing["slug"]

    # 2. Vendedor envía a revisión -> pasa a `pending_moderation` (aún oculto al público)
    sub_resp = seller_client.post(f"/api/v1/seller/listings/{pub_id}/transition/", {"action": "submit"}, format="json")
    assert sub_resp.status_code == 200
    assert sub_resp.json()["status"] == "pending_moderation"
    assert anon.get(f"/api/v1/catalog/listings/{slug}/").status_code == 404

    # 3. Moderador aprueba anuncio -> pasa a `published`
    app_resp = mod_client.post(
        f"/api/v1/seller/listings/{pub_id}/transition/",
        {"action": "approve", "notes": "Documentación y fotos verificadas."},
        format="json",
    )
    assert app_resp.status_code == 200
    assert app_resp.json()["status"] == "published"

    # 4. Comprador filtra por categoría `motos` + provincia `Cáceres` + atributo dinámico `attr_tipo_moto=Naked`
    search_resp = buyer_client.get("/api/v1/catalog/listings/?category=motos&province=Cáceres&attr_tipo_moto=Naked")
    assert search_resp.status_code == 200
    assert search_resp.json()["count"] == 1
    assert search_resp.json()["results"][0]["slug"] == slug

    # 5. Comprador guarda en favoritos y contacta al vendedor
    fav_resp = buyer_client.post("/api/v1/favorites/", {"listing_public_id": pub_id}, format="json")
    assert fav_resp.status_code == 201
    assert buyer_client.get("/api/v1/favorites/").json()["results"][0]["slug"] == slug

    contact_resp = buyer_client.post(
        f"/api/v1/catalog/listings/{slug}/contact/",
        {
            "sender_name": "Lucía Compradora",
            "sender_email": "buyer@test.local",
            "sender_phone": "+34 611 222 333",
            "topic": "Concertar visita o prueba",
            "message": "Buenas tardes, me gustaría ver la moto este viernes en Cáceres.",
        },
        format="json",
    )
    assert contact_resp.status_code == 201

    # 6. Vendedor recibe la consulta y finalmente marca la moto como vendida
    inq_resp = seller_client.get("/api/v1/seller/inquiries/")
    assert inq_resp.status_code == 200
    assert len(inq_resp.json()["results"]) == 1

    sold_resp = seller_client.post(
        f"/api/v1/seller/listings/{pub_id}/transition/",
        {"action": "mark_sold"},
        format="json",
    )
    assert sold_resp.status_code == 200
    assert sold_resp.json()["status"] == "sold"
