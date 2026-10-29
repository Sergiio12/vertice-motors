from __future__ import annotations

from rest_framework import serializers

from apps.notifications.models import InAppNotification, SavedSearchAlert


class SavedSearchAlertSerializer(serializers.ModelSerializer):
    query_text = serializers.CharField(required=False, allow_blank=True, max_length=120, default="")
    dynamic_filters = serializers.JSONField(required=False, default=dict)

    class Meta:
        model = SavedSearchAlert
        fields = [
            "public_id",
            "name",
            "category_slug",
            "brand_slug",
            "query_text",
            "fuel_type",
            "transmission",
            "province",
            "min_price",
            "max_price",
            "min_year",
            "max_mileage",
            "dynamic_filters",
            "frequency",
            "is_active",
            "matches_count",
            "last_triggered_at",
            "created_at",
        ]
        read_only_fields = ["public_id", "matches_count", "last_triggered_at", "created_at"]

    def validate_name(self, value: str) -> str:
        cleaned = str(value or "").strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Indique un nombre descriptivo para la alerta (mínimo 2 caracteres).")
        if "<script" in cleaned.lower() or "javascript:" in cleaned.lower():
            raise serializers.ValidationError("Caracteres no permitidos en el nombre de la alerta.")
        return cleaned

    def validate_dynamic_filters(self, value):
        if value in (None, ""):
            return {}
        if not isinstance(value, dict):
            raise serializers.ValidationError("dynamic_filters debe ser un diccionario clave-valor.")
        if len(value) > 15:
            raise serializers.ValidationError("Máximo 15 filtros técnicos combinables por alerta.")
        cleaned = {}
        for k, v in value.items():
            if v in (None, ""):
                continue
            cleaned[str(k)[:64]] = str(v)[:120]
        return cleaned


class InAppNotificationSerializer(serializers.ModelSerializer):
    metadata = serializers.JSONField(read_only=True)

    class Meta:
        model = InAppNotification
        fields = [
            "public_id",
            "category",
            "title",
            "body",
            "action_url",
            "metadata",
            "is_read",
            "read_at",
            "created_at",
        ]
        read_only_fields = fields
