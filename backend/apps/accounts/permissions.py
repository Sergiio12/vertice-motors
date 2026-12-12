"""Permisos DRF verificables en servidor, segundo factor opcional y ventana de reautenticación."""
from __future__ import annotations

from datetime import UTC, datetime

from django.utils import timezone
from rest_framework.permissions import BasePermission


def is_session_mfa_satisfied(request) -> bool:
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return False
    if user.requires_admin_mfa() and not user.mfa_enabled:
        return False
    if not user.mfa_enabled:
        return True
    return bool(request.session.get("vm_mfa_verified", False))


def is_reauthenticated_recently(request) -> bool:
    return reauth_remaining_seconds(request) > 0


def reauth_remaining_seconds(request) -> int:
    until_ts = request.session.get("vm_sudo_until_ts")
    if not until_ts:
        return 0
    try:
        expiry = datetime.fromtimestamp(float(until_ts), tz=UTC)
    except (TypeError, ValueError):
        return 0
    delta = int((expiry - timezone.now()).total_seconds())
    return max(0, delta)


def reauth_valid_until_iso(request) -> str | None:
    until_ts = request.session.get("vm_sudo_until_ts")
    if not until_ts:
        return None
    try:
        expiry = datetime.fromtimestamp(float(until_ts), tz=UTC)
    except (TypeError, ValueError):
        return None
    if expiry <= timezone.now():
        return None
    return expiry.isoformat()


class RequirePlatformPermission(BasePermission):
    """Comprueba permiso explícito del catálogo y exige segundo factor verificado si la cuenta lo tiene activo."""

    required_permission: str = ""
    require_reauth: bool = False
    message = "No dispone de autorización suficiente para realizar esta operación."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        if not user.is_active or user.account_status != "active":
            return False

        req_path = getattr(request, "path", "") or ""
        perm = getattr(view, "required_permission", None) or self.required_permission
        if perm and not user.has_platform_perm(perm):
            self.message = "No dispone del permiso requerido para acceder a este recurso."
            if req_path.startswith("/api/v1/admin/"):
                from apps.audit.services import record_audit_event

                record_audit_event(
                    domain="security",
                    action="admin_permission_denied",
                    summary=f"Acceso administrativo denegado en '{req_path}' por falta de privilegios.",
                    actor=user,
                    request=request,
                    outcome="denied",
                    metadata={"required_permission": perm},
                )
            return False

        if not is_session_mfa_satisfied(request):
            self.message = "Esta cuenta requiere verificación en dos pasos activa."
            if req_path.startswith("/api/v1/admin/"):
                from apps.audit.services import record_audit_event

                record_audit_event(
                    domain="security",
                    action="admin_mfa_unverified_denied",
                    summary=f"Solicitud administrativa bloqueada en '{req_path}' por sesión sin segundo factor verificado.",
                    actor=user,
                    request=request,
                    outcome="denied",
                )
            return False

        needs_reauth = getattr(view, "require_reauth", self.require_reauth)
        if needs_reauth and not is_reauthenticated_recently(request):
            self.message = "Esta operación sensible requiere reautenticación reciente."
            return False

        return True


def make_permission_class(perm_code: str, *, require_reauth: bool = False) -> type[RequirePlatformPermission]:
    attrs = {
        "required_permission": perm_code,
        "require_reauth": require_reauth,
    }
    return type(f"Perm_{perm_code.replace('.', '_')}", (RequirePlatformPermission,), attrs)
