"""Suite TDD Tier 20: Eliminación completa de Concesionarios, Certificaciones y cualquier rastro de código muerto asociado."""
from __future__ import annotations

import json

import pytest
from django.core.management import call_command

from apps.accounts.models import User
from apps.cms.models import PublicPage


@pytest.mark.django_db
class TestRemoveDealersAndCertifications:
    def test_dealer_and_certification_endpoints_and_cms_pages_do_not_exist(self, client):
        call_command("seed_vertice", "--with-demo-data")

        # 1. Los endpoints de concesionarios ya no existen (404)
        assert client.get("/api/v1/catalog/dealers/").status_code == 404
        assert client.get("/api/v1/catalog/dealers/vertice-seleccion-madrid-norte/").status_code == 404

        # 2. La página CMS de garantía y certificación ya no existe en BD ni en API (404)
        assert not PublicPage.objects.filter(
            slug__in=["garantia-y-certificacion", "certificacion", "certificaciones"]
        ).exists()
        assert client.get("/api/v1/cms/pages/garantia-y-certificacion/").status_code == 404

    def test_public_config_pulse_and_listings_contain_zero_dealer_or_certification_references(self, client):
        call_command("seed_vertice", "--with-demo-data")

        cfg_resp = client.get("/api/v1/config/public/")
        assert cfg_resp.status_code == 200
        cfg = cfg_resp.json()["sections"]
        raw_cfg_lower = json.dumps(cfg, ensure_ascii=False).lower()

        from apps.platform_config.services import get_published_section

        assert "/concesionarios" not in raw_cfg_lower
        assert "concesionario" not in raw_cfg_lower
        assert "garantia-y-certificacion" not in raw_cfg_lower
        assert "certificaci" not in raw_cfg_lower
        assert "certificado vértice" not in raw_cfg_lower
        assert "dealer_directory" not in cfg["modules_features"]

        users_perms = get_published_section("users_permissions")
        assert "max_active_listings_dealer" not in users_perms
        assert "max_active_listings_professional" in users_perms

        pulse_resp = client.get("/api/v1/catalog/pulse/")
        assert pulse_resp.status_code == 200
        pulse = pulse_resp.json()
        assert "verified_dealers_count" not in pulse

        list_resp = client.get("/api/v1/catalog/listings/?page_size=24")
        assert list_resp.status_code == 200
        results = list_resp.json()["results"]
        assert len(results) >= 6
        for item in results:
            tags_lower = [t.lower() for t in item.get("commercial_tags", [])]
            assert "certificado vértice" not in tags_lower

        det_resp = client.get(f"/api/v1/catalog/listings/{results[0]['slug']}/")
        assert det_resp.status_code == 200
        seller = det_resp.json()["seller"]
        assert "dealer_slug" not in seller
        assert "dealer_verified" not in seller
        assert seller["seller_type"] in ("private", "professional")

        # El modelo User carece por completo de columnas muertas dealer_*
        for dead_attr in ("dealer_slug", "dealer_verified", "dealer_bio", "dealer_schedule"):
            assert not hasattr(User, dead_attr)
        assert not User.objects.filter(seller_type="dealer").exists()
