"""Middleware de cabeceras de seguridad web, bloqueo por inactividad administrativa y protección anti-secuestro."""
from __future__ import annotations

from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse
from django.utils import timezone


def _apply_private_security_headers(response, path: str) -> None:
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

    if path.startswith("/api/v1/admin/") or path.startswith("/api/v1/auth/"):
        response["Cache-Control"] = "no-store, private"
        response["Pragma"] = "no-cache"
        response["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        response["Cross-Origin-Opener-Policy"] = "same-origin"
        response["Cross-Origin-Resource-Policy"] = "same-origin"
        response["X-Permitted-Cross-Domain-Policies"] = "none"


class SecurityHeadersAndSessionMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path or ""
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            if getattr(user, "account_status", "active") != "active" or not user.is_active:
                logout(request)
                resp = JsonResponse(
                    {
                        "error": {
                            "code": "account_inactive",
                            "message": "La cuenta se encuentra suspendida o desactivada.",
                        }
                    },
                    status=401,
                )
                _apply_private_security_headers(resp, path)
                return resp

            tracked_token = request.session.get("vm_tracked_session_id")
            if tracked_token:
                from apps.accounts.models import UserSession

                is_admin_api_path = path.startswith("/api/v1/admin/")
                session_qs = UserSession.objects.filter(session_token=tracked_token, user=user)
                if not is_admin_api_path:
                    session_qs = session_qs.defer("user_agent")
                tracked = session_qs.first()
                now = timezone.now()
                if tracked is None or tracked.is_revoked or tracked.expires_at <= now:
                    logout(request)
                    resp = JsonResponse(
                        {
                            "error": {
                                "code": "session_revoked",
                                "message": "La sesión ha caducado o ha sido revocada.",
                            }
                        },
                        status=401,
                    )
                    _apply_private_security_headers(resp, path)
                    return resp

                if is_admin_api_path:
                    incoming_ua = (request.META.get("HTTP_USER_AGENT", "") or "")[:280]
                    bound_ua = (tracked.user_agent or "")[:280]
                    if bound_ua and incoming_ua and bound_ua != incoming_ua:
                        from apps.audit.services import record_audit_event

                        tracked.is_revoked = True
                        tracked.mfa_verified = False
                        tracked.save(update_fields=["is_revoked", "mfa_verified"])
                        request.session["vm_mfa_verified"] = False
                        request.session.pop("vm_sudo_until_ts", None)
                        record_audit_event(
                            domain="security",
                            action="admin_session_ua_mismatch",
                            summary="Sesión administrativa revocada automáticamente por discrepancia de agente de navegador.",
                            actor=user,
                            request=request,
                            outcome="denied",
                        )
                        logout(request)
                        resp = JsonResponse(
                            {
                                "error": {
                                    "code": "session_context_mismatch",
                                    "message": "Se ha detectado un cambio anómalo de dispositivo. Inicie sesión nuevamente.",
                                }
                            },
                            status=401,
                        )
                        _apply_private_security_headers(resp, path)
                        return resp

                    if (
                        not path.startswith("/api/v1/admin/security/lock-session/")
                        and user.requires_admin_mfa()
                        and bool(request.session.get("vm_mfa_verified", False))
                    ):
                        from apps.platform_config.services import get_published_section

                        sec_cfg = get_published_section("security_critical")
                        idle_limit_min = max(5, min(240, int(sec_cfg.get("admin_idle_timeout_minutes", 30))))
                        idle_seconds = (now - tracked.last_seen_at).total_seconds()
                        if idle_seconds > idle_limit_min * 60:
                            from apps.audit.services import record_audit_event

                            request.session["vm_mfa_verified"] = False
                            request.session.pop("vm_sudo_until_ts", None)
                            request.session.modified = True
                            tracked.mfa_verified = False
                            tracked.last_seen_at = now
                            tracked.save(update_fields=["mfa_verified", "last_seen_at"])
                            record_audit_event(
                                domain="security",
                                action="admin_session_idle_locked",
                                summary=f"Consola administrativa bloqueada automáticamente tras superar {idle_limit_min} min de inactividad.",
                                actor=user,
                                request=request,
                                outcome="denied",
                            )
                            resp = JsonResponse(
                                {
                                    "error": {
                                        "code": "admin_mfa_idle_locked",
                                        "message": "Por seguridad, la consola administrativa se ha bloqueado tras un periodo de inactividad. Confirme su identidad para continuar.",
                                    }
                                },
                                status=403,
                            )
                            _apply_private_security_headers(resp, path)
                            return resp

                if (now - tracked.last_seen_at).total_seconds() >= 60:
                    UserSession.objects.filter(pk=tracked.pk).update(last_seen_at=now)
                    request.session.modified = True

        response = self.get_response(request)
        _apply_private_security_headers(response, path)
        return response
