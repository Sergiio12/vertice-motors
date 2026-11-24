"""
Suite TDD Tier 28 — Estudio Ejecutivo de Personalización, Inteligencia Operativa y Blindaje Total de Superficies Admin.

Verifica:
1. Trazabilidad inmutable completa en el ciclo de vida de FAQs (`faq_created`, `faq_updated`, `faq_deleted`).
2. Protección contra borrado accidental de páginas legales troncales (`privacidad`, `aviso-legal-operador`, etc.).
3. Bloqueo de esquemas URI ofuscados (`java\\nscript:`, `data:image/svg+xml`, `<iframe`) y open-redirects (`//evil`) en CMS y navegación.
4. Exportación CSV de auditoría (`/api/v1/admin/audit-logs/export-csv/`) con neutralización anti-inyección de fórmulas (CWE-1236) y auto-auditoría.
5. Enriquecimiento ejecutivo de `/api/v1/admin/analytics/overview/` con `catalogHealth`, `priorityQueue` y `recentActivity` sin exposición técnica.
"""
from __future__ import annotations

import pytest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record_audit_event, verify_audit_chain_integrity
from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from apps.cms.models import PublicPage
from tests.conftest import login_api_client


def _create_pending_listing(owner: User, suffix: str) -> VehicleListing:
    cat = VehicleCategory.objects.get(slug="coches")
    brand = Brand.objects.get(slug="porsche")
    return VehicleListing.objects.create(
        owner=owner,
        category=cat,
        brand=brand,
        model_name=f"911 Carrera {suffix}",
        title=f"Porsche 911 Carrera {suffix}",
        year=2024,
        price_eur=138000,
        mileage_km=9400,
        power_cv=385,
        fuel_type="gasolina",
        transmission="automatico",
        province="Madrid",
        city="Madrid",
        description="Unidad cuidada esperando validación editorial.",
        status="pending_moderation",
    )


