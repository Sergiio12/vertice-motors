"""Limitadores de tasa para operaciones sensibles de VÉRTICE Motors."""
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class AuthSensitiveThrottle(AnonRateThrottle):
    scope = "auth_sensitive"


class ContactInquiryThrottle(AnonRateThrottle):
    scope = "contact_inquiry"


class MediaUploadThrottle(UserRateThrottle):
    scope = "upload_media"


class AdminActionThrottle(UserRateThrottle):
    scope = "admin_mutations"

