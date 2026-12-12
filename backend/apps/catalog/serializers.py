"""Serializadores del catálogo, fichas detalladas, atributos dinámicos y contactos seguros."""
from __future__ import annotations

from typing import Any

from django.utils.text import slugify
from rest_framework import serializers

from apps.catalog.models import (
    Brand,
    DynamicAttributeDefinition,
    ListingAbuseReport,
    ListingImage,
    ListingPriceHistory,
    SellerContactRequest,
    VehicleCategory,
    VehicleListing,
    VehicleModel,
    ViewingAppointment,
)
from apps.catalog.services import get_allowed_listing_actions, validate_dynamic_attributes_for_category
from apps.platform_config.services import get_published_section

FIELD_TYPE_LABELS_ES: dict[str, str] = {
    "text": "Texto corto",
    "number": "Valor numérico",
    "select": "Lista de opciones",
    "boolean": "Sí / No",
}

REPORT_STATUS_LABELS_ES: dict[str, str] = {
    "open": "Pendiente de revisión",
    "upheld": "Confirmado y aplicado",
    "dismissed": "Desestimado",
}


def _build_unique_slug(model_cls, base_text: str, *, field_name: str = "slug", sep: str = "-", extra_filters: dict | None = None) -> str:
    raw = slugify(base_text or "").replace("-", sep).strip(sep)[:42] or "elemento"
    filters = dict(extra_filters or {})
    candidate = raw
    counter = 2
    while model_cls.objects.filter(**filters, **{field_name: candidate}).exists():
        candidate = f"{raw}{sep}{counter}"
        counter += 1
    return candidate


def _reject_unsafe_schema_text(value: str, field_label: str) -> str:
    import re
    import unicodedata

    cleaned = str(value or "").strip()
    compact = re.sub(r"[\s\x00-\x1f\x7f]+", "", unicodedata.normalize("NFKC", cleaned)).lower()
    forbidden_tokens = ("<script", "</script", "<iframe", "<object", "<embed", "javascript:", "vbscript:", "data:text/html", "onerror=", "onload=")
    if "<" in cleaned or ">" in cleaned or any(tok in compact for tok in forbidden_tokens):
        raise serializers.ValidationError(f"El campo {field_label} no admite etiquetas HTML ni código ejecutable.")
    return cleaned


class VehicleCategorySerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)

    class Meta:
        model = VehicleCategory
        fields = ["id", "slug", "name", "singular_name", "description", "is_active", "display_order"]

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        for fname, flabel in (("name", "nombre"), ("singular_name", "nombre en singular"), ("description", "descripción")):
            if fname in attrs:
                attrs[fname] = _reject_unsafe_schema_text(attrs[fname], flabel)
        if not attrs.get("slug") and self.instance is None:
            attrs["slug"] = _build_unique_slug(VehicleCategory, str(attrs.get("name", "")))
        return attrs


class BrandSerializer(serializers.ModelSerializer):
    slug = serializers.SlugField(required=False, allow_blank=True)
    category_slugs = serializers.SlugRelatedField(
        source="categories",
        many=True,
        read_only=True,
        slug_field="slug",
    )
    published_listings_count = serializers.SerializerMethodField()

    class Meta:
        model = Brand
        fields = [
            "id",
            "slug",
            "name",
            "country_origin",
            "category_slugs",
            "is_active",
            "published_listings_count",
        ]

    def get_published_listings_count(self, obj: Brand) -> int:
        pub_map = self.context.get("published_by_brand")
        if isinstance(pub_map, dict):
            return int(pub_map.get(obj.pk, 0))
        annotated = getattr(obj, "published_listings_count", None)
        if annotated is not None:
            return int(annotated)
        return int(VehicleListing.objects.filter(brand=obj, status="published").count())

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        for fname, flabel in (("name", "nombre de marca"), ("country_origin", "país de origen")):
            if fname in attrs:
                attrs[fname] = _reject_unsafe_schema_text(attrs[fname], flabel)
        if not attrs.get("slug") and self.instance is None:
            attrs["slug"] = _build_unique_slug(Brand, str(attrs.get("name", "")))
        return attrs


class VehicleModelSerializer(serializers.ModelSerializer):
    brand_slug = serializers.CharField(source="brand.slug", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)

    class Meta:
        model = VehicleModel
        fields = ["id", "slug", "name", "brand_slug", "category_slug", "default_body_style", "is_active"]


