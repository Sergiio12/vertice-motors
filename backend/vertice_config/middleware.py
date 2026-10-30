"""Middleware de cabeceras de seguridad web y revocación inmediata de sesiones."""
from __future__ import annotations

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse
from django.utils import timezone


class SecurityHeadersAndSessionMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            if getattr(user, "account_status", "active") != "active" or not user.is_active:
                logout(request)
                return JsonResponse(
                    {
                        "error": {
                            "code": "account_inactive",
                            "message": "La cuenta se encuentra suspendida o desactivada.",
                        }
                    },
                    status=401,
                )

            tracked_token = request.session.get("vm_tracked_session_id")
            if tracked_token:
                from apps.accounts.models import UserSession

                tracked = UserSession.objects.filter(session_token=tracked_token, user=user).first()
                now = timezone.now()
                if tracked is None or tracked.is_revoked or tracked.expires_at <= now:
                    logout(request)
                    return JsonResponse(
                        {
                            "error": {
                                "code": "session_revoked",
                                "message": "La sesión ha caducado o ha sido revocada.",
                            }
                        },
                        status=401,
                    )
                if (now - tracked.last_seen_at).total_seconds() >= 60:
                    UserSession.objects.filter(pk=tracked.pk).update(last_seen_at=now)
                    request.session.modified = True

        response = self.get_response(request)

        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
        )

        frame_ancestors = (
            "'none'"
            if settings.IS_PRODUCTION
            else "'self' https://*.arena.ai https://*.lmarena.ai https://*.e2b.app"
        )
        csp = (
            "default-src 'self'; "
            "img-src 'self' data: blob:; "
            "font-src 'self' data:; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; "
            "connect-src 'self'; "
            "object-src 'none'; "
            "base-uri 'self'; "
            f"frame-ancestors {frame_ancestors}"
        )
        response.setdefault("Content-Security-Policy", csp)

        path = request.path or ""
        if path.startswith("/api/v1/admin/") or path.startswith("/api/v1/auth/"):
            response["Cache-Control"] = "no-store, private"
            response["Pragma"] = "no-cache"
            response["X-Robots-Tag"] = "noindex, nofollow, noarchive"

        return response
