"""Tier 77 — El estado inicial del frontend y la API pública comparten una sola fuente.

El primer pintado del frontend usa `frontend/src/config/publicDefaults.json`, generado
desde `apps/platform_config/defaults.py`. Si ambos se separan, la portada se repinta al
llegar la configuración (titular, tipografías y secciones visibles), lo que produce
parpadeo y desplazamientos de diseño. Estas pruebas fijan la paridad.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

import pytest

from apps.platform_config.defaults import SECTION_METADATA, get_default_config_copy
from apps.platform_config.services import _assemble_public_sections

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_DEFAULTS_PATH = REPO_ROOT / "frontend" / "src" / "config" / "publicDefaults.json"
EXPORT_SCRIPT = REPO_ROOT / "scripts" / "export_public_defaults.py"

SENSITIVE_TOKENS = (
    "secret",
    "password",
    "token",
    "private_key",
    "api_key",
    "credential",
)


def _expected_payload() -> dict:
    return {
        "version": 1,
        "isPreview": False,
        "sections": _assemble_public_sections(get_default_config_copy()),
    }


def _committed_payload() -> dict:
    return json.loads(PUBLIC_DEFAULTS_PATH.read_text(encoding="utf-8"))


def test_tier77_public_defaults_file_matches_backend_defaults():
    assert PUBLIC_DEFAULTS_PATH.exists(), "Falta el JSON público generado para el frontend"
    assert _committed_payload() == _expected_payload()


def test_tier77_public_defaults_exclude_private_sections_and_secrets():
    sections = _committed_payload()["sections"]
    public_keys = {key for key, meta in SECTION_METADATA.items() if meta["public"]}
    assert set(sections) == public_keys | {"operational_public"}
    for private_key in ("security_critical", "audit", "integrations", "users_permissions", "communications", "operational"):
        assert private_key not in sections

    serialized = json.dumps(sections).lower()
    for token in SENSITIVE_TOKENS:
        assert token not in serialized, f"El JSON público no debe contener «{token}»"


def test_tier77_first_paint_copy_matches_the_api_payload():
    """Los textos y la visibilidad que se pintan antes de la API coinciden con la API."""
    sections = _committed_payload()["sections"]
    homepage = sections["homepage"]
    assert homepage["hero_title"] == "Coches y motocicletas seleccionados con historial transparente"
    assert homepage["sections_visibility"]["faq_section"] is False
    assert homepage["sections_visibility"]["hero"] is True

    visual = sections["visual_identity"]
    # Las tres familias del tema son las del CSS crítico: ninguna se descarga bajo demanda.
    assert (visual["font_display"], visual["font_body"], visual["font_mono"]) == (
        "Sora",
        "Manrope",
        "IBM Plex Mono",
    )
    assert sections["operational_public"] == {
        "maintenance_banner_active": False,
        "maintenance_message": "",
        "read_only_marketplace": False,
        "max_photos_per_listing": 10,
        "max_upload_size_mb": 6,
    }


def test_tier77_export_script_reports_the_file_as_synchronized():
    result = subprocess.run(
        [sys.executable, str(EXPORT_SCRIPT), "--check"],
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "sincronizados" in result.stdout


def test_tier77_frontend_no_longer_keeps_its_own_divergent_fallback():
    source = (REPO_ROOT / "frontend" / "src" / "context" / "PlatformContext.tsx").read_text(
        encoding="utf-8"
    )
    assert "PUBLIC_CONFIG_DEFAULTS" in source
    assert "FALLBACK_PUBLIC_CONFIG" not in source
    # El literal escrito a mano desaparece: ya no hay dos listas de textos que mantener.
    assert not re.search(r"hero_title:\s*\"", source)


def test_tier77_public_defaults_stay_small_enough_for_the_critical_bundle():
    raw = PUBLIC_DEFAULTS_PATH.read_bytes()
    # El JSON sustituye al literal anterior (~7 kB); se mantiene en el mismo orden de magnitud.
    assert len(raw) < 14000, f"El JSON público creció a {len(raw)} bytes"
