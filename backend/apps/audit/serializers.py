"""Serializadores funcionales del historial administrativo (sin exposición técnica al administrador)."""
from __future__ import annotations

from rest_framework import serializers

from apps.audit.models import AuditLog

DOMAIN_LABELS_ES: dict[str, str] = {
    "auth": "Acceso y sesiones",
    "accounts": "Cuentas de usuarios",
    "catalog": "Catálogo de vehículos",
    "moderation": "Revisión de anuncios",
    "cms": "Páginas informativas y ayuda",
    "config": "Personalización de la tienda",
    "platform_config": "Personalización de la tienda",
    "legal_internal": "Aviso interno exclusivo",
    "reports": "Avisos de la comunidad",
    "appointments": "Visitas y citas concertadas",
    "notifications": "Comunicaciones a clientes",
    "security": "Protección y sesiones",
    "audit": "Registro de actividad",
    "crypto": "Protección interna",
}

ACTION_LABELS_ES: dict[str, str] = {
    "user_registered": "Alta de nueva cuenta",
    "login_failed": "Intento de acceso fallido",
    "login_blocked_status": "Acceso denegado por cuenta suspendida",
    "login_success": "Inicio de sesión",
    "mfa_failed": "Código de verificación incorrecto",
    "mfa_verified": "Doble verificación completada",
    "mfa_backup_code_consumed": "Acceso con código de respaldo",
    "mfa_backup_codes_regenerated": "Renovación de códigos de respaldo",
    "reauth_failed": "Confirmación de contraseña fallida",
    "reauth_mfa_failed": "Confirmación de doble verificación fallida",
    "reauth_verified": "Confirmación de identidad completada",
    "logout": "Cierre de sesión",
    "profile_updated": "Actualización de datos personales",
    "session_revoked": "Cierre de sesión en dispositivo",
    "other_sessions_revoked": "Cierre del resto de sesiones abiertas",
    "password_reset_requested": "Solicitud de recuperación de contraseña",
    "password_reset_completed": "Cambio de contraseña completado",
    "account_deleted": "Baja voluntaria de cuenta",
    "privilege_escalation_blocked": "Cambio de perfil no permitido",
    "unauthorized_role_change_attempt": "Intento no autorizado de cambio de perfil",
    "admin_user_updated": "Actualización administrativa de cuenta",
    "custom_role_created": "Creación de perfil de trabajo",
    "role_updated": "Actualización de perfil de trabajo",
    "gdpr_data_exported": "Descarga de copia de datos personales",
    "listing_created": "Creación de anuncio de vehículo",
    "foreign_listing_access_blocked": "Acceso denegado a anuncio ajeno",
    "listing_updated": "Edición de ficha de vehículo",
    "foreign_listing_transition_blocked": "Cambio de estado denegado en anuncio ajeno",
    "listing_transition_submit": "Envío de anuncio a revisión",
    "listing_transition_approve": "Aprobación y publicación de anuncio",
    "listing_transition_reject": "Solicitud de correcciones en anuncio",
    "listing_transition_pause": "Pausa temporal de anuncio",
    "listing_transition_resume": "Reactivación de anuncio",
    "listing_transition_mark_sold": "Vehículo marcado como vendido",
    "listing_transition_archive": "Archivo de anuncio",
    "seller_contact_sent": "Envío de consulta al vendedor",
    "listing_featured_toggled": "Cambio de destacado en portada",
    "category_created": "Alta de categoría de vehículos",
    "brand_created": "Alta de marca oficial",
    "dynamic_attribute_created": "Nueva característica añadida a las fichas",
    "dynamic_attribute_updated": "Actualización de característica de ficha",
    "seller_csv_imported": "Importación de inventario por lote",
    "appointment_requested": "Solicitud de cita presencial",
    "appointment_cancelled_by_requester": "Cancelación de cita por el interesado",
    "appointment_updated": "Actualización de cita presencial",
    "listing_abuse_reported": "Aviso recibido sobre un anuncio",
    "listing_auto_quarantined": "Retirada preventiva por avisos reiterados",
    "abuse_report_resolved": "Aviso sobre anuncio resuelto",
    "abuse_report_dismissed": "Aviso sobre anuncio descartado",
    "abuse_report_open": "Aviso sobre anuncio reabierto",
    "public_page_created": "Creación de página informativa",
    "public_page_updated": "Actualización de página informativa",
    "public_page_deleted": "Eliminación de página informativa",
    "protected_page_delete_blocked": "Protección de página legal obligatoria",
    "faq_created": "Nueva pregunta frecuente añadida",
    "faq_updated": "Pregunta frecuente actualizada",
    "faq_deleted": "Pregunta frecuente eliminada",
    "audit_logs_exported": "Exportación CSV de actividad",
    "admin_sessions_bulk_revoked": "Revocación de sesiones administrativas",
    "admin_user_deleted": "Eliminación administrativa de cuenta",
    "admin_bulk_moderation_approve": "Aprobación en lote de anuncios",
    "admin_bulk_moderation_reject": "Solicitud en lote de correcciones",
    "admin_bulk_moderation_pause": "Pausa en lote de anuncios",
    "admin_bulk_moderation_archive": "Archivo en lote de anuncios",
    "admin_session_idle_expired": "Cierre preventivo por inactividad",
    "admin_session_ua_mismatch": "Cierre preventivo por cambio de navegador",
    "internal_notice_access_denied": "Acceso denegado al aviso interno",
    "internal_notice_mfa_missing": "Aviso interno bloqueado sin doble verificación",
    "internal_notice_viewed": "Consulta del aviso interno exclusivo",
    "internal_notice_edit_denied": "Edición denegada del aviso interno",
    "internal_notice_updated": "Actualización del aviso interno exclusivo",
    "saved_search_created": "Creación de alerta de búsqueda",
    "config_section_denied": "Sección de ajustes restringida al perfil",
    "technical_config_edit_blocked": "Parámetro reservado por la plataforma",
    "config_validation_rejected": "Ajuste rechazado por contraste o formato",
    "config_draft_saved": "Guardado de ajustes en borrador",
    "config_published": "Publicación de cambios en la tienda",
    "config_draft_discarded": "Descarte de borrador de ajustes",
    "config_rolled_back": "Restauración de versión anterior de la tienda",
    "crypto.keyring_reencrypt": "Mantenimiento automático de seguridad",
}

