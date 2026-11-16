"""Variantes WebP de las fotografías subidas por los vendedores.

Las fotos de los anuncios se guardan re-codificadas como JPEG (máx. 1920x1440), lo que en un
móvil supone entre 200 kB y 600 kB por imagen: demasiado para una tarjeta que se muestra a
356 px. Aquí generamos las mismas cuatro variantes WebP que usan las fotografías del
escapate (160 / 560 / 760 / 1100 px) para que el navegador descargue solo lo que necesita.
"""
from __future__ import annotations

import logging
from pathlib import Path

from PIL import Image

logger = logging.getLogger(__name__)

# Ancho destino -> (calidad WebP, método de compresión). Idéntico a scripts/optimize_media_images.py
WEBP_WIDTHS: dict[int, tuple[int, int]] = {
    160: (72, 6),
    560: (74, 6),
    760: (76, 6),
    1100: (78, 6),
}


def variant_paths(jpeg_path: Path) -> dict[int, Path]:
    """Rutas de las variantes WebP asociadas a un JPEG (sin comprobar que existan)."""
    return {width: jpeg_path.with_name(f"{jpeg_path.stem}-{width}.webp") for width in WEBP_WIDTHS}


def generate_webp_variants(jpeg_path: Path, *, force: bool = False) -> list[Path]:
    """Genera (o reutiliza) las cuatro variantes WebP de `jpeg_path`.

    Es idempotente: solo reescribe una variante cuando falta, cuando el JPEG es más reciente o
    cuando se pide `force`.

    Nunca amplía píxeles: si la fotografía es más estrecha que un ancho destino, esa variante se
    genera a la resolución nativa (el navegador la elige igualmente, y el resultado visual es
    idéntico al de servir el original). Así el `srcset` de la interfaz siempre encuentra fichero
    y ningún tamaño acaba en un 404.
    """
    jpeg_path = Path(jpeg_path)
    if not jpeg_path.exists():
        return []

    created: list[Path] = []
    try:
        with Image.open(jpeg_path) as source:
            base = source.convert("RGB")
            source_width, source_height = base.size
            for width, (quality, method) in WEBP_WIDTHS.items():
                target = jpeg_path.with_name(f"{jpeg_path.stem}-{width}.webp")
                if (
                    not force
                    and target.exists()
                    and target.stat().st_mtime >= jpeg_path.stat().st_mtime
                ):
                    created.append(target)
                    continue
                if width >= source_width:
                    encoded = base
                else:
                    height = max(1, round(source_height * (width / source_width)))
                    encoded = base.resize((width, height), Image.Resampling.LANCZOS)
                encoded.save(target, "WEBP", quality=quality, method=method)
                created.append(target)
    except Exception:  # noqa: BLE001 - una foto ilegible nunca debe romper la subida
        logger.warning("No se pudieron generar variantes WebP para %s", jpeg_path, exc_info=True)
        return []

    return created


def delete_webp_variants(jpeg_path: Path) -> int:
    """Elimina las variantes asociadas a un JPEG. Devuelve cuántos ficheros se borraron."""
    removed = 0
    for target in variant_paths(Path(jpeg_path)).values():
        try:
            target.unlink()
            removed += 1
        except FileNotFoundError:
            continue
        except OSError:
            logger.warning("No se pudo eliminar la variante %s", target, exc_info=True)
    return removed
