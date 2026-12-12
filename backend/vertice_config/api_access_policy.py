"""Política de acceso a la API: sesión obligatoria y tipos de contenido estrictos."""

from __future__ import annotations

import re

from django.conf import settings
from django.http import JsonResponse

# Rutas mínimas necesarias antes de tener sesión: autenticación, configuración pública,
# páginas legales, salud y negociación del canal cifrado.
PUBLIC_API_EXACT_PATHS = frozenset(
    {
        "/api/v1/auth/csrf/",
        "/api/v1/auth/login/",
        "/api/v1/auth/register/",
        "/api/v1/auth/mfa/verify/",
        "/api/v1/auth/password-reset/request/",
        "/api/v1/auth/password-reset/confirm/",
        "/api/v1/auth/me/",
        "/api/v1/config/public/",
        "/api/v1/cms/faqs/",
        "/api/v1/health/",
        "/api/v1/health/ready/",
        "/api/v1/security/channel/handshake/",
        "/api/v1/security/channel/revoke/",
    }
)
PUBLIC_API_PREFIXES = ("/api/v1/cms/pages/",)
MULTIPART_ROUTE_PATTERNS = (
    re.compile(r"^/api/v1/seller/listings/[^/]+/images/$"),
    re.compile(r"^/api/v1/seller/listings/import-csv/$"),
)


class ApiAccessPolicyMiddleware:
    """Cierra la API a anónimos cuando la política require_login está activa.

    Se ejecuta después de AuthenticationMiddleware y de SecurityHeadersAndSessionMiddleware,
    de modo que request.user ya está resuelto y las cabeceras de seguridad se aplican a la
    respuesta de denegación.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # path_info respeta el montaje bajo un subprefijo (SCRIPT_NAME); request.path lo incluiría.
        path = getattr(request, "path_info", None) or request.path or ""
        if not path.startswith("/api/") or request.method == "OPTIONS":
            return self.get_response(request)

        require_auth = getattr(settings, "API_REQUIRE_AUTH_FOR_ALL", None)
        if require_auth is None:
            from apps.platform_config.services import get_published_section

            require_auth = bool(get_published_section("modules_features").get("require_login", True))

        if require_auth and not self._is_public_path(path):
            user = getattr(request, "user", None)
            if user is None or not user.is_authenticated:
                return self._deny(
                    401,
                    "authentication_required",
                    "Inicia sesión para acceder a la API.",
                )
            if not getattr(user, "is_active", False) or getattr(user, "account_status", "active") != "active":
                return self._deny(
                    403,
                    "account_inactive",
                    "La cuenta se encuentra suspendida o desactivada.",
                )

        if getattr(settings, "API_REQUIRE_JSON_CONTENT_TYPE", True) and request.method in (
            "POST",
            "PUT",
            "PATCH",
        ):
            content_type = str(request.META.get("CONTENT_TYPE", "")).lower()
            media_type = content_type.split(";", 1)[0].strip()
            is_json = media_type == "application/json"
            is_multipart = media_type == "multipart/form-data"
            if is_multipart and not any(pattern.match(path) for pattern in MULTIPART_ROUTE_PATTERNS):
                return self._deny(
                    415,
                    "unsupported_media_type",
                    "La carga multipart solo se admite en las rutas de subida de archivos.",
                )
            if not is_json and not is_multipart:
                return self._deny(
                    415,
                    "unsupported_media_type",
                    "La API solo acepta application/json o multipart/form-data.",
                )

        return self.get_response(request)

    @staticmethod
    def _is_public_path(path: str) -> bool:
        return path in PUBLIC_API_EXACT_PATHS or path.startswith(PUBLIC_API_PREFIXES)

    @staticmethod
    def _deny(status: int, code: str, message: str) -> JsonResponse:
        response = JsonResponse({"error": {"code": code, "message": message}}, status=status)
        response["Cache-Control"] = "no-store, private"
        response["Pragma"] = "no-cache"
        response["X-Content-Type-Options"] = "nosniff"
        response["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        return response