@pytest.mark.django_db
class TestTier28AdminStudioAndHardening:
    def test_cms_faq_lifecycle_records_immutable_audit_events(self, users):
        client = login_api_client(users["admin"], "SafePassword!2026#Adm")

        create_res = client.post(
            "/api/v1/admin/cms/faqs/",
            {
                "category": "Proceso de compra",
                "question": "¿Cómo agendo una visita presencial?",
                "answer": "Desde cualquier ficha publicada puede solicitar día y franja horaria.",
                "sort_order": 1,
                "is_published": True,
            },
            format="json",
        )
        assert create_res.status_code == 201
        faq_id = create_res.json()["id"]
        assert AuditLog.objects.filter(domain="cms", action="faq_created", target_id=str(faq_id)).exists()

        patch_res = client.patch(
            f"/api/v1/admin/cms/faqs/{faq_id}/",
            {"answer": "Puede solicitar cita presencial directamente desde la ficha del vehículo."},
            format="json",
        )
        assert patch_res.status_code == 200
        assert AuditLog.objects.filter(domain="cms", action="faq_updated", target_id=str(faq_id)).exists()

        del_res = client.delete(f"/api/v1/admin/cms/faqs/{faq_id}/")
        assert del_res.status_code == 204
        assert AuditLog.objects.filter(domain="cms", action="faq_deleted", target_id=str(faq_id)).exists()
        assert verify_audit_chain_integrity()["valid"] is True

    def test_protected_system_cms_pages_cannot_be_deleted_accidentally(self, users):
        client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        PublicPage.objects.get_or_create(
            slug="privacidad",
            defaults={
                "title": "Política de Privacidad",
                "summary": "Información legal sobre tratamiento de datos.",
                "body_markdown": "## Responsable del tratamiento\n\nTexto institucional.",
                "is_published": True,
            },
        )

        blocked_res = client.delete("/api/v1/admin/cms/pages/privacidad/")
        assert blocked_res.status_code == 400
        assert blocked_res.json()["error"]["code"] == "protected_system_page"
        assert PublicPage.objects.filter(slug="privacidad").exists()
        assert AuditLog.objects.filter(
            domain="cms",
            action="protected_page_delete_blocked",
            outcome="denied",
        ).exists()

        custom_create = client.post(
            "/api/v1/admin/cms/pages/",
            {
                "title": "Guía de revisión previa",
                "summary": "Recomendaciones prácticas antes de visitar un vehículo.",
                "body_markdown": "## Consejos prácticos\n\n- Revisar historial de mantenimiento.",
                "is_published": True,
            },
            format="json",
        )
        assert custom_create.status_code == 201
        custom_slug = custom_create.json()["slug"]

        custom_del = client.delete(f"/api/v1/admin/cms/pages/{custom_slug}/")
        assert custom_del.status_code == 204
        assert not PublicPage.objects.filter(slug=custom_slug).exists()
        assert AuditLog.objects.filter(domain="cms", action="public_page_deleted", target_id=custom_slug).exists()

    def test_cms_and_platform_config_reject_obfuscated_schemes_and_open_redirect_links(self, users):
        client = login_api_client(users["admin"], "SafePassword!2026#Adm")

        bad_cms = client.post(
            "/api/v1/admin/cms/pages/",
            {
                "title": "Página con vector ofuscado",
                "summary": "Resumen limpio",
                "body_markdown": "Enlace malicioso java\nscript:alert(1) incrustado",
                "is_published": True,
            },
            format="json",
        )
        assert bad_cms.status_code == 400

        bad_iframe_faq = client.post(
            "/api/v1/admin/cms/faqs/",
            {
                "category": "General",
                "question": "¿Acepta marcos externos?",
                "answer": "<iframe src='https://evil.example'></iframe>",
                "sort_order": 1,
                "is_published": True,
            },
            format="json",
        )
        assert bad_iframe_faq.status_code == 400

        open_redirect_cfg = client.patch(
            "/api/v1/admin/config/sections/content_pages/",
            {
                "values": {
                    "header_links": [
                        {"label": "Catálogo", "href": "//evil-phishing.example/login", "external": False},
                    ]
                }
            },
            format="json",
        )
        assert open_redirect_cfg.status_code == 400

        insecure_http_cfg = client.patch(
            "/api/v1/admin/config/sections/content_pages/",
            {
                "values": {
                    "footer_links": [
                        {"label": "Enlace sin cifrar", "href": "http://insecure.example/info", "external": True},
                    ]
                }
            },
            format="json",
        )
        assert insecure_http_cfg.status_code == 400

        valid_cfg = client.patch(
            "/api/v1/admin/config/sections/content_pages/",
            {
                "values": {
                    "header_links": [
                        {"label": "Catálogo", "href": "/catalogo", "external": False},
                        {"label": "Soporte", "href": "https://verticemotors.es/contacto", "external": True},
                    ]
                }
            },
            format="json",
        )
        assert valid_cfg.status_code == 200

    def test_admin_audit_logs_csv_export_neutralizes_formulas_and_self_audits(self, users):
        user_client = login_api_client(users["buyer"], "SafePassword!2026#Buy")
        denied = user_client.get("/api/v1/admin/audit-logs/export-csv/")
        assert denied.status_code == 403

        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        record_audit_event(
            domain="moderation",
            action="listing_transition_reject",
            summary="=CMD|'/C calc'!A0 intento de fórmula en resumen",
            actor=users["admin"],
            outcome="success",
        )

        res = admin_client.get("/api/v1/admin/audit-logs/export-csv/?domain=moderation")
        assert res.status_code == 200
        assert "text/csv" in res["Content-Type"]
        assert "no-store" in res["Cache-Control"]
        assert "noindex" in res["X-Robots-Tag"]

        csv_body = res.content.decode("utf-8-sig")
        assert "'=CMD|'/C calc'!A0" in csv_body
        assert ',"=CMD|' not in csv_body
        assert AuditLog.objects.filter(domain="audit", action="audit_logs_exported").exists()

    def test_admin_analytics_overview_includes_catalog_health_priority_queue_and_recent_activity(self, users):
        admin_client = login_api_client(users["admin"], "SafePassword!2026#Adm")
        _create_pending_listing(users["seller_a"], "PendienteT28")

        res = admin_client.get("/api/v1/admin/analytics/overview/")
        assert res.status_code == 200
        payload = res.json()

        assert "catalogHealth" in payload
        assert payload["catalogHealth"]["activeBrands"] >= 1
        assert "listingsWithoutPhotos" in payload["catalogHealth"]
        assert "featuredPublished" in payload["catalogHealth"]

        assert "priorityQueue" in payload
        assert any("PendienteT28" in item["title"] for item in payload["priorityQueue"])

        assert "recentActivity" in payload
        assert isinstance(payload["recentActivity"], list)
        for ev in payload["recentActivity"]:
            assert "entry_hash" not in ev
            assert "prev_hash" not in ev