class DynamicAttributeDefinitionSerializer(serializers.ModelSerializer):
    category_slug = serializers.SlugRelatedField(
        source="category",
        slug_field="slug",
        queryset=VehicleCategory.objects.all(),
    )
    category_name = serializers.CharField(source="category.name", read_only=True)
    key = serializers.SlugField(required=False, allow_blank=True)
    field_type_label = serializers.SerializerMethodField()

    class Meta:
        model = DynamicAttributeDefinition
        validators = []
        fields = [
            "id",
            "category_slug",
            "category_name",
            "key",
            "label",
            "field_type",
            "field_type_label",
            "unit",
            "options",
            "is_required",
            "is_filterable",
            "min_value",
            "max_value",
            "display_order",
            "is_active",
        ]

    def get_field_type_label(self, obj: DynamicAttributeDefinition) -> str:
        return FIELD_TYPE_LABELS_ES.get(obj.field_type, "Texto corto")

    def validate(self, attrs: dict[str, Any]) -> dict[str, Any]:
        if "label" in attrs:
            attrs["label"] = _reject_unsafe_schema_text(attrs["label"], "nombre visible")
        if "unit" in attrs:
            attrs["unit"] = _reject_unsafe_schema_text(attrs["unit"], "unidad")
        if "options" in attrs and isinstance(attrs["options"], list):
            attrs["options"] = [_reject_unsafe_schema_text(str(opt), "opción") for opt in attrs["options"]]
        category = attrs.get("category") or getattr(self.instance, "category", None)
        if not attrs.get("key") and self.instance is None:
            attrs["key"] = _build_unique_slug(
                DynamicAttributeDefinition,
                str(attrs.get("label", "")),
                field_name="key",
                sep="_",
                extra_filters={"category": category} if category is not None else None,
            )
        elif attrs.get("key") and category is not None:
            qs = DynamicAttributeDefinition.objects.filter(category=category, key=attrs["key"])
            if self.instance is not None:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({"label": "Ya existe una característica equivalente en esta categoría."})
        return attrs


class ListingImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ListingImage
        fields = ["id", "image_url", "alt_text", "width", "height", "display_order"]


class ListingPriceHistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ListingPriceHistory
        fields = ["previous_price_eur", "new_price_eur", "created_at"]


def build_bulk_seller_stats_cache(listings: list[VehicleListing]) -> dict[int, dict[str, Any]]:
    """Precalcula en bloque O(1) SQL las estadísticas públicas de todos los propietarios de un listado."""
    from django.db.models import Count
    from django.utils import timezone

    owners_by_id: dict[int, Any] = {}
    for item in listings:
        owner = getattr(item, "owner", None)
        uid = getattr(owner, "pk", None)
        if uid is not None and uid not in owners_by_id:
            owners_by_id[uid] = owner

    if not owners_by_id:
        return {}

    owner_ids = list(owners_by_id.keys())
    counts_by_owner: dict[int, dict[str, int]] = {uid: {"published": 0, "sold": 0} for uid in owner_ids}
    for row in (
        VehicleListing.objects.filter(owner_id__in=owner_ids, status__in=["published", "sold"])
        .values("owner_id", "status")
        .annotate(cnt=Count("id"))
    ):
        counts_by_owner[int(row["owner_id"])][str(row["status"])] = int(row["cnt"])

    inquiries_by_owner: dict[int, list[tuple[str, Any, Any]]] = {uid: [] for uid in owner_ids}
    for owner_id, st, c_at, r_at in SellerContactRequest.objects.filter(
        listing__owner_id__in=owner_ids
    ).values_list("listing__owner_id", "status", "created_at", "replied_at"):
        inquiries_by_owner[int(owner_id)].append((st, c_at, r_at))

    now = timezone.now()
    out: dict[int, dict[str, Any]] = {}
    for uid, user in owners_by_id.items():
        pub_cnt = counts_by_owner[uid]["published"]
        sold_cnt = counts_by_owner[uid]["sold"]
        inquiries = inquiries_by_owner[uid]
        total_inq = len(inquiries)
        if total_inq > 0:
            answered = [row for row in inquiries if row[0] == "answered"]
            rate_pct: int | None = int(round((len(answered) * 100) / total_inq))
            deltas_min: list[float] = []
            for _st, c_at, r_at in answered:
                if c_at and r_at and r_at >= c_at:
                    deltas_min.append((r_at - c_at).total_seconds() / 60.0)
            avg_min = (sum(deltas_min) / len(deltas_min)) if deltas_min else None
            if rate_pct >= 80 and avg_min is not None and avg_min <= 180:
                badge_es = "Respuesta ágil verificada"
            elif rate_pct >= 70:
                badge_es = "Alta tasa de respuesta"
            else:
                badge_es = "Anunciante activo en plataforma"
        else:
            rate_pct = None
            badge_es = (
                "Cuenta verificada en plataforma"
                if getattr(user, "email_verified", False)
                else "Anunciante registrado en plataforma"
            )
        created = getattr(user, "created_at", None) or now
        out[uid] = {
            "member_since_year": int(created.year),
            "published_listings_count": int(pub_cnt),
            "sold_listings_count": int(sold_cnt),
            "response_rate_pct": rate_pct,
            "response_badge_es": badge_es,
        }
    return out


