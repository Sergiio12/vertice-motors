"""Enrutamiento raíz de la API de VÉRTICE Motors y sondas de disponibilidad."""
from __future__ import annotations

from django.conf import settings
from django.conf.urls.static import static
from django.core.cache import cache
from django.db import connection
from django.http import JsonResponse
from django.urls import include, path

from apps.cms.views import robots_txt_view, sitemap_xml_view
from vertice_config.api_security_middleware import channel_handshake_view, channel_revoke_view


def health_check_view(_request):
    return JsonResponse({"status": "ok", "service": "vertice-motors-api"})


def readiness_check_view(_request):
    """Sonda profunda para orquestadores (Kubernetes/Docker) sin exponer credenciales ni topología interna."""
    checks = {"database": "error", "cache": "error"}
    healthy = True
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        checks["database"] = "ok"
    except Exception:  # noqa: BLE001
        healthy = False

    try:
        probe_key = "vertice:health:readiness_probe"
        cache.set(probe_key, "1", timeout=5)
        if cache.get(probe_key) == "1":
            checks["cache"] = "ok"
        else:
            healthy = False
    except Exception:  # noqa: BLE001
        healthy = False

    return JsonResponse(
        {"status": "ready" if healthy else "degraded", "checks": checks},
        status=200 if healthy else 503,
    )


urlpatterns = [
    path("robots.txt", robots_txt_view, name="robots-txt"),
    path("sitemap.xml", sitemap_xml_view, name="sitemap-xml"),
    path("api/v1/health/", health_check_view, name="api-health"),
    path("api/v1/health/ready/", readiness_check_view, name="api-health-ready"),
    path("api/v1/security/channel/handshake/", channel_handshake_view, name="api-security-handshake"),
    path("api/v1/security/channel/revoke/", channel_revoke_view, name="api-security-revoke"),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.platform_config.urls")),
    path("api/v1/", include("apps.legal_internal.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.cms.urls")),
    path("api/v1/", include("apps.audit.urls")),
    path("api/v1/", include("apps.notifications.urls")),
]

if not settings.IS_PRODUCTION:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
