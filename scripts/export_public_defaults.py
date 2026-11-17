#!/usr/bin/env python3
"""Exporta la configuración pública por defecto al frontend.

El frontend necesita un estado inicial válido para el primer pintado. Si ese
estado inicial no coincide con lo que devuelve la API, la página se repinta al
llegar la configuración (textos, tipografías y secciones que aparecen o
desaparecen), lo que provoca parpadeo y desplazamientos de diseño.

Para que no puedan divergir, este script genera el JSON que importa
`frontend/src/context/PlatformContext.tsx` a partir de la única fuente de
verdad: `apps/platform_config/defaults.py`.

Uso:
    python scripts/export_public_defaults.py            # escribe el JSON
    python scripts/export_public_defaults.py --check     # falla si está desfasado
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_ROOT = REPO_ROOT / "backend"
TARGET = REPO_ROOT / "frontend" / "src" / "config" / "publicDefaults.json"


def build_payload() -> dict:
    sys.path.insert(0, str(BACKEND_ROOT))
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "vertice_config.settings")
    import django

    django.setup()
    from apps.platform_config.services import _assemble_public_sections
    from apps.platform_config.defaults import get_default_config_copy

    return {
        "version": 1,
        "isPreview": False,
        "sections": _assemble_public_sections(get_default_config_copy()),
    }


def render(payload: dict) -> str:
    return json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def main(argv: list[str]) -> int:
    payload = build_payload()
    rendered = render(payload)
    check_only = "--check" in argv

    if check_only:
        if not TARGET.exists():
            print(f"Falta {TARGET.relative_to(REPO_ROOT)}; ejecuta scripts/export_public_defaults.py")
            return 1
        current = TARGET.read_text(encoding="utf-8")
        if current != rendered:
            print(
                "El JSON público del frontend está desfasado respecto a "
                "apps/platform_config/defaults.py; ejecuta scripts/export_public_defaults.py"
            )
            return 1
        print("Valores públicos por defecto sincronizados.")
        return 0

    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(rendered, encoding="utf-8")
    print(f"Escrito {TARGET.relative_to(REPO_ROOT)} ({len(rendered.encode('utf-8'))} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
