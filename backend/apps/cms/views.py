"""Vistas públicas y administrativas de páginas informativas, FAQs, robots.txt y sitemap.xml."""
from __future__ import annotations

from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import make_permission_class
from apps.audit.services import record_audit_event
from apps.cms.models import FaqItem, PublicPage
from apps.cms.serializers import (
    FaqItemSerializer,
    PublicPageSerializer,
)
from vertice_config.throttles import AdminActionThrottle

PROTECTED_SYSTEM_PAGE_SLUGS = frozenset(
    {
        "sobre-nosotros",
        "aviso-legal-operador",
        "privacidad",
        "condiciones-uso",
    }
)


class PublicFaqListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        from django.core.cache import cache

        cache_key = "vertice:cms_faqs:v1"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached)
        faqs = FaqItem.objects.filter(is_visible=True)
        payload = {"results": FaqItemSerializer(faqs, many=True).data}
        cache.set(cache_key, payload, timeout=300)
        return Response(payload)


class PublicPageDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        cache_key = f"vertice:cms_page:{slug}:v1"
        cached = cache.get(cache_key)
        if cached is not None:
            resp = Response(cached["data"])
            if not cached["is_indexable"]:
                resp["X-Robots-Tag"] = "noindex, nofollow"
            return resp

        page = get_object_or_404(PublicPage, slug=slug, is_published=True)
        data = PublicPageSerializer(page).data
        cache.set(cache_key, {"data": data, "is_indexable": bool(page.is_indexable)}, timeout=300)
        resp = Response(data)
        if not page.is_indexable:
            resp["X-Robots-Tag"] = "noindex, nofollow"
        return resp


class AdminPublicPageListCreateView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        pages = list(PublicPage.objects.all())
        published_cnt = sum(1 for p in pages if p.is_published)
        protected_cnt = sum(1 for p in pages if p.slug in PROTECTED_SYSTEM_PAGE_SLUGS)
        visible_faqs_cnt = FaqItem.objects.filter(is_visible=True).count()
        return Response(
            {
                "results": PublicPageSerializer(pages, many=True).data,
                "summary": {
                    "total_pages": len(pages),
                    "published_pages_count": published_cnt,
                    "hidden_pages_count": max(0, len(pages) - published_cnt),
                    "protected_legal_count": protected_cnt,
                    "visible_faqs_count": visible_faqs_cnt,
                },
            }
        )

    def post(self, request):
        ser = PublicPageSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        page = ser.save()
        record_audit_event(
            domain="cms",
            action="public_page_created",
            summary=f"Página pública '{page.title}' creada.",
            actor=request.user,
            request=request,
            target_type="PublicPage",
            target_id=page.slug,
        )
        return Response(PublicPageSerializer(page).data, status=status.HTTP_201_CREATED)


class AdminPublicPageDetailView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, slug: str):
        page = get_object_or_404(PublicPage, slug=slug)
        ser = PublicPageSerializer(instance=page, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        page = ser.save()
        record_audit_event(
            domain="cms",
            action="public_page_updated",
            summary=f"Página pública '{page.title}' actualizada.",
            actor=request.user,
            request=request,
            target_type="PublicPage",
            target_id=page.slug,
        )
        return Response(PublicPageSerializer(page).data)

    def delete(self, request, slug: str):
        page = get_object_or_404(PublicPage, slug=slug)
        if page.slug in PROTECTED_SYSTEM_PAGE_SLUGS:
            record_audit_event(
                domain="cms",
                action="protected_page_delete_blocked",
                summary=f"Eliminación bloqueada sobre página institucional protegida '{page.title}'.",
                actor=request.user,
                request=request,
                outcome="denied",
                target_type="PublicPage",
                target_id=page.slug,
            )
            return Response(
                {
                    "error": {
                        "code": "protected_system_page",
                        "message": (
                            "Esta página legal o institucional forma parte de la estructura obligatoria "
                            "de la tienda y no puede eliminarse; puede editar libremente su contenido."
                        ),
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        page_slug = page.slug
        page_title = page.title
        page.delete()
        record_audit_event(
            domain="cms",
            action="public_page_deleted",
            summary=f"Página pública '{page_title}' eliminada.",
            actor=request.user,
            request=request,
            target_type="PublicPage",
            target_id=page_slug,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminFaqListCreateView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        return Response({"results": FaqItemSerializer(FaqItem.objects.all(), many=True).data})

    def post(self, request):
        ser = FaqItemSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        faq = ser.save()
        record_audit_event(
            domain="cms",
            action="faq_created",
            summary=f"Pregunta frecuente #{faq.pk} creada.",
            actor=request.user,
            request=request,
            target_type="FaqItem",
            target_id=str(faq.pk),
        )
        return Response(FaqItemSerializer(faq).data, status=status.HTTP_201_CREATED)


class AdminFaqDetailView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, pk: int):
        faq = get_object_or_404(FaqItem, pk=pk)
        ser = FaqItemSerializer(instance=faq, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        faq = ser.save()
        record_audit_event(
            domain="cms",
            action="faq_updated",
            summary=f"Pregunta frecuente #{faq.pk} actualizada.",
            actor=request.user,
            request=request,
            target_type="FaqItem",
            target_id=str(faq.pk),
        )
        return Response(FaqItemSerializer(faq).data)

    def delete(self, request, pk: int):
        faq = get_object_or_404(FaqItem, pk=pk)
        faq.delete()
        record_audit_event(
            domain="cms",
            action="faq_deleted",
            summary=f"Pregunta frecuente #{pk} eliminada.",
            actor=request.user,
            request=request,
            target_type="FaqItem",
            target_id=str(pk),
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


def robots_txt_view(request):
    from apps.platform_config.services import get_published_section

    seo = get_published_section("seo")
    allow_public = seo.get("allow_public_indexing", True)
    lines = ["User-agent: *"]
    if not allow_public:
        lines.append("Disallow: /")
    else:
        lines.extend(
            [
                "Allow: /",
                "Disallow: /panel-admin",
                "Disallow: /mi-cuenta",
                "Disallow: /acceso",
                "Disallow: /api/",
            ]
        )
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain; charset=utf-8")


def sitemap_xml_view(request):
    from html import escape

    from django.core.cache import cache

    from apps.catalog.models import VehicleListing, get_catalog_cache_epoch

    base = f"{request.scheme}://{request.get_host()}"
    epoch = get_catalog_cache_epoch()
    cache_key = f"vertice:sitemap_xml:v1:e{epoch}:{base}"
    cached_xml = cache.get(cache_key)
    if cached_xml is not None:
        return HttpResponse(cached_xml, content_type="application/xml; charset=utf-8")

    urls = [f"{base}/", f"{base}/catalogo"]
    for page_slug in PublicPage.objects.filter(is_published=True, is_indexable=True).values_list(
        "slug", flat=True
    ):
        urls.append(f"{base}/p/{escape(page_slug)}")
    for listing_slug in (
        VehicleListing.objects.filter(status="published")
        .order_by("-is_featured", "-published_at", "-created_at")
        .values_list("slug", flat=True)[:200]
    ):
        urls.append(f"{base}/vehiculo/{escape(listing_slug)}")

    items_xml = "".join(f"<url><loc>{u}</loc></url>" for u in urls)
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f"{items_xml}</urlset>"
    )
    cache.set(cache_key, xml, timeout=300)
    return HttpResponse(xml, content_type="application/xml; charset=utf-8")
