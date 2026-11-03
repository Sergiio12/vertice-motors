from __future__ import annotations

from urllib.parse import urlencode

from django.db.models import Q
from rest_framework import serializers

from apps.catalog.models import Brand, VehicleCategory, VehicleListing
from apps.notifications.models import InAppNotification, SavedSearchAlert

FUEL_LABELS_ES: dict[str, str] = {
    "gasolina": "Gasolina",
    "diesel": "Diésel",
    "hibrido": "Híbrido",
    "electrico": "100 % Eléctrico",
}

TRANSMISSION_LABELS_ES: dict[str, str] = {
    "automatico": "Cambio automático",
    "manual": "Cambio manual",
}


def _fmt_es_int(val: int) -> str:
    return f"{int(val):,}".replace(",", ".")


class SavedSearchAlertSerializer(serializers.ModelSerializer):
    query_text = serializers.CharField(required=False, allow_blank=True, max_length=120, default="")
    dynamic_filters = serializers.JSONField(required=False, default=dict)
    criteria_summary_es = serializers.SerializerMethodField()
    live_matches_count = serializers.SerializerMethodField()
    best_match = serializers.SerializerMethodField()
    catalog_url = serializers.SerializerMethodField()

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
            "live_matches_count",
            "best_match",
            "criteria_summary_es",
            "catalog_url",
            "last_triggered_at",
            "created_at",
        ]
        read_only_fields = [
            "public_id",
            "matches_count",
            "live_matches_count",
            "best_match",
            "criteria_summary_es",
            "catalog_url",
            "last_triggered_at",
            "created_at",
        ]

    def _build_matching_queryset(self, obj: SavedSearchAlert):
        qs = VehicleListing.objects.filter(status="published")
        if obj.category_slug:
            qs = qs.filter(category__slug=obj.category_slug)
        if obj.brand_slug:
            qs = qs.filter(brand__slug=obj.brand_slug)
        if obj.fuel_type:
            qs = qs.filter(fuel_type=obj.fuel_type)
        if obj.transmission:
            qs = qs.filter(transmission=obj.transmission)
        if obj.province:
            qs = qs.filter(province__iexact=obj.province)
        if obj.min_price is not None:
            qs = qs.filter(price_eur__gte=obj.min_price)
        if obj.max_price is not None:
            qs = qs.filter(price_eur__lte=obj.max_price)
        if obj.min_year is not None:
            qs = qs.filter(year__gte=obj.min_year)
        if obj.max_mileage is not None:
            qs = qs.filter(mileage_km__lte=obj.max_mileage)
        if obj.query_text:
            q = obj.query_text.strip()
            qs = qs.filter(
                Q(title__icontains=q)
                | Q(model_name__icontains=q)
                | Q(city__icontains=q)
            )
        return qs

    def get_live_matches_count(self, obj: SavedSearchAlert) -> int:
        return self._build_matching_queryset(obj).count()

    def get_best_match(self, obj: SavedSearchAlert) -> dict[str, int | str] | None:
        top = (
            self._build_matching_queryset(obj)
            .order_by("price_eur", "-published_at")
            .only("title", "slug", "price_eur", "year")
            .first()
        )
        if top is None:
            return None
        return {
            "title": top.title,
            "slug": top.slug,
            "price_eur": int(top.price_eur),
            "year": int(top.year),
        }

    def get_criteria_summary_es(self, obj: SavedSearchAlert) -> str:
        parts: list[str] = []
        if obj.category_slug:
            cat = VehicleCategory.objects.filter(slug=obj.category_slug).values_list("name", flat=True).first()
            parts.append(cat or obj.category_slug.capitalize())
        if obj.brand_slug:
            br = Brand.objects.filter(slug=obj.brand_slug).values_list("name", flat=True).first()
            parts.append(br or obj.brand_slug.capitalize())
        if obj.fuel_type:
            parts.append(FUEL_LABELS_ES.get(obj.fuel_type, obj.fuel_type.capitalize()))
        if obj.transmission:
            parts.append(TRANSMISSION_LABELS_ES.get(obj.transmission, obj.transmission.capitalize()))
        if obj.province:
            parts.append(obj.province)
        if obj.min_price is not None and obj.max_price is not None:
            parts.append(f"Entre {_fmt_es_int(obj.min_price)} € y {_fmt_es_int(obj.max_price)} €")
        elif obj.max_price is not None:
            parts.append(f"Hasta {_fmt_es_int(obj.max_price)} €")
        elif obj.min_price is not None:
            parts.append(f"Desde {_fmt_es_int(obj.min_price)} €")
        if obj.min_year is not None:
            parts.append(f"Desde el año {obj.min_year}")
        if obj.max_mileage is not None:
            parts.append(f"Máx. {_fmt_es_int(obj.max_mileage)} km")
        if obj.query_text:
            parts.append(f"«{obj.query_text}»")
        return " · ".join(parts) if parts else "Todo el catálogo disponible"

    def get_catalog_url(self, obj: SavedSearchAlert) -> str:
        params: dict[str, str] = {}
        if obj.category_slug:
            params["category"] = obj.category_slug
        if obj.brand_slug:
            params["brand"] = obj.brand_slug
        if obj.fuel_type:
            params["fuel_type"] = obj.fuel_type
        if obj.transmission:
            params["transmission"] = obj.transmission
        if obj.province:
            params["province"] = obj.province
        if obj.min_price is not None:
            params["min_price"] = str(obj.min_price)
        if obj.max_price is not None:
            params["max_price"] = str(obj.max_price)
        if obj.min_year is not None:
            params["min_year"] = str(obj.min_year)
        if obj.max_mileage is not None:
            params["max_mileage"] = str(obj.max_mileage)
        if obj.query_text:
            params["q"] = obj.query_text
        return f"/catalogo?{urlencode(params)}" if params else "/catalogo"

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
