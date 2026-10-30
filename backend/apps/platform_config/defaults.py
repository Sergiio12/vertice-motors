"""Valores predeterminados seguros para las 14 áreas configurables de VÉRTICE Motors."""
from __future__ import annotations

import copy
from typing import Any

SECTION_METADATA: dict[str, dict[str, Any]] = {
    "visual_identity": {
        "order": 1,
        "title": "Identidad visual",
        "permission": "config.edit_visual",
        "public": True,
        "requires_reauth": False,
    },
    "homepage": {
        "order": 2,
        "title": "Página de inicio",
        "permission": "cms.manage_content",
        "public": True,
        "requires_reauth": False,
    },
    "content_pages": {
        "order": 3,
        "title": "Textos y navegación",
        "permission": "cms.manage_content",
        "public": True,
        "requires_reauth": False,
    },
    "catalog_schema": {
        "order": 4,
        "title": "Reglas del catálogo",
        "permission": "catalog.manage_schema",
        "public": True,
        "requires_reauth": False,
    },
    "forms_workflows": {
        "order": 5,
        "title": "Formularios de atención",
        "permission": "config.edit_functional",
        "public": True,
        "requires_reauth": False,
    },
    "users_permissions": {
        "order": 6,
        "title": "Registro y convivencia",
        "permission": "config.edit_commercial",
        "public": False,
        "requires_reauth": False,
    },
    "modules_features": {
        "order": 7,
        "title": "Funciones de la tienda",
        "permission": "config.edit_functional",
        "public": True,
        "requires_reauth": False,
    },
    "communications": {
        "order": 8,
        "title": "Mensajes automáticos",
        "permission": "config.edit_communications",
        "public": False,
        "requires_reauth": False,
    },
    "seo": {
        "order": 9,
        "title": "Aparición en buscadores",
        "permission": "config.edit_regional_seo",
        "public": True,
        "requires_reauth": False,
    },
    "regional": {
        "order": 10,
        "title": "Impuestos y financiación",
        "permission": "config.edit_regional_seo",
        "public": True,
        "requires_reauth": False,
    },
    "operational": {
        "order": 11,
        "title": "Avisos globales y fotos",
        "permission": "config.edit_operational",
        "public": False,
        "requires_reauth": False,
    },
    "security_critical": {
        "order": 12,
        "title": "Políticas internas de seguridad",
        "permission": "security.manage_critical",
        "public": False,
        "requires_reauth": True,
    },
    "audit": {
        "order": 13,
        "title": "Motor interno de auditoría",
        "permission": "audit.view_logs",
        "public": False,
        "requires_reauth": False,
    },
    "integrations": {
        "order": 14,
        "title": "Privacidad de visitas",
        "permission": "config.edit_operational",
        "public": False,
        "requires_reauth": False,
    },
}

# Secciones y claves estrictamente técnicas gobernadas internamente por el servidor (inaccesibles para administración funcional)
TECHNICAL_ONLY_SECTIONS: frozenset[str] = frozenset({"security_critical", "audit"})

TECHNICAL_INTERNAL_CONFIG_KEYS: dict[str, frozenset[str]] = {
    "visual_identity": frozenset({"favicon_url", "font_mono"}),
    "homepage": frozenset({"sections_order"}),
    "seo": frozenset({"enable_vehicle_jsonld", "disallow_private_routes_indexing"}),
    "regional": frozenset(
        {
            "default_locale",
            "supported_locales",
            "currency_code",
            "supported_currencies",
            "timezone",
            "timezone_display",
            "market_country",
        }
    ),
    "operational": frozenset({"cache_ttl_seconds"}),
    "integrations": frozenset(
        {"media_storage_mode", "external_cdn_domain"}
    ),
}


def strip_technical_config_for_admin(section_key: str, values: dict[str, Any]) -> dict[str, Any]:
    """Filtra claves técnicas internas para exponer únicamente parámetros funcionales al área de administración."""
    hidden = TECHNICAL_INTERNAL_CONFIG_KEYS.get(section_key, frozenset())
    return {k: copy.deepcopy(v) for k, v in values.items() if k not in hidden}