class PublicSellerSummarySerializer(serializers.Serializer):
    display_name = serializers.SerializerMethodField()
    seller_type = serializers.CharField()
    city = serializers.CharField()
    member_since_year = serializers.SerializerMethodField()
    published_listings_count = serializers.SerializerMethodField()
    sold_listings_count = serializers.SerializerMethodField()
    response_rate_pct = serializers.SerializerMethodField()
    response_badge_es = serializers.SerializerMethodField()

    def _get_stats(self, user) -> dict[str, Any]:
        cache_map = self.context.setdefault("_seller_stats_cache", {})
        uid = getattr(user, "pk", None)
        if uid is not None and uid in cache_map:
            return cache_map[uid]

        from django.core.cache import cache
        from django.db.models import Count, Q
        from django.utils import timezone

        from apps.catalog.models import get_catalog_cache_epoch

        epoch_cache_key: str | None = None
        if uid is not None:
            epoch_cache_key = f"vertice:seller_pub_stats:v1:e{get_catalog_cache_epoch()}:u{uid}"
            cached_stats = cache.get(epoch_cache_key)
            if cached_stats is not None:
                cache_map[uid] = cached_stats
                return cached_stats

        if uid:
            counts = VehicleListing.objects.filter(owner_id=uid).aggregate(
                pub_cnt=Count("id", filter=Q(status="published")),
                sold_cnt=Count("id", filter=Q(status="sold")),
            )
            pub_cnt = int(counts["pub_cnt"] or 0)
            sold_cnt = int(counts["sold_cnt"] or 0)
        else:
            pub_cnt = 0
            sold_cnt = 0

        inquiries = (
            list(
                SellerContactRequest.objects.filter(listing__owner_id=uid).values_list(
                    "status", "created_at", "replied_at"
                )
            )
            if uid
            else []
        )
        total_inq = len(inquiries)
        if total_inq > 0:
            answered = [row for row in inquiries if row[0] == "answered"]
            rate_pct: int | None = int(round((len(answered) * 100) / total_inq))
            deltas_min: list[float] = []
            for _st, c_at, r_at in answered:
                if c_at and r_at and r_at >= c_at:
                    deltas_min.append((r_at - c_at).total_seconds() / 60.0)
            avg_min = (sum(deltas_min) / len(deltas_min)) if deltas_min else None
            if rate_pct >= 80 and avg_min is not None and avg_min <= 180:
                badge_es = "Respuesta ágil verificada"
            elif rate_pct >= 70:
                badge_es = "Alta tasa de respuesta"
            else:
                badge_es = "Anunciante activo en plataforma"
        else:
            rate_pct = None
            badge_es = (
                "Cuenta verificada en plataforma"
                if getattr(user, "email_verified", False)
                else "Anunciante registrado en plataforma"
            )

        created = getattr(user, "created_at", None) or timezone.now()
        stats = {
            "member_since_year": int(created.year),
            "published_listings_count": int(pub_cnt),
            "sold_listings_count": int(sold_cnt),
            "response_rate_pct": rate_pct,
            "response_badge_es": badge_es,
        }
        if uid is not None:
            cache_map[uid] = stats
            if epoch_cache_key is not None:
                cache.set(epoch_cache_key, stats, timeout=60)
        return stats

    def get_display_name(self, user) -> str:
        if user.seller_type == "professional" and user.company_name:
            return user.company_name
        # Minimización de datos públicos: mostrar nombre y primera inicial de apellido
        parts = (user.full_name or "Vendedor").split()
        if len(parts) > 1:
            return f"{parts[0]} {parts[1][0]}."
        return parts[0]

    def get_member_since_year(self, user) -> int:
        return self._get_stats(user)["member_since_year"]

    def get_published_listings_count(self, user) -> int:
        return self._get_stats(user)["published_listings_count"]

    def get_sold_listings_count(self, user) -> int:
        return self._get_stats(user)["sold_listings_count"]

    def get_response_rate_pct(self, user) -> int | None:
        return self._get_stats(user)["response_rate_pct"]

    def get_response_badge_es(self, user) -> str:
        return self._get_stats(user)["response_badge_es"]


