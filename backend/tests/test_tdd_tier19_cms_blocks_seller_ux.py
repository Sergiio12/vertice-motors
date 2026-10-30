"""Suite TDD Tier 19: Bloques editoriales CMS + aislamiento SEO Admin, gramática natural vendedor y location_label_es."""
from __future__ import annotations

import json

import pytest

from apps.accounts.models import User
from apps.cms.models import PublicPage
from apps.platform_config.management.commands.seed_vertice import Command as SeedCommand
from tests.conftest import login_api_client


def _api_json(resp):
    raw = resp.content.decode() if resp.content else "{}"
    return json.loads(raw) if raw else {}


@pytest.fixture()
def seeded_env(db):
    SeedCommand().handle(with_demo_data=True)
    superadmin = User.objects.get(email="superadmin.demo@verticemotors.local")
    buyer = User.objects.get(email="comprador.demo@verticemotors.local")
    seller = User.objects.get(email="vendedor.demo@verticemotors.local")
    return {"superadmin": superadmin, "buyer": buyer, "seller": seller}


@pytest.mark.django_db
class TestTier19BackendCapabilities:
    def test_catalog_cards_compute_deduplicated_location_label_es_on_backend(
        self, client, seeded_env
    ):
        list_resp = client.get("/api/v1/catalog/listings/?page_size=24")
        assert list_resp.status_code == 200
        results = _api_json(list_resp)["results"]

        # Deduplicación universal de localidad en tarjetas (Sevilla en vez de Sevilla, Sevilla)
        sevilla_item = next(i for i in results if i["city"] == "Sevilla")
        assert sevilla_item["location_label_es"] == "Sevilla"

        plasencia_item = next(i for i in results if i["city"] == "Plasencia")
        assert plasencia_item["location_label_es"] == "Plasencia (Cáceres)"

    def test_cms_public_blocks_and_admin_cms_strictly_strips_and_rejects_technical_seo_fields(
        self, client, seeded_env
    ):
        page = PublicPage.objects.get(slug="sobre-nosotros")
        page.body_markdown = (
            "Los vehículos en **VÉRTICE Motors** cuentan con especificaciones transparentes.\n\n"
            "## Qué revisamos antes de publicar\n\n"
            "- Historial oficial de mantenimiento y kilometraje\n"
            "- Coherencia documental e inspección visual"
        )
        page.save()

        pub_resp = client.get("/api/v1/cms/pages/sobre-nosotros/")
        assert pub_resp.status_code == 200
        pub_data = _api_json(pub_resp)
        blocks = pub_data.get("content_blocks", [])
        assert [b["type"] for b in blocks] == ["paragraph", "heading", "bullet_list"]
        assert blocks[1]["text"] == "Qué revisamos antes de publicar"
        assert len(blocks[2]["items"]) == 2
        assert pub_data.get("reading_time_label_es")

        admin_client = login_api_client(
            seeded_env["superadmin"], "VerticeDemo!2026#Sup", complete_mfa=True
        )
        adm_list = admin_client.get("/api/v1/admin/cms/pages/")
        assert adm_list.status_code == 200
        for row in _api_json(adm_list)["results"]:
            assert "meta_title" not in row
            assert "meta_description" not in row
            assert "is_indexable" not in row

        forbidden_patch = admin_client.patch(
            "/api/v1/admin/cms/pages/sobre-nosotros/",
            data={"meta_title": "SEO técnico prohibido"},
            format="json",
        )
        assert forbidden_patch.status_code == 403
        assert _api_json(forbidden_patch)["error"]["code"] == "technical_parameter_locked"

    def test_seller_dashboard_natural_grammar_analytics_bar_width_and_quote_labeled_terms(
        self, client, seeded_env
    ):
        seller_client = login_api_client(
            seeded_env["seller"], "VerticeDemo!2026#Sel", complete_mfa=False
        )
        dash_resp = seller_client.get("/api/v1/seller/dashboard-summary/")
        assert dash_resp.status_code == 200
        tips = _api_json(dash_resp)["action_tips_es"]
        joined_tips = " ".join(tips)
        assert "(s)" not in joined_tips
        assert "(es)" not in joined_tips
        assert "1 anuncio en revisión" in joined_tips

        admin_client = login_api_client(
            seeded_env["superadmin"], "VerticeDemo!2026#Sup", complete_mfa=True
        )
        ana_resp = admin_client.get("/api/v1/admin/analytics/overview/")
        assert ana_resp.status_code == 200
        by_cat = _api_json(ana_resp)["inventory"]["byCategory"]
        assert all("bar_width_pct" in c and c["bar_width_pct"] >= 4 for c in by_cat)

        quote_resp = client.post(
            "/api/v1/catalog/listings/porsche-taycan-4s-performance-plus-2025/quote/",
            data=json.dumps({"down_payment_pct": 20, "months": 60}),
            content_type="application/json",
        )
        assert quote_resp.status_code == 200
        q_data = _api_json(quote_resp)
        assert any(
            t["months"] == 60 and t["label_es"] == "60 meses (5 años)"
            for t in q_data.get("terms_labeled", [])
        )
