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

    def _get_eval_cache(self) -> dict[str, object]:
        cached = self.context.get("_alert_eval_cache")
        if cached is not None:
            return cached

        from django.core.cache import cache

        from apps.catalog.models import get_catalog_cache_epoch

        epoch = get_catalog_cache_epoch()
        shared_key = f"vertice:alert_eval_snapshot:v1:e{epoch}"
        shared_snapshot = cache.get(shared_key)
        if shared_snapshot is not None:
            self.context["_alert_eval_cache"] = shared_snapshot
            return shared_snapshot

        eval_cache = {
            "categories": dict(VehicleCategory.objects.values_list("slug", "name")),
            "brands": dict(Brand.objects.values_list("slug", "name")),
            "published": list(
                VehicleListing.objects.filter(status="published")
                .order_by("price_eur", "-published_at")
                .values(
                    "title",
                    "slug",
                    "price_eur",
                    "year",
                    "mileage_km",
                    "category__slug",
                    "brand__slug",
                    "fuel_type",
                    "transmission",
                    "province",
                    "model_name",
                    "city",
                )
            ),
        }
        cache.set(shared_key, eval_cache, timeout=60)
        self.context["_alert_eval_cache"] = eval_cache
        return eval_cache

    def _match_rows(self, obj: SavedSearchAlert) -> list[dict]:
        memo: dict[int, list[dict]] = self.context.setdefault("_alert_match_memo", {})  # type: ignore[assignment]
        if obj.pk is not None and obj.pk in memo:
            return memo[obj.pk]
        rows: list[dict] = self._get_eval_cache()["published"]  # type: ignore[assignment]
        q_norm = obj.query_text.strip().lower() if obj.query_text else ""
        prov_norm = obj.province.strip().lower() if obj.province else ""
        matched: list[dict] = []
        for row in rows:
            if obj.category_slug and row["category__slug"] != obj.category_slug:
                continue
            if obj.brand_slug and row["brand__slug"] != obj.brand_slug:
                continue
            if obj.fuel_type and row["fuel_type"] != obj.fuel_type:
                continue
            if obj.transmission and row["transmission"] != obj.transmission:
                continue
            if prov_norm and str(row["province"] or "").strip().lower() != prov_norm:
                continue
            if obj.min_price is not None and int(row["price_eur"]) < obj.min_price:
                continue
            if obj.max_price is not None and int(row["price_eur"]) > obj.max_price:
                continue
            if obj.min_year is not None and int(row["year"]) < obj.min_year:
                continue
            if obj.max_mileage is not None and int(row["mileage_km"]) > obj.max_mileage:
                continue
            if q_norm:
                haystack = f"{row['title']} {row['model_name']} {row['city']}".lower()
                if q_norm not in haystack:
                    continue
            matched.append(row)
        if obj.pk is not None:
            memo[obj.pk] = matched
        return matched

    def get_live_matches_count(self, obj: SavedSearchAlert) -> int:
        return len(self._match_rows(obj))

    def get_best_match(self, obj: SavedSearchAlert) -> dict[str, int | str] | None:
        matched = self._match_rows(obj)
        if not matched:
            return None
        top = matched[0]
        return {
            "title": str(top["title"]),
            "slug": str(top["slug"]),
            "price_eur": int(top["price_eur"]),
            "year": int(top["year"]),
        }

    def get_criteria_summary_es(self, obj: SavedSearchAlert) -> str:
        eval_cache = self._get_eval_cache()
        cats: dict[str, str] = eval_cache["categories"]  # type: ignore[assignment]
        brands: dict[str, str] = eval_cache["brands"]  # type: ignore[assignment]
        parts: list[str] = []
        if obj.category_slug:
            cat = cats.get(obj.category_slug)
            parts.append(cat or obj.category_slug.capitalize())
        if obj.brand_slug:
            br = brands.get(obj.brand_slug)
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
