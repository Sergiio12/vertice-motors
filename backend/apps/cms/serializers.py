from rest_framework import serializers

from apps.cms.models import FaqItem, PublicPage


def _reject_unsafe_html(text: str) -> str:
    lower = (text or "").lower()
    for bad in ("<script", "javascript:", "onerror=", "onload=", "data:text/html"):
        if bad in lower:
            raise serializers.ValidationError("No se permite código ejecutable ni HTML inseguro.")
    return text


class PublicPageSerializer(serializers.ModelSerializer):
    class Meta:
        model = PublicPage
        fields = [
            "id",
            "slug",
            "title",
            "summary",
            "body_markdown",
            "meta_title",
            "meta_description",
            "is_published",
            "is_indexable",
            "updated_at",
        ]

    def validate_body_markdown(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_title(self, value: str) -> str:
        return _reject_unsafe_html(value)


class FaqItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = FaqItem
        fields = ["id", "question", "answer", "category", "display_order", "is_visible"]

    def validate_question(self, value: str) -> str:
        return _reject_unsafe_html(value)

    def validate_answer(self, value: str) -> str:
        return _reject_unsafe_html(value)
