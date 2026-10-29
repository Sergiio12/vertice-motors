"""Permisos DRF verificables en servidor, MFA administrativo y ventana de reautenticación."""
from __future__ import annotations

from datetime import UTC, datetime

from django.utils import timezone
from rest_framework.permissions import BasePermission


def is_session_mfa_satisfied(request) -> bool:
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated:
        return False
    if not user.requires_admin_mfa():
        return True
    if not user.mfa_enabled:
        return False
    return bool(request.session.get("vm_mfa_verified", False))


def is_reauthenticated_recently(request) -> bool:
    until_ts = request.session.get("vm_sudo_until_ts")
    if not until_ts:
        return False
    try:
        expiry = datetime.fromtimestamp(float(until_ts), tz=UTC)
    except (TypeError, ValueError):
        return False
    return expiry > timezone.now()


class RequirePlatformPermission(BasePermission):
    """Comprueba permiso explícito del catálogo y exige sesión MFA verificada si el rol lo requiere."""

    required_permission: str = ""
    require_reauth: bool = False
    message = "No dispone de autorización suficiente para realizar esta operación."

    def has_permission(self, request, view) -> bool:
        user = getattr(request, "user", None)
        if not user or not user.is_authenticated:
            return False
        if not user.is_active or user.account_status != "active":
            return False

        perm = getattr(view, "required_permission", None) or self.required_permission
        if perm and not user.has_platform_perm(perm):
            self.message = "No dispone del permiso requerido para acceder a este recurso."
            return False

        if user.requires_admin_mfa() and not is_session_mfa_satisfied(request):
            self.message = "Esta cuenta administrativa requiere verificación MFA activa."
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