class VehicleListingListSerializer(serializers.ModelSerializer):
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    brand_name = serializers.CharField(source="brand.name", read_only=True)
    brand_slug = serializers.CharField(source="brand.slug", read_only=True)
    primary_image = serializers.SerializerMethodField()
    gallery_preview_urls = serializers.SerializerMethodField()
    image_count = serializers.SerializerMethodField()
    version_label = serializers.SerializerMethodField()
    condition_label = serializers.SerializerMethodField()
    equipment_preview = serializers.SerializerMethodField()
    equipment_list = serializers.SerializerMethodField()
    consumption_label_es = serializers.SerializerMethodField()
    distance_km_from_origin = serializers.SerializerMethodField()
    is_favorited = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    allowed_actions = serializers.SerializerMethodField()
    environmental_badge = serializers.SerializerMethodField()
    monthly_from_eur = serializers.SerializerMethodField()
    price_indicator = serializers.SerializerMethodField()
    location_label_es = serializers.SerializerMethodField()

    class Meta:
        model = VehicleListing
        fields = [
            "public_id",
            "slug",
            "title",
            "category_slug",
            "category_name",
            "brand_name",
            "brand_slug",
            "model_name",
            "version_label",
            "condition_label",
            "year",
            "price_eur",
            "monthly_from_eur",
            "price_indicator",
            "mileage_km",
            "power_cv",
            "fuel_type",
            "transmission",
            "consumption_label_es",
            "province",
            "city",
            "location_label_es",
            "distance_km_from_origin",
            "commercial_tags",
            "equipment_preview",
            "equipment_list",
            "dynamic_attributes",
            "environmental_badge",
            "primary_image",
            "gallery_preview_urls",
            "image_count",
            "is_featured",
            "status",
            "status_label",
            "allowed_actions",
            "is_favorited",
            "published_at",
        ]

    def get_primary_image(self, obj: VehicleListing) -> str:
        imgs = list(obj.images.all())
        if imgs:
            return imgs[0].image_url
        return obj.cover_image_url or "/media/vehicles/porsche-911-gt.jpg"

    def get_gallery_preview_urls(self, obj: VehicleListing) -> list[str]:
        cached = getattr(obj, "_tier56_gallery_preview_urls", None)
        if cached is not None:
            return cached
        imgs = [img.image_url for img in obj.images.all() if img.image_url]
        cover = obj.cover_image_url or "/media/vehicles/porsche-911-gt.jpg"
        ordered: list[str] = []
        for u in [cover, *imgs]:
            if u and u not in ordered:
                ordered.append(u)
        res = ordered[:5]
        obj._tier56_gallery_preview_urls = res
        return res

    def get_image_count(self, obj: VehicleListing) -> int:
        return len(self.get_gallery_preview_urls(obj))

    def get_version_label(self, obj: VehicleListing) -> str:
        dyn = obj.dynamic_attributes if isinstance(obj.dynamic_attributes, dict) else {}
        explicit = str(dyn.get("version") or "").strip()
        if explicit:
            return explicit
        prefix = f"{obj.brand.name} {obj.model_name}".strip()
        if obj.title and obj.title.lower().startswith(prefix.lower()):
            rest = obj.title[len(prefix) :].strip(" -·")
            if rest:
                return rest
        body = str(dyn.get("carroceria") or dyn.get("tipo_moto") or "").strip()
        return f"{body} · {obj.power_cv} CV".strip(" ·")

    def get_condition_label(self, obj: VehicleListing) -> str:
        if obj.status == "sold":
            return "Vendido"
        dyn = obj.dynamic_attributes if isinstance(obj.dynamic_attributes, dict) else {}
        explicit = str(dyn.get("estado_vehiculo") or "").strip()
        if explicit:
            return explicit
        if obj.mileage_km <= 8000 and obj.year >= 2024:
            return "Reestreno"
        if obj.mileage_km <= 35000:
            return "Seminuevo"
        return "Disponible"

    def get_equipment_list(self, obj: VehicleListing) -> list[str]:
        cached = getattr(obj, "_tier56_equipment_list", None)
        if cached is not None:
            return cached
        from apps.catalog.calculators import extract_listing_equipment_list

        res = extract_listing_equipment_list(obj)
        obj._tier56_equipment_list = res
        return res

    def get_equipment_preview(self, obj: VehicleListing) -> list[str]:
        return self.get_equipment_list(obj)[:3]

    def get_consumption_label_es(self, obj: VehicleListing) -> str:
        from apps.catalog.calculators import compute_consumption_label_es

        return compute_consumption_label_es(obj)

    def get_distance_km_from_origin(self, obj: VehicleListing) -> int | None:
        origin_city = str(self.context.get("origin_city") or "").strip()
        if not origin_city:
            return None
        from apps.catalog.calculators import compute_city_distance_km

        return compute_city_distance_km(origin_city, obj.city, obj.province)

    def get_is_favorited(self, obj: VehicleListing) -> bool:
        fav_ids: set[int] = self.context.get("favorited_ids", set())
        return obj.pk in fav_ids

    def get_allowed_actions(self, obj: VehicleListing) -> list[str]:
        req = self.context.get("request")
        actor = req.user if req is not None else None
        return get_allowed_listing_actions(obj, actor)

    def get_environmental_badge(self, obj: VehicleListing) -> dict[str, str]:
        from apps.catalog.calculators import compute_dgt_environmental_badge

        return compute_dgt_environmental_badge(
            category_slug=obj.category.slug,
            fuel_type=obj.fuel_type,
            year=obj.year,
        )

    def get_monthly_from_eur(self, obj: VehicleListing) -> int:
        from apps.catalog.calculators import compute_quick_monthly_from_eur

        regional_cfg = self.context.get("_regional_cfg")
        if regional_cfg is None:
            regional_cfg = get_published_section("regional")
            self.context["_regional_cfg"] = regional_cfg
        return compute_quick_monthly_from_eur(obj.price_eur, regional_cfg)

    def get_location_label_es(self, obj: VehicleListing) -> str:
        city = (obj.city or "").strip()
        prov = (obj.province or "").strip()
        if city and prov and city.lower() != prov.lower():
            return f"{city} ({prov})"
        return city or prov or "España"

    def get_price_indicator(self, obj: VehicleListing) -> dict[str, Any]:
        from apps.catalog.calculators import compute_market_price_indicator

        return compute_market_price_indicator(
            category_slug=obj.category.slug,
            power_cv=obj.power_cv,
            year=obj.year,
            mileage_km=obj.mileage_km,
            fuel_type=obj.fuel_type,
            transmission=obj.transmission,
            price_eur=obj.price_eur,
        )


