"""Tier 79: presupuestos de consultas y CPU de las lecturas públicas.

Fija tres invariantes medidos sobre el catálogo sintético completo:
- el estado único de configuración se resuelve con **una** consulta en frío;
- cada endpoint público respeta su techo de consultas SQL en frío;
- la portada serializa cada vehículo una sola vez aunque aparezca en varias colecciones,
  sin cambiar un solo byte del JSON servido.
"""
from __future__ import annotations

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext

from apps.catalog import views as catalog_views
from apps.platform_config.services import get_or_bootstrap_state

COLD_QUERY_BUDGET = {
    "/api/v1/config/public/": 1,
    "/api/v1/catalog/listings/?page_size=12": 4,
    "/api/v1/catalog/metadata/": 6,
    "/api/v1/catalog/home-curated/": 14,
}


@pytest.fixture()
def demo_catalog(db):
    call_command("seed_vertice", with_demo_data=True)
    cache.clear()
    return db


def _cold_get(path: str, client: Client | None = None):
    cache.clear()
    with CaptureQueriesContext(connection) as ctx:
        response = (client or Client()).get(path)
    return response, len(ctx)


@pytest.mark.django_db
def test_bootstrap_state_costs_one_query(demo_catalog):
    """El estado de configuración y su historial se leen en una sola consulta."""
    cache.clear()
    with CaptureQueriesContext(connection) as ctx:
        state = get_or_bootstrap_state()
        first = len(ctx)
    assert state.singleton_key == "primary"
    assert first == 1, [q["sql"][:90] for q in ctx.captured_queries]

    with CaptureQueriesContext(connection) as ctx:
        get_or_bootstrap_state()
    assert len(ctx) == 1


@pytest.mark.django_db
@pytest.mark.parametrize("path,budget", sorted(COLD_QUERY_BUDGET.items()))
def test_public_endpoints_respect_cold_query_budget(path, budget, demo_catalog):
    response, queries = _cold_get(path)
    assert response.status_code == 200, path
    assert queries <= budget, f"{path}: {queries} consultas en frío (techo {budget})"
    # Y en caliente, cero: la caché de lectura evita cualquier acceso a la base de datos.
    with CaptureQueriesContext(connection) as ctx:
        warm = Client().get(path)
    assert warm.status_code == 200
    assert len(ctx) == 0, [q["sql"][:90] for q in ctx.captured_queries]


@pytest.mark.django_db
def test_home_curated_serializes_each_listing_once(demo_catalog, monkeypatch):
    """35 apariciones en la portada, 16 vehículos reales: 16 serializaciones, no 35."""
    calls: list[int] = []
    original = catalog_views.VehicleListingListSerializer

    class CountingSerializer(original):  # type: ignore[misc, valid-type]
        def __init__(self, instance=None, *args, **kwargs):
            many = kwargs.get("many", args[0] if args else False)
            if not many and instance is not None and not isinstance(instance, (list, tuple)):
                calls.append(getattr(instance, "pk", 0))
            super().__init__(instance, *args, **kwargs)

    monkeypatch.setattr(catalog_views, "VehicleListingListSerializer", CountingSerializer)
    response, _ = _cold_get("/api/v1/catalog/home-curated/")
    assert response.status_code == 200

    payload = response.json()
    collections = (
        "featured_vehicles",
        "latest_arrivals",
        "exclusive_opportunities",
        "sports_vehicles",
        "premium_suvs",
        "executive_sedans",
        "hybrid_electric_vehicles",
    )
    appearances = sum(len(payload[key]) for key in collections)
    if payload.get("editorial_selection"):
        appearances += 1
    unique = {
        card["public_id"]
        for key in collections
        for card in payload[key]
    }
    if payload.get("editorial_selection"):
        unique.add(payload["editorial_selection"]["vehicle"]["public_id"])

    assert appearances > len(unique), "el catálogo de demostración debe repetir vehículos"
    assert len(calls) == len(unique), f"{len(calls)} serializaciones para {len(unique)} vehículos"


@pytest.mark.django_db
def test_home_curated_duplicate_cards_are_equal(demo_catalog):
    """Cada colección conserva el objeto completo y su contenido no diverge entre secciones."""
    cache.clear()
    payload = Client().get("/api/v1/catalog/home-curated/").json()
    seen: dict[str, dict] = {}
    for key in (
        "featured_vehicles",
        "latest_arrivals",
        "exclusive_opportunities",
        "sports_vehicles",
        "premium_suvs",
        "executive_sedans",
        "hybrid_electric_vehicles",
    ):
        for card in payload[key]:
            previous = seen.setdefault(card["public_id"], card)
            assert previous == card, f"{card['public_id']} difiere entre colecciones"
    if payload.get("editorial_selection"):
        flagship = payload["editorial_selection"]["vehicle"]
        assert seen.get(flagship["public_id"], flagship) == flagship
