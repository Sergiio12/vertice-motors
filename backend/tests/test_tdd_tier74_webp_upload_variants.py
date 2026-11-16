"""Tier 74 — Variantes WebP de las fotografías subidas por los vendedores.

Las fotos de anuncio se re-codifican como JPEG de hasta 1920x1440 (200-600 kB). A partir de
este nivel se generan además las mismas cuatro variantes WebP que usa el escaparate
(160/560/760/1100 px), de forma que las tarjetas del catálogo y la ficha descarguen solo el
tamaño que necesitan. También se borran del disco al eliminar la fotografía.
"""
from __future__ import annotations

import io

import pytest
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from apps.catalog.image_security import validate_and_store_listing_image
from apps.catalog.image_variants import (
    WEBP_WIDTHS,
    delete_webp_variants,
    generate_webp_variants,
    variant_paths,
)


def _jpeg_upload(width: int = 1408, height: int = 768, *, noise: bool = True) -> SimpleUploadedFile:
    """JPEG sintético con textura (fotografía simulada) y EXIF con GPS ficticio."""
    buf = io.BytesIO()
    image = Image.new("RGB", (width, height), color=(18, 42, 30))
    if noise:
        pixels = image.load()
        for x in range(0, width, 7):
            for y in range(0, height, 5):
                pixels[x, y] = ((x * 7) % 255, (y * 5) % 255, (x + y) % 255)
    exif = Image.Exif()
    exif[0x010F] = "VÉRTICE Motors"  # Make del dispositivo: debe desaparecer al re-codificar
    exif[0x0132] = "2026:05:01 10:20:30"  # DateTime original
    image.save(buf, format="JPEG", quality=90, exif=exif)
    return SimpleUploadedFile("foto-cliente.jpg", buf.getvalue(), content_type="image/jpeg")


@pytest.mark.django_db
def test_upload_generates_webp_variants_alongside_clean_jpeg(tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    upload = _jpeg_upload()

    image_url, width, height = validate_and_store_listing_image(
        uploaded_file=upload,
        listing_public_id="2c1f5d4a-6a8b-4c1a-9c3e-0a1b2c3d4e5f",
    )

    assert image_url.endswith(".jpg")
    assert (width, height) == (1408, 768)

    media_root = tmp_path.resolve()
    jpeg_path = media_root / image_url.replace(str(settings.MEDIA_URL), "", 1)
    assert jpeg_path.exists()

    # Cuatro variantes WebP, todas más ligeras que el JPEG y con el ancho exacto.
    variants = variant_paths(jpeg_path)
    assert set(variants) == set(WEBP_WIDTHS)
    jpeg_bytes = jpeg_path.stat().st_size
    for target_width, path in variants.items():
        assert path.exists(), f"falta la variante {target_width}"
        assert path.stat().st_size < jpeg_bytes
        with Image.open(path) as variant:
            assert variant.format == "WEBP"
            assert variant.width == target_width

    # El JPEG guardado no conserva metadatos EXIF del cliente (ni GPS).
    with Image.open(jpeg_path) as clean:
        assert not clean.getexif()


@pytest.mark.django_db
def test_small_photos_never_get_upscaled_variants(tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    upload = _jpeg_upload(width=400, height=300, noise=False)

    image_url, width, height = validate_and_store_listing_image(
        uploaded_file=upload,
        listing_public_id="3d2e6f5b-7b9c-4d2b-8d4f-1b2c3d4e5f60",
    )
    jpeg_path = tmp_path.resolve() / image_url.replace(str(settings.MEDIA_URL), "", 1)

    assert (width, height) == (400, 300)
    variants = variant_paths(jpeg_path)
    assert variants[160].exists() and variants[160].name.endswith("-160.webp")

    # Las cuatro variantes existen (el srcset nunca apunta a un fichero ausente)…
    assert all(path.exists() for path in variants.values())
    # …pero ninguna amplía los píxeles por encima de la fotografía original.
    for target_width, path in variants.items():
        with Image.open(path) as variant:
            assert variant.width == min(target_width, 400)
            assert variant.width <= 400


def test_variant_generation_is_idempotent_and_forced_on_demand(tmp_path):
    source = tmp_path / "coche.jpg"
    image = Image.new("RGB", (1408, 768), color=(30, 60, 45))
    image.save(source, format="JPEG", quality=90)

    first = generate_webp_variants(source)
    assert len(first) == len(WEBP_WIDTHS)
    stamps = {path: path.stat().st_mtime_ns for path in first}

    # Segunda pasada: reutiliza los ficheros existentes (no reescribe).
    second = generate_webp_variants(source)
    assert second == first
    assert all(path.stat().st_mtime_ns == stamps[path] for path in second)

    # Con `force` se regeneran.
    forced = generate_webp_variants(source, force=True)
    assert len(forced) == len(WEBP_WIDTHS)


def test_delete_variants_removes_only_the_associated_files(tmp_path):
    source = tmp_path / "moto.jpg"
    Image.new("RGB", (640, 480), color=(40, 40, 40)).save(source, format="JPEG")
    neighbour = tmp_path / "otra.jpg"
    Image.new("RGB", (640, 480), color=(10, 10, 10)).save(neighbour, format="JPEG")

    generate_webp_variants(source)
    generate_webp_variants(neighbour)

    removed = delete_webp_variants(source)
    assert removed >= 1
    assert not any(path.exists() for path in variant_paths(source).values())
    assert any(path.exists() for path in variant_paths(neighbour).values())


def test_invalid_image_is_rejected_before_variants_are_created(tmp_path, settings):
    settings.MEDIA_ROOT = tmp_path
    bogus = SimpleUploadedFile("no-es-foto.jpg", b"<html>no</html>", content_type="image/jpeg")

    with pytest.raises(ValidationError):
        validate_and_store_listing_image(
            uploaded_file=bogus,
            listing_public_id="4e3f7a6c-8c0d-4e3c-9e5a-2c3d4e5f6071",
        )

    # Ningún fichero suelto en el almacenamiento.
    assert not list(tmp_path.rglob("*.webp"))