class VehicleListingDetailSerializer(VehicleListingListSerializer):
    images = ListingImageSerializer(many=True, read_only=True)
    price_history = ListingPriceHistorySerializer(many=True, read_only=True)
    price_evolution_summary = serializers.SerializerMethodField()
    seller = PublicSellerSummarySerializer(source="owner", read_only=True)
    is_owner = serializers.SerializerMethodField()
    viewer_has_inquired = serializers.SerializerMethodField()
    moderation_notes = serializers.SerializerMethodField()

    class Meta(VehicleListingListSerializer.Meta):
        fields = VehicleListingListSerializer.Meta.fields + [
            "color",
            "description",
            "images",
            "price_history",
            "price_evolution_summary",
            "seller",
            "is_owner",
            "viewer_has_inquired",
            "moderation_notes",
            "created_at",
            "updated_at",
        ]

    def get_price_evolution_summary(self, obj: VehicleListing) -> dict[str, Any]:
        from apps.catalog.calculators import compute_price_evolution_summary

        return compute_price_evolution_summary(
            current_price_eur=obj.price_eur,
            history_entries=list(obj.price_history.all()),
        )

    def get_is_owner(self, obj: VehicleListing) -> bool:
        req = self.context.get("request")
        return bool(req and req.user.is_authenticated and req.user.pk == obj.owner_id)

    def get_viewer_has_inquired(self, obj: VehicleListing) -> bool:
        if not self.context.get("include_viewer_inquiry"):
            return False
        req = self.context.get("request")
        return bool(req and SellerContactRequest.user_has_inquired(listing=obj, user=req.user))

    def get_moderation_notes(self, obj: VehicleListing) -> str:
        # Las notas internas de moderación solo se muestran al propietario o a moderadores/admins
        req = self.context.get("request")
        if req and req.user.is_authenticated:
            if req.user.pk == obj.owner_id or req.user.has_platform_perm("moderation.review_listings"):
                return obj.moderation_notes
        return ""


