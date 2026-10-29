"""Catálogo cerrado y verificable de permisos granulares de VÉRTICE Motors."""
from __future__ import annotations

ALL_PERMISSIONS: dict[str, dict[str, str | bool]] = {
    "marketplace.favorite_listings": {
        "label": "Guardar anuncios favoritos",
        "group": "marketplace",
        "privileged": False,
    },
    "marketplace.create_listings": {
        "label": "Publicar anuncios de vehículos",
        "group": "marketplace",
        "privileged": False,
    },
    "marketplace.manage_own_listings": {
        "label": "Gestionar anuncios propios",
        "group": "marketplace",
        "privileged": False,
    },
    "moderation.review_listings": {
        "label": "Moderar anuncios y estados de revisión",
        "group": "moderation",
        "privileged": False,
    },
    "catalog.manage_schema": {
        "label": "Configurar categorías, marcas y atributos técnicos",
        "group": "catalog",
        "privileged": False,
    },
    "cms.manage_content": {
        "label": "Gestionar menús, portada, banners, FAQs y páginas públicas",
        "group": "cms",
        "privileged": False,
    },
    "config.view_admin": {
        "label": "Acceder al centro de configuración administrativa",
        "group": "config",
        "privileged": False,
    },
    "config.edit_visual": {
        "label": "Personalizar identidad visual, temas y componentes",
        "group": "config",
        "privileged": False,
    },
    "config.edit_functional": {
        "label": "Configurar módulos, feature flags y formularios",
        "group": "config",
        "privileged": False,
    },
    "config.edit_commercial": {
        "label": "Configurar reglas comerciales y límites de publicación",
        "group": "config",
        "privileged": False,
    },
    "config.edit_regional_seo": {
        "label": "Configurar preferencias regionales, idioma, moneda y SEO",
        "group": "config",
        "privileged": False,
    },
    "config.edit_communications": {
        "label": "Editar plantillas transaccionales y avisos",
        "group": "config",
        "privileged": False,
    },
    "config.edit_operational": {
        "label": "Gestionar parámetros operativos e integraciones no secretas",
        "group": "config",
        "privileged": False,
    },
    "users.view_directory": {
        "label": "Consultar directorio de cuentas y actividad básica",
        "group": "users",
        "privileged": False,
    },
    "users.manage_accounts": {
        "label": "Suspender, reactivar o gestionar cuentas ordinarias",
        "group": "users",
        "privileged": False,
    },
    "audit.view_logs": {
        "label": "Consultar registros de auditoría e historial de versiones",
        "group": "audit",
        "privileged": False,
    },
    "legal_internal.view_developer_liability_notice": {
        "label": "Consultar el aviso interno exclusivo de uso y responsabilidad",
        "group": "legal_internal",
        "privileged": True,
    },
    "legal_internal.edit_developer_liability_notice": {
        "label": "Actualizar texto del aviso interno con control de versiones",
        "group": "legal_internal",
        "privileged": True,
    },
    "users.manage_roles": {
        "label": "Definir roles y asignar privilegios administrativos",
        "group": "security",
        "privileged": True,
    },
    "security.manage_critical": {
        "label": "Modificar configuración crítica de seguridad",
        "group": "security",
        "privileged": True,
    },
}

PRIVILEGED_PERMISSIONS: frozenset[str] = frozenset(
    code for code, meta in ALL_PERMISSIONS.items() if meta["privileged"]
)

DEFAULT_ROLE_DEFINITIONS: list[dict] = [
    {
        "slug": "buyer",
        "name": "Usuario Comprador",
        "description": "Explora el catálogo, guarda favoritos, compara vehículos y contacta vendedores.",
        "hierarchy_level": 10,
        "is_system": True,
        "requires_mfa": False,
        "permissions": [
            "marketplace.favorite_listings",
        ],
    },
    {
        "slug": "seller",
        "name": "Vendedor",
        "description": "Publica y gestiona sus propios anuncios de coches y motos y atiende consultas.",
        "hierarchy_level": 20,
        "is_system": True,
        "requires_mfa": False,
        "permissions": [
            "marketplace.favorite_listings",
            "marketplace.create_listings",
            "marketplace.manage_own_listings",
        ],
    },
    {
        "slug": "moderator",
        "name": "Moderador",
        "description": "Revisa anuncios pendientes y calidad del catálogo sin acceso a configuración global ni avisos internos.",
        "hierarchy_level": 50,
        "is_system": True,
        "requires_mfa": False,
        "permissions": [
            "marketplace.favorite_listings",
            "moderation.review_listings",
            "users.view_directory",
        ],
    },
    {
        "slug": "admin",
        "name": "Administrador",
        "description": "Gestiona catálogo, contenidos, usuarios ordinarios y configuración de negocio; autorizado para ver el aviso interno.",
        "hierarchy_level": 80,
        "is_system": True,
        "requires_mfa": True,
        "permissions": [
            "marketplace.favorite_listings",
            "marketplace.create_listings",
            "marketplace.manage_own_listings",
            "moderation.review_listings",
            "catalog.manage_schema",
            "cms.manage_content",
            "config.view_admin",
            "config.edit_visual",
            "config.edit_functional",
            "config.edit_commercial",
            "config.edit_regional_seo",
            "config.edit_communications",
            "config.edit_operational",
            "users.view_directory",
            "users.manage_accounts",
            "audit.view_logs",
            "legal_internal.view_developer_liability_notice",
        ],
    },
    {
        "slug": "superadmin",
        "name": "Superadministrador",
        "description": "Control integral del cliente empresarial, incluyendo seguridad crítica, matriz de roles y edición versionada del aviso interno.",
        "hierarchy_level": 100,
        "is_system": True,
        "requires_mfa": True,
        "permissions": list(ALL_PERMISSIONS.keys()),
    },
]
