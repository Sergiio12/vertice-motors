"""Servicios de lectura en caché, actualización por secciones, publicación y reversión."""
from __future__ import annotations

import copy
from typing import Any

from django.core.cache import cache
from django.db import OperationalError, ProgrammingError, transaction
from django.db.models import Count

from apps.platform_config.defaults import SECTION_METADATA, get_default_config_copy
from apps.platform_config.models import PlatformConfigState, PlatformConfigVersion
from apps.platform_config.validators import validate_full_platform_config

CACHE_KEY_PUBLISHED_CONFIG = "vertice:published_platform_config:v1"
CACHE_KEY_PUBLISHED_BUNDLE = "vertice:published_bundle:v2"


def deep_merge_with_defaults(stored: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    merged = get_default_config_copy()
    if not isinstance(stored, dict):
        return merged
    for section_key, default_section in merged.items():
        incoming_sec = stored.get(section_key)
        if isinstance(incoming_sec, dict):
            for k, v in incoming_sec.items():
                if isinstance(v, dict) and isinstance(default_section.get(k), dict):
                    default_section[k] = {**default_section[k], **v}
                else:
                    default_section[k] = copy.deepcopy(v)
    return merged


def _bootstrap_defaults() -> dict[str, Any]:
    defaults = get_default_config_copy()
    return {
        "published_config": defaults,
        "draft_config": copy.deepcopy(defaults),
        "published_version": 1,
        "has_unpublished_changes": False,
    }


def _has_history(state: PlatformConfigState) -> bool:
    """Historial de versiones sin consulta extra cuando ya viene anotado en la fila."""
    annotated = getattr(state, "_vertice_versions_count", None)
    if annotated is None:
        return state.versions.exists()
    return bool(annotated)


def _ensure_base_version(state: PlatformConfigState) -> None:
    PlatformConfigVersion.objects.get_or_create(
        state=state,
        version_number=state.published_version,
        defaults={
            "snapshot": state.published_config,
            "change_summary": "Configuración base inicial de VÉRTICE Motors.",
            "published_by_identifier": "sistema",
        },
    )
    state._vertice_versions_count = max(1, getattr(state, "_vertice_versions_count", 0))


def _state_with_version_count() -> PlatformConfigState | None:
    return (
        PlatformConfigState.objects.filter(singleton_key="primary")
        .annotate(_vertice_versions_count=Count("versions"))
        .first()
    )


def get_or_bootstrap_state() -> PlatformConfigState:
    """Devuelve el estado único de configuración, creándolo si la instalación es nueva.

    En el camino normal (estado ya creado) se resuelve con **una sola consulta**: la existencia
    del historial de versiones viaja anotada en la misma fila. Antes se pagaban dos consultas
    por cada lectura en frío (estado + `versions.exists()`), y esa lectura en frío ocurre en
    todas las rutas públicas después de cada invalidación de caché. La instalación nueva
    conserva el mínimo de antes (crear estado, comprobar y crear la versión base) sin añadir
    una comprobación redundante.
    """
    state = _state_with_version_count()
    if state is not None and _has_history(state):
        return state

    if state is None:
        state, created = PlatformConfigState.objects.get_or_create(
            singleton_key="primary",
            defaults=_bootstrap_defaults(),
        )
        if created:
            _ensure_base_version(state)
            return state
        # Otra transacción lo creó entre la lectura y la escritura: revalidar con una lectura.
        state = _state_with_version_count() or state
        if _has_history(state):
            return state

    _ensure_base_version(state)
    return state


def invalidate_config_cache() -> None:
    cache.delete(CACHE_KEY_PUBLISHED_CONFIG)
    cache.delete(CACHE_KEY_PUBLISHED_BUNDLE)


def _assemble_public_sections(source: dict[str, dict[str, Any]]) -> dict[str, Any]:
    public_sections: dict[str, Any] = {}
    for sec_key, meta in SECTION_METADATA.items():
        if meta["public"]:
            public_sections[sec_key] = source.get(sec_key, {})

    ops = source.get("operational", {})
    public_sections["operational_public"] = {
        "maintenance_banner_active": bool(ops.get("maintenance_banner_active", False)),
        "maintenance_message": str(ops.get("maintenance_message", "")),
        "read_only_marketplace": bool(ops.get("read_only_marketplace", False)),
        "max_photos_per_listing": int(ops.get("max_photos_per_listing", 10)),
        "max_upload_size_mb": int(ops.get("max_upload_size_mb", 6)),
    }
    return public_sections


def get_published_bundle() -> dict[str, Any]:
    cached = cache.get(CACHE_KEY_PUBLISHED_BUNDLE)
    if isinstance(cached, dict) and "config" in cached and "public_payload" in cached:
        return cached
    try:
        state = get_or_bootstrap_state()
        merged = deep_merge_with_defaults(state.published_config)
        version = state.published_version
        ttl = int(merged.get("operational", {}).get("cache_ttl_seconds", 120))
        public_payload = {
            "version": version,
            "isPreview": False,
            "sections": _assemble_public_sections(merged),
        }
        bundle = {
            "version": version,
            "config": merged,
            "public_payload": public_payload,
        }
        cache_ttl = max(10, min(600, ttl))
        cache.set(CACHE_KEY_PUBLISHED_CONFIG, merged, timeout=cache_ttl)
        cache.set(CACHE_KEY_PUBLISHED_BUNDLE, bundle, timeout=cache_ttl)
        return bundle
    except (OperationalError, ProgrammingError):
        fallback = get_default_config_copy()
        return {
            "version": 1,
            "config": fallback,
            "public_payload": {
                "version": 1,
                "isPreview": False,
                "sections": _assemble_public_sections(fallback),
            },
        }


def get_published_config() -> dict[str, dict[str, Any]]:
    return get_published_bundle()["config"]


def get_published_section(section_key: str) -> dict[str, Any]:
    return get_published_config().get(section_key, get_default_config_copy().get(section_key, {}))


def build_public_payload(*, use_draft: bool = False) -> dict[str, Any]:
    if use_draft:
        state = get_or_bootstrap_state()
        source = deep_merge_with_defaults(state.draft_config)
        return {
            "version": state.published_version,
            "isPreview": True,
            "sections": _assemble_public_sections(source),
        }
    return get_published_bundle()["public_payload"]


def save_draft_section(*, actor, section_key: str, updates: dict[str, Any]) -> PlatformConfigState:
    if section_key not in SECTION_METADATA:
        raise ValueError(f"Sección de configuración desconocida: {section_key}")

    with transaction.atomic():
        state = get_or_bootstrap_state()
        draft = deep_merge_with_defaults(state.draft_config)
        current_sec = draft[section_key]
        for k, v in updates.items():
            if k not in current_sec:
                continue
            if isinstance(v, dict) and isinstance(current_sec.get(k), dict):
                current_sec[k] = {**current_sec[k], **v}
            else:
                current_sec[k] = v

        validate_full_platform_config(draft)
        state.draft_config = draft
        state.has_unpublished_changes = draft != deep_merge_with_defaults(state.published_config)
        state.updated_by = actor
        state.save()
        return state


def publish_current_draft(*, actor, change_summary: str) -> PlatformConfigState:
    with transaction.atomic():
        state = get_or_bootstrap_state()
        draft = deep_merge_with_defaults(state.draft_config)
        validate_full_platform_config(draft)

        next_version = state.published_version + 1
        state.published_config = copy.deepcopy(draft)
        state.draft_config = copy.deepcopy(draft)
        state.published_version = next_version
        state.has_unpublished_changes = False
        state.updated_by = actor
        state.save()

        PlatformConfigVersion.objects.create(
            state=state,
            version_number=next_version,
            snapshot=copy.deepcopy(draft),
            change_summary=change_summary[:280],
            published_by=actor,
            published_by_identifier=getattr(actor, "email", "admin"),
        )
        invalidate_config_cache()
        return state


def discard_draft(*, actor) -> PlatformConfigState:
    with transaction.atomic():
        state = get_or_bootstrap_state()
        state.draft_config = copy.deepcopy(deep_merge_with_defaults(state.published_config))
        state.has_unpublished_changes = False
        state.updated_by = actor
        state.save()
        return state


def rollback_published_version(*, actor, target_version_number: int) -> PlatformConfigState:
    with transaction.atomic():
        state = get_or_bootstrap_state()
        version_obj = state.versions.filter(version_number=target_version_number).first()
        if version_obj is None:
            raise ValueError("La versión solicitada no existe.")

        restored = deep_merge_with_defaults(version_obj.snapshot)
        validate_full_platform_config(restored)

        next_version = state.published_version + 1
        state.published_config = copy.deepcopy(restored)
        state.draft_config = copy.deepcopy(restored)
        state.published_version = next_version
        state.has_unpublished_changes = False
        state.updated_by = actor
        state.save()

        PlatformConfigVersion.objects.create(
            state=state,
            version_number=next_version,
            snapshot=copy.deepcopy(restored),
            change_summary=f"Reversión controlada a la versión v{target_version_number}.",
            published_by=actor,
            published_by_identifier=getattr(actor, "email", "admin"),
        )
        invalidate_config_cache()
        return state


def toggle_emergency_read_only_shield(*, actor, enabled: bool) -> PlatformConfigState:
    """
    Activa o desactiva de inmediato el modo solo lectura de la tienda en la configuración publicada
    y en el borrador operativo, preservando cualquier otro cambio pendiente en secciones ajenas.
    """
    with transaction.atomic():
        state = get_or_bootstrap_state()
        published = deep_merge_with_defaults(state.published_config)
        draft = deep_merge_with_defaults(state.draft_config)

        published.setdefault("operational", {})["read_only_marketplace"] = bool(enabled)
        draft.setdefault("operational", {})["read_only_marketplace"] = bool(enabled)
        validate_full_platform_config(published)
        validate_full_platform_config(draft)

        next_version = state.published_version + 1
        state.published_config = copy.deepcopy(published)
        state.draft_config = copy.deepcopy(draft)
        state.published_version = next_version
        state.has_unpublished_changes = draft != published
        state.updated_by = actor
        state.save()

        action_label = "Activación" if enabled else "Desactivación"
        PlatformConfigVersion.objects.create(
            state=state,
            version_number=next_version,
            snapshot=copy.deepcopy(published),
            change_summary=f"{action_label} inmediata del escudo de modo solo lectura.",
            published_by=actor,
            published_by_identifier=getattr(actor, "email", "admin"),
        )
        invalidate_config_cache()
        return state


def resolve_config_target(state: PlatformConfigState, spec: str) -> dict[str, dict[str, Any]]:
    normalized = str(spec or "published").strip().lower()
    if normalized == "published":
        return deep_merge_with_defaults(state.published_config)
    if normalized == "draft":
        return deep_merge_with_defaults(state.draft_config)
    if normalized.startswith("v"):
        normalized = normalized[1:]
    try:
        ver_num = int(normalized)
    except ValueError as exc:
        raise ValueError("Especificador de versión inválido (use 'published', 'draft' o un número de versión).") from exc

    ver_obj = state.versions.filter(version_number=ver_num).first()
    if ver_obj is None:
        raise ValueError(f"La versión v{ver_num} no existe.")
    return deep_merge_with_defaults(ver_obj.snapshot)


def compute_config_diff(
    source_a: dict[str, dict[str, Any]],
    source_b: dict[str, dict[str, Any]],
    *,
    allowed_sections: set[str] | None = None,
) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    for sec_key, meta in sorted(SECTION_METADATA.items(), key=lambda x: x[1]["order"]):
        if allowed_sections is not None and sec_key not in allowed_sections:
            continue
        sec_a = source_a.get(sec_key, {})
        sec_b = source_b.get(sec_key, {})
        all_keys = sorted(set(sec_a.keys()) | set(sec_b.keys()))
        for field in all_keys:
            val_a = sec_a.get(field)
            val_b = sec_b.get(field)
            if val_a != val_b:
                changes.append(
                    {
                        "section": sec_key,
                        "sectionTitle": meta["title"],
                        "field": field,
                        "before": val_a,
                        "after": val_b,
                    }
                )
    return changes