class VehicleListingWriteSerializer(serializers.Serializer):
    PROTECTED_FIELDS = {"status", "is_featured", "owner", "moderation_notes", "public_id", "published_at"}

    category_slug = serializers.SlugField(required=False, allow_blank=True)
    brand_slug = serializers.SlugField(required=False, allow_blank=True)
    category_name = serializers.CharField(required=False, allow_blank=True, max_length=80)
    brand_name = serializers.CharField(required=False, allow_blank=True, max_length=96)
    model_name = serializers.CharField(max_length=96)
    title = serializers.CharField(max_length=160, required=False, allow_blank=True, default="")
    year = serializers.IntegerField(min_value=1950, max_value=2028)
    price_eur = serializers.IntegerField(min_value=250, max_value=5_000_000)
    mileage_km = serializers.IntegerField(min_value=0, max_value=1_500_000)
    power_cv = serializers.IntegerField(min_value=5, max_value=2500)
    fuel_type = serializers.CharField(max_length=32)
    transmission = serializers.CharField(max_length=32)
    color = serializers.CharField(max_length=48, required=False, allow_blank=True, default="")
    province = serializers.CharField(max_length=64)
    city = serializers.CharField(max_length=80)
    description = serializers.CharField(max_length=6000)
    commercial_tags = serializers.ListField(
        child=serializers.CharField(max_length=64),
        required=False,
        default=list,
    )
    dynamic_attributes = serializers.DictField(required=False, default=dict)

    def validate(self, attrs):
        raw = getattr(self, "initial_data", {}) or {}
        request = self.context.get("request")
        is_mod = bool(
            request and request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        )
        forbidden_used = self.PROTECTED_FIELDS.intersection(raw.keys())
        if forbidden_used and not is_mod:
            raise serializers.ValidationError(
                {"security": f"No está autorizado para asignar campos protegidos: {', '.join(sorted(forbidden_used))}."}
            )

        category_name = str(attrs.pop("category_name", "") or "").strip()
        brand_name = str(attrs.pop("brand_name", "") or "").strip()
        category_slug = str(attrs.pop("category_slug", "") or "").strip()
        brand_slug = str(attrs.pop("brand_slug", "") or "").strip()

        category = None
        if category_name:
            category = VehicleCategory.objects.filter(name__iexact=category_name).first()
            if category is not None and not category.is_active:
                if not is_mod:
                    raise serializers.ValidationError({"category_name": "Categoría de vehículo no disponible."})
                category.is_active = True
                category.save(update_fields=["is_active"])
            if category is None:
                if not is_mod:
                    raise serializers.ValidationError({"category_name": "Categoría de vehículo no disponible."})
                base_slug = slugify(category_name)[:40] or "categoria"
                candidate = base_slug
                suffix = 2
                while VehicleCategory.objects.filter(slug=candidate).exists():
                    candidate = f"{base_slug}-{suffix}"[:48]
                    suffix += 1
                category = VehicleCategory.objects.create(
                    slug=candidate,
                    name=category_name[:80],
                    singular_name=category_name[:80],
                    description="",
                    display_order=99,
                    is_active=True,
                )
        elif category_slug:
            category = VehicleCategory.objects.filter(slug=category_slug, is_active=True).first()
        if category is None:
            raise serializers.ValidationError({"category_name": "Indica una categoría de vehículo válida."})

        brand = None
        if brand_name:
            brand = Brand.objects.filter(name__iexact=brand_name).first()
            if brand is not None and not brand.is_active:
                if not is_mod:
                    raise serializers.ValidationError({"brand_name": "Marca no disponible en el catálogo."})
                brand.is_active = True
                brand.save(update_fields=["is_active"])
            if brand is None:
                if not is_mod:
                    raise serializers.ValidationError({"brand_name": "Marca no disponible en el catálogo."})
                base_slug = slugify(brand_name)[:56] or "marca"
                candidate = base_slug
                suffix = 2
                while Brand.objects.filter(slug=candidate).exists():
                    candidate = f"{base_slug}-{suffix}"[:64]
                    suffix += 1
                brand = Brand.objects.create(
                    slug=candidate,
                    name=brand_name[:96],
                    country_origin="",
                    is_active=True,
                )
        elif brand_slug:
            brand = Brand.objects.filter(slug=brand_slug, is_active=True).first()
        if brand is None:
            raise serializers.ValidationError({"brand_name": "Indica una marca válida."})
        if category is not None and not brand.categories.filter(pk=category.pk).exists():
            brand.categories.add(category)

        if not (attrs.get("title") or "").strip():
            attrs["title"] = f"{brand.name} {attrs['model_name'].strip()} ({attrs['year']})"[:160]

        cat_cfg = get_published_section("catalog_schema")
        attrs["fuel_type"] = str(attrs["fuel_type"]).strip()[:32]
        attrs["transmission"] = str(attrs["transmission"]).strip()[:32]

        forms_cfg = get_published_section("forms_workflows")
        min_desc = int(forms_cfg.get("listing_min_description_chars", 40))
        if len(attrs["description"].strip()) < min_desc:
            raise serializers.ValidationError(
                {"description": f"La descripción debe tener al menos {min_desc} caracteres."}
            )

        for field_name in ("title", "description", "model_name", "city", "province"):
            txt = attrs.get(field_name, "")
            if "<script" in txt.lower() or "javascript:" in txt.lower():
                raise serializers.ValidationError({field_name: "Contenido ejecutable no permitido."})

        allowed_tags = set(cat_cfg.get("commercial_tags", []))
        attrs["commercial_tags"] = [t for t in attrs.get("commercial_tags", []) if t in allowed_tags][:6]
        attrs["dynamic_attributes"] = validate_dynamic_attributes_for_category(
            category,
            attrs.get("dynamic_attributes", {}),
            enforce_required=bool(self.context.get("enforce_required_dynamic_attrs", True)),
        )
        attrs["category_obj"] = category
        attrs["brand_obj"] = brand
        return attrs


