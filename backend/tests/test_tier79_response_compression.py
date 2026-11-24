"""Tier 79: compresión gzip de las respuestas JSON de la API.

Comprueba el ahorro real de bytes sobre los endpoints públicos que descarga el escaparate, la
negociación de ``Accept-Encoding``, la coherencia de los validadores (ETag débil + 304) y que
nunca se recomprime el sobre cifrado ni las respuestas grandes de escritura.
"""
from __future__ import annotations

import gzip

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.test import Client

from vertice_config.compression import (
    GZIP_LEVEL,
    MIN_COMPRESS_BYTES,
    accepts_gzip,
    JsonResponseCompressionMiddleware,
)

PUBLIC_ENDPOINTS = (
    "/api/v1/catalog/home-curated/",
    "/api/v1/catalog/listings/?page_size=12",
    "/api/v1/catalog/metadata/",
    "/api/v1/config/public/",
)


def _client() -> Client:
    return Client(HTTP_ACCEPT_ENCODING="gzip, deflate, br")


@pytest.fixture()
def demo_catalog(db):
    """Catálogo sintético con el mismo volumen que una instalación recién entregada.

    Las pruebas de ahorro de bytes necesitan una portada curada de tamaño realista; si se
    ejecutan sobre una base vacía el payload son 359 B y no habría nada que comprimir.
    """
    call_command("seed_vertice", with_demo_data=True)
    cache.clear()
    return db


@pytest.mark.django_db
def test_public_endpoints_shrink_on_the_wire(demo_catalog):
    """Cada endpoint público baja de forma sustancial al comprimirse."""
    warm = Client(HTTP_ACCEPT_ENCODING="identity")
    compressed = _client()
    for path in PUBLIC_ENDPOINTS:
        cache.clear()
        plain = warm.get(path)
        cache.clear()
        packed = compressed.get(path)
        assert plain.status_code == 200, path
        assert packed.status_code == 200, path
        assert packed["Content-Encoding"] == "gzip", path
        body = gzip.decompress(packed.content)
        assert body == plain.content, f"{path}: el JSON descomprimido debe ser idéntico"
        assert len(packed.content) < len(plain.content), path
        # Al menos un 55 % de ahorro en todos los casos (portada y listado superan el 80 %).
        assert len(packed.content) <= len(plain.content) * 0.45, path
        assert packed["Vary"] and "Accept-Encoding" in packed["Vary"], path
        assert int(packed["Content-Length"]) == len(packed.content), path


@pytest.mark.django_db
def test_home_curated_payload_saving_is_measured(demo_catalog):
    """La portada curada, la carga más pesada del escaparate, ahorra > 85 % de bytes."""
    cache.clear()
    plain = Client(HTTP_ACCEPT_ENCODING="identity").get("/api/v1/catalog/home-curated/")
    cache.clear()
    packed = _client().get("/api/v1/catalog/home-curated/")
    assert len(plain.content) > 20_000
    assert len(packed.content) < len(plain.content) * 0.15
    assert gzip.decompress(packed.content) == plain.content


@pytest.mark.django_db
def test_client_without_gzip_gets_identity_and_vary(demo_catalog):
    response = Client(HTTP_ACCEPT_ENCODING="").get("/api/v1/catalog/home-curated/")
    assert response.status_code == 200
    assert "Content-Encoding" not in response.headers
    assert "Accept-Encoding" in response["Vary"]


@pytest.mark.django_db
def test_conditional_revalidation_survives_compression(demo_catalog):
    """El 304 sigue funcionando con el ETag débil que ve el navegador."""
    client = _client()
    first = client.get("/api/v1/catalog/home-curated/")
    etag = first["ETag"]
    assert etag.startswith('W/"'), etag

    again = client.get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH=etag)
    assert again.status_code == 304
    assert again.content == b""

    # Un cliente intermedio puede reenviar el validador fuerte original: también vale.
    strong = etag[2:]
    cache.clear()
    strong_hit = _client().get("/api/v1/catalog/home-curated/", HTTP_IF_NONE_MATCH=strong)
    assert strong_hit.status_code == 304


def test_accepts_gzip_negotiation():
    assert accepts_gzip("gzip") is True
    assert accepts_gzip("gzip, deflate, br") is True
    assert accepts_gzip("deflate, gzip;q=0.5") is True
    assert accepts_gzip("gzip;q=0") is False
    assert accepts_gzip("identity") is False
    assert accepts_gzip("*") is True
    assert accepts_gzip("*;q=0") is False
    assert accepts_gzip("") is False
    assert accepts_gzip(None) is False
    assert accepts_gzip("gzip;q=0.9, *;q=0") is True
    # Entradas absurdamente largas se truncan en lugar de costar CPU de parseo.
    assert accepts_gzip("x" * 5000) is False


class _FakeResponse:
    def __init__(self, payload: bytes, status: int = 200, content_type: str = "application/json"):
        self.content = payload
        self.status_code = status
        self.streaming = False
        self.headers: dict[str, str] = {"Content-Type": content_type}

    def has_header(self, name):
        return name in self.headers

    def get(self, name, default=None):
        return self.headers.get(name, default)

    def __setitem__(self, name, value):
        self.headers[name] = value

    def __getitem__(self, name):
        return self.headers[name]


def _middleware_for(response):
    return JsonResponseCompressionMiddleware(lambda request: response)


class _Request:
    def __init__(self, accept_encoding: str | None = "gzip"):
        self.META = {} if accept_encoding is None else {"HTTP_ACCEPT_ENCODING": accept_encoding}


def test_does_not_recompress_encrypted_envelopes_or_small_bodies():
    sealed = _FakeResponse(b"x" * 8000)
    sealed["X-Vertice-Encrypted"] = "1"
    assert _middleware_for(sealed)(_Request()).content == b"x" * 8000

    small = _FakeResponse(b"{}" * 10)
    assert _middleware_for(small)(_Request()).content == b"{}" * 10
    assert len(small.content) < MIN_COMPRESS_BYTES

    already = _FakeResponse(b"x" * 8000)
    already["Content-Encoding"] = "br"
    assert _middleware_for(already)(_Request()).content == b"x" * 8000

    html = _FakeResponse(b"<html>" + b"x" * 8000 + b"</html>", content_type="text/html")
    assert _middleware_for(html)(_Request()).content.startswith(b"<html>")

    error = _FakeResponse(b"x" * 8000, status=400)
    assert _middleware_for(error)(_Request()).content == b"x" * 8000


def test_compresses_large_json_and_degrades_etag():
    payload = b'{"items":[' + b'{"id":1},' * 500 + b"{}]}"
    response = _FakeResponse(payload)
    response["ETag"] = '"abc123"'
    result = _middleware_for(response)(_Request())
    assert result["Content-Encoding"] == "gzip"
    assert result["Content-Length"] == str(len(result.content))
    assert result["ETag"] == 'W/"abc123"'
    assert "Accept-Encoding" in result["Vary"]
    assert gzip.decompress(result.content) == payload
    assert GZIP_LEVEL <= 6  # Nivel intermedio: CPU acotada por petición.
