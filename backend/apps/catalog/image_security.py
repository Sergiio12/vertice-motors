"""Validación real de contenido binario de imágenes, saneado EXIF y nombres seguros UUID."""
from __future__ import annotations

import io
import uuid
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from PIL import Image, UnidentifiedImageError

from apps.catalog.image_variants import generate_webp_variants

Image.MAX_IMAGE_PIXELS = 24_000_000  # Protección contra bombas de descompresión

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MIN_DIMENSION = 120
MAX_DIMENSION = 6000


def validate_and_store_listing_image(*, uploaded_file, listing_public_id: str, max_mb: int = 6) -> tuple[str, int, int]:
    max_bytes = max(1, min(10, int(max_mb))) * 1024 * 1024
    if uploaded_file.size > max_bytes:
        raise ValidationError(f"El archivo supera el tamaño máximo permitido ({max_mb} MB).")

    raw_bytes = uploaded_file.read(max_bytes + 1)
    if len(raw_bytes) > max_bytes:
        raise ValidationError(f"El archivo supera el límite de {max_mb} MB.")

    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            fmt = (probe.format or "").upper()
            if fmt not in ALLOWED_FORMATS:
                raise ValidationError("Formato de imagen no permitido. Utilice JPEG, PNG o WebP reales.")
            probe.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        raise ValidationError("El archivo enviado no es una imagen válida o está dañado.") from exc

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.load()
            width, height = img.size
            if width < MIN_DIMENSION or height < MIN_DIMENSION:
                raise ValidationError(f"Dimensiones demasiado reducidas (mínimo {MIN_DIMENSION}x{MIN_DIMENSION} px).")
            if width > MAX_DIMENSION or height > MAX_DIMENSION:
                raise ValidationError(f"Dimensiones excesivas (máximo {MAX_DIMENSION}x{MAX_DIMENSION} px).")

            # Re-codificación limpia en RGB eliminando metadatos EXIF/GPS potencialmente sensibles
            clean_rgb = img.convert("RGB")
            if width > 1920 or height > 1440:
                clean_rgb.thumbnail((1920, 1440), Image.Resampling.LANCZOS)
                width, height = clean_rgb.size

            safe_listing_dir = Path(settings.MEDIA_ROOT) / "listings" / str(uuid.UUID(str(listing_public_id)))
            safe_listing_dir.mkdir(parents=True, exist_ok=True)

            safe_filename = f"{uuid.uuid4().hex}.jpg"
            dest_path = (safe_listing_dir / safe_filename).resolve()
            if not str(dest_path).startswith(str(Path(settings.MEDIA_ROOT).resolve())):
                raise ValidationError("Ruta de almacenamiento inválida.")

            clean_rgb.save(dest_path, format="JPEG", quality=86, optimize=True)
            # Variantes WebP ligeras (160/560/760/1100 px) para que las tarjetas y la ficha
            # descarguen únicamente el tamaño que necesitan.
            generate_webp_variants(dest_path)
    except ValidationError:
        raise
    except Exception as exc:
        raise ValidationError("No fue posible procesar de forma segura la imagen subida.") from exc

    public_url = f"{settings.MEDIA_URL}listings/{uuid.UUID(str(listing_public_id))}/{safe_filename}"
    return public_url, width, height
