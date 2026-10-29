"""
Pruebas TDD Tier 14 — Red nacional de concesionarios verificados, escaparate equilibrado y resiliencia QA.
"""
from __future__ import annotations

import pytest
from django.conf import settings
from django.core.management import call_command


@pytest.mark.django_db
def test_seed_demo_data_provides_multi_region_verified_dealers_and_balanced_featured_grid(client):
    """
    El comando `seed_vertice --with-demo-data` debe poblar al menos 3 concesionarios verificados
    en distintas ciudades de España y 6 unidades seleccionadas (`featured=1`) para un escaparate 3x2 equilibrado.
    """
    call_command("seed_vertice", "--with-demo-data")

    dealers_resp = client.get("/api/v1/catalog/dealers/?verified=1")
    assert dealers_resp.status_code == 200
    dealers = dealers_resp.json()["results"]
    assert len(dealers) >= 3
    cities = {d["city"] for d in dealers}
    assert {"Madrid", "Barcelona", "Cáceres"}.issubset(cities)

    featured_resp = client.get("/api/v1/catalog/listings/?featured=1&page_size=6")
    assert featured_resp.status_code == 200
    assert len(featured_resp.json()["results"]) == 6


def test_public_read_rate_limits_support_spa_browsing_while_keeping_mutations_strict():
    """
    Las lecturas anónimas de escaparate permiten navegación fluida SPA (>= 600/minute)
    mientras que `auth_sensitive` y `contact_inquiry` permanecen estrictamente acotados.
    """
    rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]
    anon_num = int(str(rates["anon"]).split("/")[0])
    assert anon_num >= 600
    assert rates["auth_sensitive"] == "20/minute"
    assert rates["contact_inquiry"] == "10/minute"
