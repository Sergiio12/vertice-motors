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
    LOCKED_CMS_SEO_KEYS,
    AdminFunctionalPageSerializer,
    FaqItemSerializer,
    PublicPageSerializer,
)


def _reject_technical_cms_keys(request) -> Response | None:
    payload = request.data if isinstance(request.data, dict) else {}
    touched = sorted(k for k in payload.keys() if k in LOCKED_CMS_SEO_KEYS)
    if touched:
        record_audit_event(
            domain="security",
            action="technical_cms_seo_parameter_blocked",
            summary="Intento bloqueado de modificar parámetros técnicos de indexación o SEO.",
            actor=request.user,
            request=request,
            target_type="PublicPage",
            outcome="denied",
        )
        return Response(
            {
                "error": {
                    "code": "technical_parameter_locked",
                    "message": "Los parámetros técnicos de indexación y metadatos se gobiernan automáticamente en el servidor.",
                }
            },
            status=status.HTTP_403_FORBIDDEN,
        )
    return None


class PublicFaqListView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        faqs = FaqItem.objects.filter(is_visible=True)
        return Response({"results": FaqItemSerializer(faqs, many=True).data})


class PublicPageDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        page = get_object_or_404(PublicPage, slug=slug, is_published=True)
        resp = Response(PublicPageSerializer(page).data)
        if not page.is_indexable:
            resp["X-Robots-Tag"] = "noindex, nofollow"
        return resp


class AdminPublicPageListCreateView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]

    def get(self, request):
        return Response({"results": AdminFunctionalPageSerializer(PublicPage.objects.all(), many=True).data})

    def post(self, request):
        rejected = _reject_technical_cms_keys(request)
        if rejected is not None:
            return rejected
        ser = AdminFunctionalPageSerializer(data=request.data)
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
        return Response(AdminFunctionalPageSerializer(page).data, status=status.HTTP_201_CREATED)


class AdminPublicPageDetailView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]

    def patch(self, request, slug: str):
        rejected = _reject_technical_cms_keys(request)
        if rejected is not None:
            return rejected
        page = get_object_or_404(PublicPage, slug=slug)
        ser = AdminFunctionalPageSerializer(instance=page, data=request.data, partial=True)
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
        return Response(AdminFunctionalPageSerializer(page).data)


class AdminFaqListCreateView(APIView):
    permission_classes = [make_permission_class("cms.manage_content")]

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

    from apps.catalog.models import VehicleListing

    base = f"{request.scheme}://{request.get_host()}"
    urls = [f"{base}/", f"{base}/catalogo"]
    for page in PublicPage.objects.filter(is_published=True, is_indexable=True):
        urls.append(f"{base}/p/{escape(page.slug)}")
    for listing in VehicleListing.objects.filter(status="published")[:200]:
        urls.append(f"{base}/vehiculo/{escape(listing.slug)}")

    items_xml = "".join(f"<url><loc>{u}</loc></url>" for u in urls)
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        f"{items_xml}</urlset>"
    )
    return HttpResponse(xml, content_type="application/xml; charset=utf-8")