class SellerContactRequestCreateSerializer(serializers.Serializer):
    sender_name = serializers.CharField(max_length=120)
    sender_email = serializers.EmailField()
    sender_phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    topic = serializers.CharField(max_length=120, required=False, default="Solicitud de información general")
    message = serializers.CharField(min_length=12, max_length=2000)

    def validate(self, attrs):
        forms_cfg = get_published_section("forms_workflows")
        if forms_cfg.get("contact_require_phone", False) and not attrs.get("sender_phone", "").strip():
            raise serializers.ValidationError({"sender_phone": "El teléfono de contacto es obligatorio."})
        max_len = int(forms_cfg.get("contact_max_message_chars", 1200))
        if len(attrs["message"]) > max_len:
            raise serializers.ValidationError({"message": f"El mensaje no puede superar {max_len} caracteres."})
        if "<script" in attrs["message"].lower() or "javascript:" in attrs["message"].lower():
            raise serializers.ValidationError({"message": "Contenido no permitido."})
        return attrs


class SellerContactRequestReadSerializer(serializers.ModelSerializer):
    listing_title = serializers.CharField(source="listing.title", read_only=True)
    listing_slug = serializers.CharField(source="listing.slug", read_only=True)
    listing_public_id = serializers.SerializerMethodField()
    listing_status = serializers.SerializerMethodField()
    status_label = serializers.SerializerMethodField()
    admin_status_label = serializers.SerializerMethodField()
    is_deleted = serializers.SerializerMethodField()

    class Meta:
        model = SellerContactRequest
        fields = [
            "id",
            "listing_title",
            "listing_slug",
            "listing_public_id",
            "listing_status",
            "sender_name",
            "sender_email",
            "sender_phone",
            "topic",
            "message",
            "reply_message",
            "replied_at",
            "status",
            "status_label",
            "admin_status_label",
            "created_at",
            "deleted_at",
            "is_deleted",
        ]

    def get_listing_public_id(self, obj: SellerContactRequest) -> str:
        return str(obj.listing.public_id)

    def get_listing_status(self, obj: SellerContactRequest) -> str:
        return obj.listing.status

    def get_status_label(self, obj: SellerContactRequest) -> str:
        if obj.status == "answered" or obj.reply_message:
            return "Respondida por el vendedor"
        if obj.status == "archived":
            return "Archivada"
        return "Enviada — pendiente de respuesta"

    def get_is_deleted(self, obj: SellerContactRequest) -> bool:
        return obj.deleted_at is not None

    def get_admin_status_label(self, obj: SellerContactRequest) -> str:
        if obj.status == "answered" or obj.reply_message:
            return "Respondida"
        if obj.status == "archived":
            return "Archivada"
        if obj.status == "read":
            return "Leída"
        return "Nueva"