DEFAULT_PLATFORM_CONFIG: dict[str, dict[str, Any]] = {
    "visual_identity": {
        "brand_name": "VÉRTICE Motors",
        "brand_monogram": "VM",
        "brand_tagline": "Ingeniería automovilística de alta gama con trazabilidad íntegra",
        "logo_primary_url": "",
        "logo_alt_url": "",
        "favicon_url": "/favicon.svg",
        "theme_mode": "dark",
        "allow_user_theme_toggle": False,
        "bg_primary": "#050706",
        "bg_surface": "#090D0A",
        "bg_elevated": "#19231D",
        "brand_forest": "#103D2B",
        "brand_accent": "#35C879",
        "text_on_accent": "#050706",
        "text_primary": "#EDF3EF",
        "text_secondary": "#A3ADA6",
        "border_subtle": "#19231D",
        "status_success": "#35C879",
        "status_warning": "#F5B942",
        "status_danger": "#F26464",
        "font_display": "Sora",
        "font_body": "Manrope",
        "font_mono": "IBM Plex Mono",
        "radius_profile": "precision",
        "card_density": "balanced",
        "ui_labels": {
            "cta_explore": "Explorar catálogo",
            "cta_sell": "Vender vehículo",
            "cta_contact_seller": "Solicitar información al vendedor",
            "search_placeholder": "Ej. 911, Taycan, Madrid",
            "empty_catalog_title": "No hay vehículos que coincidan con estos criterios",
            "empty_catalog_action": "Restablecer filtros",
        },
    },
    "homepage": {
        "hero_title": "Coches de altas prestaciones y motocicletas con historial transparente",
        "hero_subtitle": "Especificaciones contrastadas, precios llave en mano y contacto directo con propietarios y especialistas seleccionados en toda España.",
        "hero_image_url": "/media/vehicles/porsche-911-gt.jpg",
        "hero_primary_cta_label": "Ver inventario disponible",
        "hero_primary_cta_href": "/catalogo",
        "hero_secondary_cta_label": "Publicar mi vehículo",
        "hero_secondary_cta_href": "/mi-cuenta",
        "show_quick_search": True,
        "promo_banner_enabled": True,
        "promo_banner_title": "Programa Selección VÉRTICE",
        "promo_banner_body": "Publicación guiada con revisión fotográfica y comparador llave en mano integrado para compradores exigentes.",
        "promo_banner_cta_label": "Explorar catálogo completo",
        "promo_banner_cta_href": "/catalogo",
        "sections_order": [
            "hero",
            "featured_vehicles",
            "categories_showcase",
            "value_pillars",
            "promo_banner",
            "faq_section",
        ],
        "sections_visibility": {
            "hero": True,
            "featured_vehicles": True,
            "categories_showcase": True,
            "value_pillars": True,
            "promo_banner": True,
            "faq_section": True,
        },
    },
    "content_pages": {
        "announcement_enabled": True,
        "announcement_text": "Showroom digital en España · Atención especializada de lunes a sábado de 09:30 a 20:00",
        "header_links": [
            {"label": "Catálogo", "href": "/catalogo", "external": False},
            {"label": "Coches", "href": "/catalogo?category=coches", "external": False},
            {"label": "Motos", "href": "/catalogo?category=motos", "external": False},
            {"label": "Sobre VÉRTICE", "href": "/p/sobre-nosotros", "external": False},
        ],
        "footer_links": [
            {"label": "Sobre VÉRTICE Motors", "href": "/p/sobre-nosotros"},
            {"label": "Aviso Legal del Operador", "href": "/p/aviso-legal-operador"},
            {"label": "Política de Privacidad", "href": "/p/privacidad"},
        ],
        "corporate_info": {
            "legal_entity_placeholder": "Operador Comercial VÉRTICE Motors (pendiente de razón social definitiva del cliente)",
            "contact_email": "clientes@verticemotors.es",
            "contact_phone": "+34 910 608 420",
            "headquarters_address": "Paseo de la Castellana 164, 28046 Madrid · Delegación Extremadura (Cáceres)",
            "business_hours": "Lunes a Viernes 09:30–20:00 · Sábados 10:00–14:00",
        },
    },
    "catalog_schema": {
        "allowed_fuel_types": [
            {"value": "gasolina", "label": "Gasolina"},
            {"value": "diesel", "label": "Diésel"},
            {"value": "hibrido", "label": "Híbrido (HEV/PHEV)"},
            {"value": "electrico", "label": "100% Eléctrico"},
        ],
        "allowed_transmissions": [
            {"value": "automatico", "label": "Automático / Secuencial"},
            {"value": "manual", "label": "Manual"},
        ],
        "commercial_tags": [
            "Único propietario",
            "IVA deducible",
            "Historial verificado",
            "Entrega inmediata",
            "Libro mantenimiento oficial",
        ],
        "sort_options": [
            {"value": "-published_at", "label": "Más recientes"},
            {"value": "price_asc", "label": "Precio: menor a mayor"},
            {"value": "price_desc", "label": "Precio: mayor a menor"},
            {"value": "mileage_asc", "label": "Menor kilometraje"},
            {"value": "year_desc", "label": "Año más reciente"},
            {"value": "power_desc", "label": "Mayor potencia (CV)"},
        ],
        "default_sort": "-published_at",
        "default_page_size": 12,
        "show_sold_in_catalog": True,
    },
    "forms_workflows": {
        "registration_require_phone": False,
        "allow_seller_self_registration": True,
        "listing_min_description_chars": 40,
        "listing_require_city": True,
        "listing_require_year": True,
        "contact_require_phone": False,
        "contact_max_message_chars": 1200,
        "contact_topics": [
            "Solicitud de información general",
            "Concertar visita o prueba",
            "Consulta sobre estado mecánico / historial",
            "Propuesta de compra o entrega a cuenta",
        ],
    },
    "users_permissions": {
        "max_active_listings_seller": 12,
        "max_active_listings_professional": 80,
        "default_new_user_role": "buyer",
        "auto_suspend_after_rejected_count": 5,
        "auto_quarantine_reports_threshold": 3,
    },
    "modules_features": {
        "catalog_public": True,
        "advanced_search": True,
        "favorites": True,
        "vehicle_comparison": True,
        "user_registration": True,
        "user_listing_publication": True,
        "prior_moderation": True,
        "seller_contact": True,
        "featured_vehicles": True,
        "notifications_center": True,
        "saved_search_alerts": True,
        "transfer_cost_calculator": True,
        "financing_simulator": True,
        "appointment_booking": True,
        "abuse_reporting": True,
        "promotional_banners": True,
    },
    "communications": {
        "sender_display_name": "VÉRTICE Motors Atención al Cliente",
        "admin_alert_recipient": "operaciones@verticemotors.es",
        "templates": {
            "welcome_registration": {
                "subject": "Bienvenido a {{platform_name}}",
                "body": "Hola {{user_name}}, tu cuenta en {{platform_name}} ya está activa.",
            },
            "listing_approved": {
                "subject": "Tu anuncio '{{listing_title}}' ha sido publicado",
                "body": "Hola {{user_name}}, el equipo de moderación ha verificado y publicado '{{listing_title}}'.",
            },
            "listing_rejected": {
                "subject": "Revisión requerida en tu anuncio '{{listing_title}}'",
                "body": "Hola {{user_name}}, revisa las observaciones de moderación para publicar '{{listing_title}}'.",
            },
            "seller_inquiry": {
                "subject": "Nueva consulta interesada en '{{listing_title}}'",
                "body": "Hola {{user_name}}, has recibido una solicitud de contacto sobre '{{listing_title}}'.",
            },
        },
    },
    "seo": {
        "site_title_template": "{page} | VÉRTICE Motors — Coches y Motos en España",
        "default_meta_description": "Compra y venta profesional de coches y motos en España. Fichas técnicas verificadas, comparador y trato transparente.",
        "og_image_url": "/media/vehicles/porsche-911-gt.jpg",
        "allow_public_indexing": True,
        "enable_vehicle_jsonld": True,
        "disallow_private_routes_indexing": True,
    },
    "regional": {
        "default_locale": "es-ES",
        "supported_locales": ["es-ES", "en-GB", "pt-PT"],
        "currency_code": "EUR",
        "currency_symbol": "€",
        "supported_currencies": ["EUR", "GBP", "USD"],
        "distance_unit": "km",
        "power_unit": "CV",
        "date_format": "DD/MM/YYYY",
        "timezone_display": "Europe/Madrid",
        "default_phone_prefix": "+34",
        "market_country": "ES",
        "dgt_transfer_fee_eur": 55,
        "reference_tin_pct": 6.45,
        "opening_fee_pct": 1.5,
        "max_financing_months": 96,
        "transfer_tax_rates_by_region": {
            "Madrid": 4.0,
            "Andalucía": 4.0,
            "Cataluña": 5.0,
            "Comunidad Valenciana": 6.0,
            "Extremadura": 6.0,
            "Galicia": 8.0,
            "País Vasco": 4.0,
            "Castilla y León": 5.0,
            "Canarias": 5.5,
            "Otras comunidades": 5.0,
        },
    },
    "operational": {
        "maintenance_banner_active": False,
        "maintenance_message": "",
        "read_only_marketplace": False,
        "max_photos_per_listing": 10,
        "max_upload_size_mb": 6,
        "cache_ttl_seconds": 120,
    },
    "security_critical": {
        "require_admin_mfa": True,
        "session_timeout_minutes": 480,
        "reauth_window_minutes": 10,
        "password_min_length": 10,
        "login_rate_limit_per_minute": 12,
        "contact_rate_limit_per_minute": 10,
    },
    "audit": {
        "audit_logging_enabled": True,
        "retention_days": 365,
        "log_admin_reads_on_sensitive_notices": True,
    },
    "integrations": {
        "media_storage_mode": "local_filesystem",
        "external_cdn_domain": "",
        "analytics_consent_required": True,
        "analytics_enabled": False,
    },
}


def get_default_config_copy() -> dict[str, dict[str, Any]]:
    return copy.deepcopy(DEFAULT_PLATFORM_CONFIG)
