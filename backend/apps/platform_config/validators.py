"""Validadores estrictos del lado del servidor para la configuración centralizada."""
from __future__ import annotations

import re
from typing import Any

from django.core.exceptions import ValidationError

HEX_COLOR_RE = re.compile(r"^#[0-9A-Fa-f]{6}$")
_CONTROL_SPACE_RE = re.compile(r"[\x00-\x20]+")
DANGEROUS_PATTERNS = (
    "<script",
    "<iframe",
    "<object",
    "<embed",
    "javascript:",
    "vbscript:",
    "data:text/html",
    "data:image/svg+xml",
    "onerror=",
    "onload=",
    "onclick=",
    "srcdoc=",
    "{{secret",
    "{{env",
    "${process",
    "__import__",
)

ALLOWED_DISPLAY_FONTS = {"Sora", "Outfit", "Manrope", "Plus Jakarta Sans"}
ALLOWED_BODY_FONTS = {"Manrope", "DM Sans", "Plus Jakarta Sans", "Inter"}
ALLOWED_MONO_FONTS = {"IBM Plex Mono", "JetBrains Mono"}
ALLOWED_RADIUS_PROFILES = {"sharp", "precision", "soft", "pill"}
ALLOWED_BUTTON_STYLES = {"solid", "outline", "pill"}
ALLOWED_BORDER_STYLES = {"subtle", "defined", "none"}
ALLOWED_SHADOW_STYLES = {"none", "soft", "deep"}
ALLOWED_CONTAINER_WIDTHS = {"compact", "standard", "wide"}
ALLOWED_THEME_MODES = {"dark", "light"}

# Dependencias funcionales: clave -> lista de módulos de los que depende
FEATURE_DEPENDENCIES: dict[str, list[str]] = {
    "advanced_search": ["catalog_public"],
    "favorites": ["catalog_public"],
    "vehicle_comparison": ["catalog_public"],
    "user_listing_publication": ["catalog_public"],
    "seller_contact": ["catalog_public"],
    "featured_vehicles": ["catalog_public"],
    "saved_search_alerts": ["catalog_public", "notifications_center"],
    "transfer_cost_calculator": ["catalog_public"],
    "financing_simulator": ["catalog_public"],
    "appointment_booking": ["catalog_public"],
    "abuse_reporting": ["catalog_public"],
}


