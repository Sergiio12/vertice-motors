from __future__ import annotations

import re
from typing import Any

from django.utils.text import slugify
from rest_framework import serializers

from apps.cms.models import FaqItem, PublicPage

LOCKED_CMS_SEO_KEYS = frozenset({"meta_title", "meta_description", "is_indexable"})
_CONTROL_AND_SPACE_RE = re.compile(r"[\x00-\x20]+")
_UNSAFE_HTML_SUBSTRINGS = (
    "<script",
    "<iframe",
    "<object",
    "<embed",
    "javascript:",
    "vbscript:",
    "onerror=",
    "onload=",
    "onclick=",
    "srcdoc=",
    "data:text/html",
    "data:image/svg+xml",
)


def _reject_unsafe_html(text: str) -> str:
    import html
    import unicodedata

    raw = text or ""
    unescaped = html.unescape(html.unescape(raw))
    normalized = unicodedata.normalize("NFKC", unescaped)
    lower = normalized.lower()
    compact = _CONTROL_AND_SPACE_RE.sub("", lower)
    for bad in _UNSAFE_HTML_SUBSTRINGS:
        if bad in lower or bad in compact:
            raise serializers.ValidationError("No se permite código ejecutable ni HTML inseguro.")
    return text


def parse_markdown_blocks(markdown_text: str) -> list[dict[str, Any]]:
    """Convierte en servidor texto institucional sencillo en bloques semánticos seguros."""
    raw = (markdown_text or "").replace("\r\n", "\n").strip()
    if not raw:
        return []

    blocks: list[dict[str, Any]] = []
    for chunk in raw.split("\n\n"):
        lines = [ln.strip() for ln in chunk.split("\n") if ln.strip()]
        if not lines:
            continue

        if len(lines) == 1 and (lines[0].startswith("## ") or lines[0].startswith("# ")):
            heading_text = lines[0].lstrip("#").strip()
            if heading_text:
                blocks.append({"type": "heading", "text": heading_text})
            continue

        if all(ln.startswith("- ") or ln.startswith("* ") for ln in lines):
            items = [ln[2:].strip() for ln in lines if ln[2:].strip()]
            if items:
                blocks.append({"type": "bullet_list", "items": items})
            continue

        # Si mezcla subtítulo inicial con texto debajo, separar limpiamente
        if lines[0].startswith("## ") or lines[0].startswith("# "):
            heading_text = lines[0].lstrip("#").strip()
            if heading_text:
                blocks.append({"type": "heading", "text": heading_text})
            rest = lines[1:]
            if rest and all(ln.startswith("- ") or ln.startswith("* ") for ln in rest):
                items = [ln[2:].strip() for ln in rest if ln[2:].strip()]
                if items:
                    blocks.append({"type": "bullet_list", "items": items})
            elif rest:
                blocks.append({"type": "paragraph", "text": " ".join(rest)})
            continue

        blocks.append({"type": "paragraph", "text": " ".join(lines)})

    return blocks


def compute_reading_time_label_es(markdown_text: str) -> str:
    words = len((markdown_text or "").split())
    minutes = max(1, int(round(words / 180)))
    return f"Lectura rápida · {minutes} min"


class PublicPageSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    content_blocks = serializers.SerializerMethodField()
    reading_time_label_es = serializers.SerializerMethodField()

    class Meta:
        model = PublicPage
        fields = [
            "id",
            "slug",
            "title",
            "summary",
            "body_markdown",
            "content_blocks",
            "reading_time_label_es",
            "meta_title",
            "meta_description",
            "is_published",
            "is_indexable",
            "updated_at",
        ]

    def get_content_blocks(self, obj: PublicPage) -> list[dict[str, Any]]:
        return parse_markdown_blocks(obj.body_markdown)

    def get_reading_time_label_es(self, obj: PublicPage) -> str:
        return compute_reading_time_label_es(obj.body_markdown)

    def validate_body_markdown(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_title(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_summary(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_meta_title(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_meta_description(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def create(self, validated_data: dict[str, Any]) -> PublicPage:
        title = str(validated_data.get("title", "")).strip()
        summary = str(validated_data.get("summary", "")).strip()
        raw_slug = str(validated_data.get("slug", "")).strip()
        if not raw_slug:
            base_slug = slugify(title)[:72] or "pagina-informativa"
            candidate = base_slug
            seq = 2
            while PublicPage.objects.filter(slug=candidate).exists():
                candidate = f"{base_slug}-{seq}"
                seq += 1
            validated_data["slug"] = candidate
        if not str(validated_data.get("meta_title", "")).strip():
            validated_data["meta_title"] = f"{title} | VÉRTICE Motors"[:160]
        if not str(validated_data.get("meta_description", "")).strip():
            validated_data["meta_description"] = (summary or title)[:280]
        return super().create(validated_data)


class AdminFunctionalPageSerializer(serializers.ModelSerializer):
    """Serializador 100 % funcional para administración: gobierna SEO e indexación internamente en servidor."""

    slug = serializers.CharField(read_only=True)

    class Meta:
        model = PublicPage
        fields = [
            "id",
            "slug",
            "title",
            "summary",
            "body_markdown",
            "is_published",
            "updated_at",
        ]

    def validate_body_markdown(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_title(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_summary(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def create(self, validated_data: dict[str, Any]) -> PublicPage:
        title = str(validated_data.get("title", "")).strip()
        summary = str(validated_data.get("summary", "")).strip()
        base_slug = slugify(title)[:72] or "pagina-informativa"
        candidate = base_slug
        seq = 2
        while PublicPage.objects.filter(slug=candidate).exists():
            candidate = f"{base_slug}-{seq}"
            seq += 1
        validated_data["slug"] = candidate
        validated_data["meta_title"] = f"{title} | VÉRTICE Motors"[:160]
        validated_data["meta_description"] = (summary or title)[:280]
        validated_data["is_indexable"] = True
        return super().create(validated_data)

    def update(self, instance: PublicPage, validated_data: dict[str, Any]) -> PublicPage:
        title = str(validated_data.get("title", instance.title)).strip()
        summary = str(validated_data.get("summary", instance.summary)).strip()
        validated_data["meta_title"] = f"{title} | VÉRTICE Motors"[:160]
        validated_data["meta_description"] = (summary or title)[:280]
        return super().update(instance, validated_data)


class FaqItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = FaqItem
        fields = ["id", "question", "answer", "category", "display_order", "is_visible"]

    def validate_category(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_question(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_answer(self, value: str) -> str:
        return _reject_unsafe_html(value)
