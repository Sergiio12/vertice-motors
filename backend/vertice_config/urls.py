"""Enrutamiento raíz de la API de VÉRTICE Motors."""
from __future__ import annotations

from django.conf import settings
from django.conf.urls.static import static
from django.http import JsonResponse
from django.urls import include, path

from apps.cms.views import robots_txt_view, sitemap_xml_view


def health_check_view(_request):
    return JsonResponse({"status": "ok", "service": "vertice-motors-api"})


urlpatterns = [
    path("robots.txt", robots_txt_view, name="robots-txt"),
    path("sitemap.xml", sitemap_xml_view, name="sitemap-xml"),
    path("api/v1/health/", health_check_view, name="api-health"),
    path("api/v1/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.platform_config.urls")),
    path("api/v1/", include("apps.legal_internal.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.cms.urls")),
    path("api/v1/", include("apps.audit.urls")),
]

if not settings.IS_PRODUCTION:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