class ViewingAppointmentCreateSerializer(serializers.Serializer):
    appointment_kind = serializers.ChoiceField(
        choices=[c[0] for c in ViewingAppointment.KIND_CHOICES],
        default="visita_presencial",
    )
    scheduled_for = serializers.DateTimeField()
    requester_name = serializers.CharField(max_length=120)
    requester_email = serializers.EmailField()
    requester_phone = serializers.CharField(max_length=32, required=False, allow_blank=True, default="")
    notes = serializers.CharField(max_length=800, required=False, allow_blank=True, default="")

    def validate_notes(self, value: str) -> str:
        if "<script" in value.lower() or "javascript:" in value.lower():
            raise serializers.ValidationError("Contenido no permitido.")
        return value


class ViewingAppointmentReadSerializer(serializers.ModelSerializer):
    listing_title = serializers.CharField(source="listing.title", read_only=True)
    listing_slug = serializers.CharField(source="listing.slug", read_only=True)

    class Meta:
        model = ViewingAppointment
        fields = [
            "public_id",
            "listing_title",
            "listing_slug",
            "appointment_kind",
            "scheduled_for",
            "requester_name",
            "requester_email",
            "requester_phone",
            "notes",
            "seller_response",
            "status",
            "created_at",
            "updated_at",
        ]


class ListingAbuseReportCreateSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(choices=[c[0] for c in ListingAbuseReport.REASON_CHOICES])
    details = serializers.CharField(min_length=10, max_length=1200)

    def validate_details(self, value: str) -> str:
        if "<script" in value.lower() or "javascript:" in value.lower():
            raise serializers.ValidationError("Contenido no permitido.")
        return value


class ListingAbuseReportReadSerializer(serializers.ModelSerializer):
    HIGH_SEVERITY_REASONS = {"suplantacion", "kilometraje_manipulado", "precio_enganoso"}

    listing_title = serializers.CharField(source="listing.title", read_only=True)
    listing_slug = serializers.CharField(source="listing.slug", read_only=True)
    listing_status = serializers.CharField(source="listing.status", read_only=True)
    listing_status_label = serializers.CharField(source="listing.get_status_display", read_only=True)
    reason_label = serializers.CharField(source="get_reason_display", read_only=True)
    status_label = serializers.SerializerMethodField()
    reporter_identifier = serializers.SerializerMethodField()
    severity_tier = serializers.SerializerMethodField()
    severity_label_es = serializers.SerializerMethodField()
    open_reports_on_listing = serializers.SerializerMethodField()

    class Meta:
        model = ListingAbuseReport
        fields = [
            "public_id",
            "listing_title",
            "listing_slug",
            "listing_status",
            "listing_status_label",
            "reporter_identifier",
            "reason",
            "reason_label",
            "severity_tier",
            "severity_label_es",
            "open_reports_on_listing",
            "details",
            "status",
            "status_label",
            "resolution_notes",
            "resolved_at",
            "created_at",
        ]

    def get_status_label(self, obj: ListingAbuseReport) -> str:
        return REPORT_STATUS_LABELS_ES.get(obj.status, obj.get_status_display())

    def get_reporter_identifier(self, obj: ListingAbuseReport) -> str:
        if obj.reporter_user_id and obj.reporter_user:
            return obj.reporter_user.email
        return "visitante"

    def get_severity_tier(self, obj: ListingAbuseReport) -> str:
        return "high" if obj.reason in self.HIGH_SEVERITY_REASONS else "standard"

    def get_severity_label_es(self, obj: ListingAbuseReport) -> str:
        if obj.reason in self.HIGH_SEVERITY_REASONS:
            return "Prioridad alta"
        return "Revisión estándar"

    def get_open_reports_on_listing(self, obj: ListingAbuseReport) -> int:
        open_map = self.context.get("open_counts_by_listing")
        if isinstance(open_map, dict) and obj.listing_id is not None:
            return int(open_map.get(obj.listing_id, 0))
        if obj.listing_id is not None:
            return ListingAbuseReport.objects.filter(listing_id=obj.listing_id, status="open").count()
        return 0