def compute_relative_luminance(hex_color: str) -> float:
    clean = hex_color.lstrip("#")
    rgb = [int(clean[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    linear = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]


def compute_contrast_ratio(c1: str, c2: str) -> float:
    l1 = compute_relative_luminance(c1)
    l2 = compute_relative_luminance(c2)
    bright, dark = max(l1, l2), min(l1, l2)
    return (bright + 0.05) / (dark + 0.05)


def _scan_for_unsafe_strings(value: Any, path: str = "config") -> None:
    if isinstance(value, str):
        lower = value.lower()
        compact = _CONTROL_SPACE_RE.sub("", lower)
        for pat in DANGEROUS_PATTERNS:
            if pat in lower or pat in compact:
                raise ValidationError(
                    {path: f"Contenido rechazado por política de seguridad (patrón no permitido '{pat}')."}
                )
    elif isinstance(value, dict):
        for k, v in value.items():
            _scan_for_unsafe_strings(k, f"{path}.{k}")
            _scan_for_unsafe_strings(v, f"{path}.{k}")
    elif isinstance(value, list):
        for idx, item in enumerate(value):
            _scan_for_unsafe_strings(item, f"{path}[{idx}]")


def _validate_safe_href(href_val: Any, path: str) -> None:
    if href_val is None:
        return
    href = str(href_val).strip()
    if href == "":
        return
    if href.startswith("//") or href.startswith("/\\") or "\\" in href:
        raise ValidationError(
            {path: "No se permiten redirecciones abiertas relativas al protocolo ni rutas ambiguas."}
        )
    if href.startswith("/"):
        return
    lower = href.lower()
    if lower.startswith(("https://", "mailto:", "tel:")):
        return
    raise ValidationError(
        {
            path: (
                "Los enlaces de navegación deben ser rutas internas que comiencen por '/' "
                "o direcciones seguras 'https://', 'mailto:' o 'tel:'."
            )
        }
    )


def _validate_navigation_and_cta_links(config: dict[str, dict[str, Any]]) -> None:
    homepage = config.get("homepage", {})
    if isinstance(homepage, dict):
        for cta_key in ("hero_primary_cta_href", "hero_secondary_cta_href"):
            if cta_key in homepage:
                _validate_safe_href(homepage.get(cta_key), f"homepage.{cta_key}")

    content_pages = config.get("content_pages", {})
    if isinstance(content_pages, dict):
        for list_key in ("header_links", "footer_links"):
            links = content_pages.get(list_key)
            if links is None:
                continue
            if not isinstance(links, list):
                raise ValidationError({f"content_pages.{list_key}": "Formato de lista de enlaces no válido."})
            for idx, entry in enumerate(links):
                if not isinstance(entry, dict):
                    raise ValidationError({f"content_pages.{list_key}[{idx}]": "Entrada de enlace no válida."})
                _validate_safe_href(entry.get("href", ""), f"content_pages.{list_key}[{idx}].href")


def validate_full_platform_config(config: dict[str, dict[str, Any]]) -> None:
    _scan_for_unsafe_strings(config)
    _validate_navigation_and_cta_links(config)
    _validate_visual_identity(config.get("visual_identity", {}))
    _validate_modules_dependencies(config.get("modules_features", {}))
    _validate_users_permissions(config.get("users_permissions", {}))
    _validate_regional(config.get("regional", {}))
    _validate_operational(config.get("operational", {}))
    _validate_security_critical(config.get("security_critical", {}))
    _validate_seo(config.get("seo", {}))
    _validate_audit(config.get("audit", {}))
    _validate_communications(config.get("communications", {}))


def _validate_users_permissions(up: dict[str, Any]) -> None:
    threshold = int(up.get("auto_quarantine_reports_threshold", 3))
    if not (2 <= threshold <= 50):
        raise ValidationError(
            {
                "users_permissions.auto_quarantine_reports_threshold": (
                    "El umbral de cuarentena preventiva por reportes debe estar entre 2 y 50."
                )
            }
        )


def _validate_regional(reg: dict[str, Any]) -> None:
    tin = float(reg.get("reference_tin_pct", 6.45))
    if not (0.0 <= tin <= 25.0):
        raise ValidationError(
            {"regional.reference_tin_pct": "El TIN orientativo de referencia debe situarse entre 0 % y 25 %."}
        )
    fee = float(reg.get("opening_fee_pct", 1.5))
    if not (0.0 <= fee <= 5.0):
        raise ValidationError(
            {"regional.opening_fee_pct": "La comisión de apertura orientativa debe situarse entre 0 % y 5 %."}
        )
    max_months = int(reg.get("max_financing_months", 96))
    if not (12 <= max_financing_months_val(max_months) <= 120):
        raise ValidationError(
            {"regional.max_financing_months": "El plazo máximo orientativo debe situarse entre 12 y 120 meses."}
        )


def max_financing_months_val(val: int) -> int:
    return val


def _validate_visual_identity(vis: dict[str, Any]) -> None:
    color_keys = [
        "bg_primary",
        "bg_surface",
        "bg_elevated",
        "brand_forest",
        "brand_accent",
        "text_on_accent",
        "text_primary",
        "text_secondary",
        "border_subtle",
    ]
    for key in color_keys:
        val = str(vis.get(key, ""))
        if not HEX_COLOR_RE.match(val):
            raise ValidationError({f"visual_identity.{key}": f"El color '{val}' debe tener formato hexadecimal #RRGGBB."})

    # Protección obligatoria WCAG 2.2 AA (Sección 2.1.A: impedir combinaciones ilegibles)
    contrast_checks = [
        ("text_primary", "bg_primary", 4.5, "Texto principal sobre fondo base"),
        ("text_primary", "bg_elevated", 4.5, "Texto principal sobre superficie elevada"),
        ("text_secondary", "bg_primary", 4.5, "Texto secundario sobre fondo base"),
        ("text_on_accent", "brand_accent", 4.5, "Texto de botón sobre color de acento"),
    ]
    for fg_key, bg_key, min_ratio, label in contrast_checks:
        ratio = compute_contrast_ratio(vis[fg_key], vis[bg_key])
        if ratio < min_ratio:
            raise ValidationError(
                {
                    f"visual_identity.{fg_key}": (
                        f"Contraste insuficiente ({ratio:.2f}:1) en '{label}'. "
                        f"Se exige al menos {min_ratio}:1 (WCAG 2.2 AA) para evitar ilegibilidad."
                    )
                }
            )

    if vis.get("font_display") not in ALLOWED_DISPLAY_FONTS:
        raise ValidationError({"visual_identity.font_display": "Tipografía de titulares no admitida por el sistema."})
    if vis.get("font_body") not in ALLOWED_BODY_FONTS:
        raise ValidationError({"visual_identity.font_body": "Tipografía de cuerpo no admitida por el sistema."})
    if vis.get("font_mono") not in ALLOWED_MONO_FONTS:
        raise ValidationError({"visual_identity.font_mono": "Tipografía técnica no admitida por el sistema."})
    if vis.get("radius_profile") not in ALLOWED_RADIUS_PROFILES:
        raise ValidationError({"visual_identity.radius_profile": "Perfil de radios no válido."})
    if vis.get("button_style", "solid") not in ALLOWED_BUTTON_STYLES:
        raise ValidationError({"visual_identity.button_style": "Estilo de botones no válido."})
    if vis.get("border_style", "subtle") not in ALLOWED_BORDER_STYLES:
        raise ValidationError({"visual_identity.border_style": "Estilo de bordes no válido."})
    if vis.get("shadow_style", "soft") not in ALLOWED_SHADOW_STYLES:
        raise ValidationError({"visual_identity.shadow_style": "Estilo de sombras no válido."})
    if vis.get("container_width", "standard") not in ALLOWED_CONTAINER_WIDTHS:
        raise ValidationError({"visual_identity.container_width": "Anchura de contenedor no válida."})
    if vis.get("theme_mode") not in ALLOWED_THEME_MODES:
        raise ValidationError({"visual_identity.theme_mode": "Modo de tema no válido."})


def _validate_modules_dependencies(mods: dict[str, Any]) -> None:
    for mod, deps in FEATURE_DEPENDENCIES.items():
        if mods.get(mod, False):
            for dep in deps:
                if not mods.get(dep, False):
                    raise ValidationError(
                        {
                            f"modules_features.{mod}": (
                                f"No puede mantener activo '{mod}' si el módulo base '{dep}' está desactivado."
                            )
                        }
                    )


def _validate_operational(ops: dict[str, Any]) -> None:
    max_photos = int(ops.get("max_photos_per_listing", 10))
    if not (1 <= max_photos <= 20):
        raise ValidationError({"operational.max_photos_per_listing": "El límite de fotos debe estar entre 1 y 20."})

    max_mb = int(ops.get("max_upload_size_mb", 6))
    if not (1 <= max_mb <= 10):
        raise ValidationError({"operational.max_upload_size_mb": "El tamaño máximo por imagen debe estar entre 1 y 10 MB."})


def _validate_security_critical(sec: dict[str, Any]) -> None:
    if not isinstance(sec.get("require_admin_mfa", False), bool):
        raise ValidationError(
            {"security_critical.require_admin_mfa": "La exigencia de doble factor debe ser verdadero o falso."}
        )
    pw_len = int(sec.get("password_min_length", 10))
    if not (10 <= pw_len <= 64):
        raise ValidationError(
            {"security_critical.password_min_length": "La longitud mínima de contraseña no puede ser inferior a 10."}
        )
    timeout = int(sec.get("session_timeout_minutes", 480))
    if not (15 <= timeout <= 720):
        raise ValidationError(
            {"security_critical.session_timeout_minutes": "La caducidad de sesión debe situarse entre 15 y 720 minutos."}
        )
    admin_idle = int(sec.get("admin_idle_timeout_minutes", 30))
    if not (5 <= admin_idle <= 240):
        raise ValidationError(
            {
                "security_critical.admin_idle_timeout_minutes": (
                    "El bloqueo automático por inactividad administrativa debe situarse entre 5 y 240 minutos."
                )
            }
        )
    reauth = int(sec.get("reauth_window_minutes", 10))
    if not (2 <= reauth <= 15):
        raise ValidationError(
            {"security_critical.reauth_window_minutes": "La ventana de reautenticación debe estar entre 2 y 15 minutos."}
        )


def _validate_seo(seo: dict[str, Any]) -> None:
    if seo.get("disallow_private_routes_indexing") is not True:
        raise ValidationError(
            {"seo.disallow_private_routes_indexing": "La protección contra indexación de áreas privadas es obligatoria."}
        )


def _validate_audit(aud: dict[str, Any]) -> None:
    if aud.get("audit_logging_enabled") is not True:
        raise ValidationError({"audit.audit_logging_enabled": "El registro de auditoría crítica no puede desactivarse."})
    retention = int(aud.get("retention_days", 365))
    if not (90 <= retention <= 3650):
        raise ValidationError({"audit.retention_days": "La conservación de registros debe estar entre 90 y 3650 días."})


def _validate_communications(comm: dict[str, Any]) -> None:
    ALLOWED_PLACEHOLDERS = {"{{user_name}}", "{{listing_title}}", "{{platform_name}}", "{{action_url}}"}
    placeholder_re = re.compile(r"\{\{[^}]+\}\}")
    templates = comm.get("templates", {})
    if not isinstance(templates, dict):
        raise ValidationError({"communications.templates": "Formato de plantillas inválido."})
    for tpl_key, tpl in templates.items():
        for field in ("subject", "body"):
            text = str(tpl.get(field, ""))
            found = set(placeholder_re.findall(text))
            disallowed = found - ALLOWED_PLACEHOLDERS
            if disallowed:
                raise ValidationError(
                    {
                        f"communications.templates.{tpl_key}.{field}": (
                            f"Variables de plantilla no autorizadas: {', '.join(sorted(disallowed))}."
                        )
                    }
                )