ROLE_LABELS_ES: dict[str, str] = {
    "admin": "Administrador",
    "user": "Usuario",
    "visitor": "Visitante",
    "system": "Plataforma",
}

OUTCOME_LABELS_ES: dict[str, str] = {
    "success": "Completado",
    "denied": "No permitido",
    "failure": "No completado",
}


class AuditLogSerializer(serializers.ModelSerializer):
    """Proyección exclusivamente funcional: oculta hashes SHA-256, IPs cifradas y metadatos técnicos."""

    domain_label = serializers.SerializerMethodField()
    action_label = serializers.SerializerMethodField()
    actor_role_label = serializers.SerializerMethodField()
    outcome_label = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "created_at",
            "actor_identifier",
            "actor_role_label",
            "domain_label",
            "action_label",
            "outcome",
            "outcome_label",
            "summary",
        ]
        read_only_fields = fields

    def get_domain_label(self, obj: AuditLog) -> str:
        return DOMAIN_LABELS_ES.get(obj.domain, "Actividad comercial")

    def get_action_label(self, obj: AuditLog) -> str:
        if obj.action in ACTION_LABELS_ES:
            return ACTION_LABELS_ES[obj.action]
        if obj.action.startswith("listing_transition_"):
            return "Cambio de estado en anuncio"
        if obj.action.startswith("abuse_report_"):
            return "Revisión de aviso sobre anuncio"
        return "Operación administrativa"

    def get_actor_role_label(self, obj: AuditLog) -> str:
        return ROLE_LABELS_ES.get(obj.actor_role, "Equipo de la tienda")

    def get_outcome_label(self, obj: AuditLog) -> str:
        return OUTCOME_LABELS_ES.get(obj.outcome, "Registrado")
