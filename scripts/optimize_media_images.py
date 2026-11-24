#!/usr/bin/env python3
"""Genera variantes WebP optimizadas de las fotografías locales de portada.

Uso:
    .venv/bin/python scripts/optimize_media_images.py [--force] [--root RUTA]

Para cada `frontend/public/media/vehicles/<nombre>.jpg` crea:
    <nombre>-160.webp    (miniaturas de 76 px)
    <nombre>-560.webp    (tarjetas y galerías compactas)
    <nombre>-760.webp    (héroe en móvil de alta densidad)
    <nombre>-1100.webp   (héroe y galería en escritorio)

El script es idempotente: solo reescribe una variante cuando el original es más
reciente o cuando se pasa `--force`. No elimina nunca los originales JPEG, que siguen
sirviendo de respaldo (`<picture><img src="…jpg">`) para navegadores antiguos.
"""
from __future__ import annotations

import argparse
import pathlib
import sys

from PIL import Image

# Ancho destino -> (calidad WebP, método de compresión)
VARIANTS: dict[int, tuple[int, int]] = {
    160: (72, 6),
    560: (74, 6),
    760: (76, 6),
    1100: (78, 6),
}


def _human(num_bytes: int) -> str:
    return f"{num_bytes / 1024:.0f} kB"


def process(source: pathlib.Path, *, force: bool) -> list[tuple[str, int, int]]:
    results: list[tuple[str, int, int]] = []
    original_bytes = source.stat().st_size
    with Image.open(source) as raw:
        image = raw.convert("RGB")
        for width, (quality, method) in VARIANTS.items():
            target = source.with_name(f"{source.stem}-{width}.webp")
            if not force and target.exists() and target.stat().st_mtime >= source.stat().st_mtime:
                results.append((target.name, target.stat().st_size, original_bytes))
                continue
            height = max(1, round(image.height * (width / image.width)))
            resized = image.resize((width, height), Image.LANCZOS)
            resized.save(target, "WEBP", quality=quality, method=method)
            results.append((target.name, target.stat().st_size, original_bytes))
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Optimiza las fotografías locales de portada a WebP.")
    parser.add_argument("--force", action="store_true", help="Regenera todas las variantes aunque estén al día.")
    parser.add_argument(
        "--root",
        type=pathlib.Path,
        default=pathlib.Path(__file__).resolve().parent.parent,
        help="Raíz del repositorio (por defecto, la del propio script).",
    )
    args = parser.parse_args(argv)

    media_dir = args.root / "frontend" / "public" / "media" / "vehicles"
    if not media_dir.is_dir():
        print(f"No se encuentra el directorio de fotografías: {media_dir}", file=sys.stderr)
        return 1

    sources = sorted(p for p in media_dir.glob("*.jpg") if "-" not in p.stem.split("-")[-1])
    if not sources:
        print("No hay fotografías JPEG que optimizar.", file=sys.stderr)
        return 1

    total_original = 0
    total_generated = 0
    for source in sources:
        rows = process(source, force=args.force)
        total_original += source.stat().st_size
        print(f"\n{source.name} ({_human(source.stat().st_size)})")
        for name, size, _orig in rows:
            total_generated += size
            print(f"  {name:44s} {_human(size):>8s}  ({size / source.stat().st_size * 100:5.1f} % del original)")

    print(
        f"\nResumen: {len(sources)} originales ({_human(total_original)}) -> "
        f"{len(sources) * len(VARIANTS)} variantes WebP ({_human(total_generated)})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
