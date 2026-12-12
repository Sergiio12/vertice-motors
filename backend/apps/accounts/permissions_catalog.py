"""Catálogo cerrado y verificable de permisos de VÉRTICE Motors (modelo estricto de dos roles: admin y user)."""
from __future__ import annotations

ALL_PERMISSIONS: dict[str, dict[str, str | bool]] = {
    "marketplace.favorite_listings": {
        "label": "Guardar anuncios favoritos",
        "group": "marketplace",
        "privileged": False,
    },
    "marketplace.create_listings": {
        "label": "Enviar solicitudes de publicación de vehículos",
        "group": "marketplace",
        "privileged": False,
    },
    "marketplace.manage_own_listings": {
        "label": "Gestionar solicitudes y anuncios propios",
        "group": "marketplace",
        "privileged": False,
    },
    "moderation.review_listings": {
        "label": "Revisar, aprobar o rechazar solicitudes de publicación",
        "group": "moderation",
        "privileged": True,
    },
    "catalog.manage_schema": {
        "label": "Configurar inventario, categorías, marcas y atributos técnicos",
        "group": "catalog",
        "privileged": True,
    },
    "cms.manage_content": {
        "label": "Gestionar menús, portada, textos, FAQs y páginas públicas",
        "group": "cms",
        "privileged": True,
    },
    "config.view_admin": {
        "label": "Acceder al centro integral de configuración administrativa",
        "group": "config",
        "privileged": True,
    },
    "config.edit_visual": {
        "label": "Personalizar identidad visual, colores, formas y estilos",
        "group": "config",
        "privileged": True,
    },
    "config.edit_functional": {
        "label": "Configurar módulos, funciones y formularios",
        "group": "config",
        "privileged": True,
    },
    "config.edit_commercial": {
        "label": "Configurar reglas comerciales y límites de publicación",
        "group": "config",
        "privileged": True,
    },
    "config.edit_regional_seo": {
        "label": "Configurar preferencias regionales, impuestos y SEO",
        "group": "config",
        "privileged": True,
    },
    "config.edit_communications": {
        "label": "Editar plantillas transaccionales y avisos",
        "group": "config",
        "privileged": True,
    },
    "config.edit_operational": {
        "label": "Gestionar parámetros operativos y privacidad",
        "group": "config",
        "privileged": True,
    },
    "users.view_directory": {
        "label": "Consultar directorio de cuentas y actividad",
        "group": "users",
        "privileged": True,
    },
    "users.manage_accounts": {
        "label": "Sancionar, suspender, reactivar, editar o eliminar cuentas de usuario",
        "group": "users",
        "privileged": True,
    },
    "audit.view_logs": {
        "label": "Consultar registros de auditoría e historial de versiones",
        "group": "audit",
        "privileged": True,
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
        "label": "Gestionar asignación de roles del sistema",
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

ALLOWED_ROLE_SLUGS: frozenset[str] = frozenset({"admin", "user"})


def normalize_role_slug(role_slug: str | None) -> str:
    """Garantiza el modelo estricto de dos únicos roles: 'admin' y 'user'."""
    raw = str(role_slug or "").strip().lower()
    if raw in ("admin", "superadmin"):
        return "admin"
    return "user"


DEFAULT_ROLE_DEFINITIONS: list[dict] = [
    {
        "slug": "user",
        "name": "Usuario",
        "description": (
            "Consulta vehículos publicados y visibles, guarda favoritos, utiliza el comparador "
            "y envía solicitudes de publicación de coches o motocicletas para revisión administrativa."
        ),
        "hierarchy_level": 10,
        "is_system": True,
        "requires_mfa": False,
        "permissions": [
            "marketplace.favorite_listings",
            "marketplace.create_listings",
            "marketplace.manage_own_listings",
        ],
    },
    {
        "slug": "admin",
        "name": "Administrador",
        "description": (
            "Acceso total a la plataforma: edición y eliminación de cualquier elemento, gestión y sanción "
            "de usuarios, aprobación de solicitudes y personalización íntegra de estilos, textos e inventario."
        ),
        "hierarchy_level": 100,
        "is_system": True,
        "requires_mfa": False,
        "permissions": list(ALL_PERMISSIONS.keys()),
    },
]
