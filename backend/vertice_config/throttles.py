"""Limitadores de tasa para operaciones sensibles de VÉRTICE Motors."""
from rest_framework.throttling import SimpleRateThrottle, UserRateThrottle


class _IdentityRateThrottle(SimpleRateThrottle):
    """Aplica el mismo límite a anónimos (IP) y autenticados (cuenta)."""

    def get_cache_key(self, request, view):
        if request.user and request.user.is_authenticated:
            ident = f"user:{request.user.pk}"
        else:
            ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class AuthSensitiveThrottle(_IdentityRateThrottle):
    scope = "auth_sensitive"


class ContactInquiryThrottle(_IdentityRateThrottle):
    scope = "contact_inquiry"


class MediaUploadThrottle(UserRateThrottle):
    scope = "upload_media"


class AdminActionThrottle(UserRateThrottle):
    scope = "admin_mutations"
