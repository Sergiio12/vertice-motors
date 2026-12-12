"""Vistas del catálogo público, portal del vendedor, favoritos, consultas y gestión administrativa."""
from __future__ import annotations

import csv
import io
from pathlib import Path
from typing import Any

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Avg, BooleanField, Count, Max, Min, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import make_permission_class
from apps.audit.idempotency import execute_with_idempotency
from apps.audit.services import record_audit_event
from apps.catalog.image_security import validate_and_store_listing_image
from apps.catalog.models import (
    Brand,
    DynamicAttributeDefinition,
    Favorite,
    ListingAbuseReport,
    ListingImage,
    ListingPriceHistory,
    SellerContactRequest,
    ValuationReviewRequest,
    VehicleCategory,
    VehicleListing,
    VehicleModel,
    ViewingAppointment,
)
from apps.catalog.serializers import (
    BrandSerializer,
    DynamicAttributeDefinitionSerializer,
    ListingAbuseReportCreateSerializer,
    ListingAbuseReportReadSerializer,
    ListingImageSerializer,
    SellerContactRequestCreateSerializer,
    SellerContactRequestReadSerializer,
    VehicleCategorySerializer,
    VehicleListingDetailSerializer,
    VehicleListingListSerializer,
    VehicleListingWriteSerializer,
    VehicleModelSerializer,
    ViewingAppointmentCreateSerializer,
    ViewingAppointmentReadSerializer,
)
from apps.catalog.services import apply_listing_transition, check_seller_listing_quota
from apps.platform_config.services import get_published_section
from vertice_config.pagination import SafePageNumberPagination
from vertice_config.throttles import AdminActionThrottle, ContactInquiryThrottle, MediaUploadThrottle


def _user_favorited_ids(request) -> set[int]:
    if request.user and request.user.is_authenticated:
        return set(Favorite.objects.filter(user=request.user).values_list("listing_id", flat=True))
    return set()


CATALOG_METADATA_CACHE_KEY = "vertice:catalog_metadata:v2"


def invalidate_catalog_metadata_cache() -> None:
    from django.core.cache import cache

    from apps.catalog.models import CATALOG_CACHE_KEYS, bump_catalog_cache_epoch

    cache.delete_many(CATALOG_CACHE_KEYS)
    bump_catalog_cache_epoch()


def build_public_catalog_metadata_payload() -> dict:
    """Metadatos del catálogo (categorías, marcas, modelos y atributos) servidos desde caché compartida."""
    from django.core.cache import cache

    cached = cache.get(CATALOG_METADATA_CACHE_KEY)
    if isinstance(cached, dict):
        return cached

    published_by_brand = {
        row["brand_id"]: int(row["cnt"])
        for row in VehicleListing.objects.filter(status="published")
        .values("brand_id")
        .annotate(cnt=Count("id"))
    }
    categories = VehicleCategory.objects.filter(is_active=True)
    brands = Brand.objects.filter(is_active=True).prefetch_related("categories")
    models_qs = VehicleModel.objects.filter(is_active=True).select_related("brand", "category")
    attrs = DynamicAttributeDefinition.objects.filter(is_active=True, category__is_active=True).select_related(
        "category"
    )
    payload = {
        "categories": VehicleCategorySerializer(categories, many=True).data,
        "brands": BrandSerializer(
            brands,
            many=True,
            context={"published_by_brand": published_by_brand},
        ).data,
        "models": VehicleModelSerializer(models_qs, many=True).data,
        "dynamicAttributes": DynamicAttributeDefinitionSerializer(attrs, many=True).data,
    }
    cache.set(CATALOG_METADATA_CACHE_KEY, payload, timeout=300)
    return payload


class CatalogMetadataView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(build_public_catalog_metadata_payload())


class PublicListingCollectionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        import hashlib

        from django.core.cache import cache

        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        mods = get_published_section("modules_features")
        if not mods.get("catalog_public", True):
            return Response(
                {"error": {"code": "catalog_disabled", "message": "El catálogo público está temporalmente desactivado."}},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        is_auth = bool(request.user and request.user.is_authenticated)
        canonical_q = (
            f"{request.get_host()}|"
            + "&".join(
                f"{k}={','.join(sorted(str(v) for v in vals))}"
                for k, vals in sorted(request.query_params.lists())
            )
        )
        q_digest = hashlib.sha256(canonical_q.encode("utf-8")).hexdigest()[:24]
        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        viewer = f"u{request.user.public_id}" if is_auth else "anon"
        list_cache_key = f"vertice:catalog_list:{viewer}:v1:e{epoch}:c{cfg_ver}:{q_digest}"
        cached_list = cache.get(list_cache_key)
        if cached_list is not None:
            return Response(cached_list)

        cat_cfg = get_published_section("catalog_schema")
        include_sold = str(request.query_params.get("include_sold", "")).lower() in ("1", "true")
        visible_statuses = ["published", "sold"] if (include_sold and cat_cfg.get("show_sold_in_catalog", True)) else ["published"]

        qs = (
            VehicleListing.objects.filter(status__in=visible_statuses, category__is_active=True)
            .select_related("category", "brand")
            .defer("description", "moderation_notes")
            .prefetch_related("images")
        )

        category_filter = str(request.query_params.get("category", "")).strip()
        if category_filter:
            qs = qs.filter(
                Q(category__slug__iexact=category_filter) | Q(category__name__icontains=category_filter)
            )

        brand_filter = str(request.query_params.get("brand", "")).strip()
        if brand_filter:
            qs = qs.filter(Q(brand__slug__iexact=brand_filter) | Q(brand__name__icontains=brand_filter))

        model_filter = str(request.query_params.get("model", "")).strip()
        if model_filter:
            qs = qs.filter(Q(vehicle_model__slug=model_filter) | Q(model_name__icontains=model_filter))

        q = str(request.query_params.get("q", "")).strip()
        if q:
            qs = qs.filter(
                Q(title__icontains=q)
                | Q(brand__name__icontains=q)
                | Q(model_name__icontains=q)
                | Q(city__icontains=q)
                | Q(province__icontains=q)
            )

        province = str(request.query_params.get("province", "")).strip()
        if province:
            qs = qs.filter(Q(province__iexact=province) | Q(city__icontains=province))

        fuel_type = str(request.query_params.get("fuel_type", "")).strip()
        if fuel_type:
            qs = qs.filter(fuel_type__icontains=fuel_type)

        transmission = str(request.query_params.get("transmission", "")).strip()
        if transmission:
            qs = qs.filter(transmission__icontains=transmission)

        body_style = str(request.query_params.get("body_style", "")).strip()
        if body_style:
            # Carrocería se filtra en base de datos; el segmento de moto admite coincidencia parcial.
            qs = qs.filter(
                Q(dynamic_attributes__carroceria__iexact=body_style)
                | Q(dynamic_attributes__tipo_moto__icontains=body_style)
            )

        vehicle_condition = str(request.query_params.get("vehicle_condition", "")).strip()
        if vehicle_condition:
            from apps.catalog.calculators import _norm_token

            cond_norm = _norm_token(vehicle_condition)
            cond_pks: list[int] = []
            for cand_id, dyn_map, cand_km, cand_yr in qs.values_list("id", "dynamic_attributes", "mileage_km", "year"):
                explicit_cond = _norm_token(str((dyn_map or {}).get("estado_vehiculo") or "")) if isinstance(dyn_map, dict) else ""
                if explicit_cond == cond_norm:
                    cond_pks.append(cand_id)
                elif not explicit_cond and cond_norm == "reestreno" and cand_km <= 8000 and cand_yr >= 2024:
                    cond_pks.append(cand_id)
                elif not explicit_cond and cond_norm == "seminuevo" and 8000 < cand_km <= 35000:
                    cond_pks.append(cand_id)
            qs = qs.filter(pk__in=cond_pks)

        equipment = str(request.query_params.get("equipment", "")).strip()
        if equipment:
            from apps.catalog.calculators import _norm_token

            eq_token = _norm_token(equipment)
            eq_pks: list[int] = []
            for cand_id, dyn_map, c_tags, desc_txt in qs.values_list(
                "id", "dynamic_attributes", "commercial_tags", "description"
            ):
                haystack_parts = [str(desc_txt or "")]
                if isinstance(c_tags, list):
                    haystack_parts.extend(str(x) for x in c_tags)
                if isinstance(dyn_map, dict):
                    for dv in dyn_map.values():
                        if isinstance(dv, list):
                            haystack_parts.extend(str(x) for x in dv)
                        else:
                            haystack_parts.append(str(dv))
                if eq_token in _norm_token(" ".join(haystack_parts)):
                    eq_pks.append(cand_id)
            qs = qs.filter(pk__in=eq_pks)

        if str(request.query_params.get("featured", "")).lower() in ("1", "true") and mods.get("featured_vehicles", True):
            qs = qs.filter(is_featured=True)

        for param, lookup in (
            ("min_price", "price_eur__gte"),
            ("max_price", "price_eur__lte"),
            ("min_year", "year__gte"),
            ("max_year", "year__lte"),
            ("max_mileage", "mileage_km__lte"),
            ("min_power", "power_cv__gte"),
            ("max_power", "power_cv__lte"),
        ):
            raw_val = request.query_params.get(param)
            if raw_val in (None, "") and param == "max_mileage":
                raw_val = request.query_params.get("max_km")
            if raw_val not in (None, ""):
                try:
                    qs = qs.filter(**{lookup: int(raw_val)})
                except ValueError:
                    pass

        raw_max_monthly = request.query_params.get("max_monthly_eur")
        if raw_max_monthly not in (None, ""):
            try:
                from apps.catalog.calculators import compute_max_price_for_quick_monthly_eur

                ceiling_eur = compute_max_price_for_quick_monthly_eur(int(raw_max_monthly))
                qs = qs.filter(price_eur__lte=ceiling_eur)
            except ValueError:
                pass

        raw_badge = str(
            request.query_params.get("environmental_badge")
            or request.query_params.get("dgt_badge")
            or ""
        ).strip()
        if raw_badge:
            from apps.catalog.calculators import build_dgt_badge_q

            badge_q = build_dgt_badge_q(raw_badge)
            if badge_q is not None:
                qs = qs.filter(badge_q)

        # Filtros combinables sobre atributos dinámicos configurables (`attr_<key>=valor`)
        for key, val in request.query_params.items():
            if key.startswith("attr_") and val:
                attr_key = key[5:]
                qs = qs.filter(**{f"dynamic_attributes__{attr_key}": val})

        # Filtro geodésico Haversine en servidor por ciudad de origen y radio en km
        origin_city = str(request.query_params.get("origin_city", "")).strip()
        raw_distance = request.query_params.get("distance_km")
        if origin_city and raw_distance not in (None, ""):
            try:
                max_dist_km = max(5, int(raw_distance))
                from apps.catalog.calculators import compute_city_distance_km

                matched_pks: list[int] = []
                for cand_id, cand_city, cand_prov in qs.values_list("id", "city", "province"):
                    dist = compute_city_distance_km(origin_city, cand_city, cand_prov)
                    if dist is not None and dist <= max_dist_km:
                        matched_pks.append(cand_id)
                qs = qs.filter(pk__in=matched_pks)
            except ValueError:
                pass

        sort_map = {
            "-published_at": ["-is_featured", "-published_at", "-created_at"],
            "price_asc": ["price_eur", "-published_at"],
            "price_desc": ["-price_eur", "-published_at"],
            "mileage_asc": ["mileage_km", "-published_at"],
            "year_desc": ["-year", "-published_at"],
            "power_desc": ["-power_cv", "-published_at"],
        }
        ordering_alias = {
            "-power_cv": "power_desc",
            "price_eur": "price_asc",
            "-price_eur": "price_desc",
            "mileage_km": "mileage_asc",
            "-year": "year_desc",
        }
        raw_ordering = str(request.query_params.get("ordering", "")).strip()
        requested_sort = str(
            request.query_params.get(
                "sort",
                ordering_alias.get(raw_ordering, cat_cfg.get("default_sort", "-published_at")),
            )
        )
        qs = qs.order_by(*sort_map.get(requested_sort, sort_map["-published_at"]))

        paginator = SafePageNumberPagination()
        try:
            custom_ps = int(request.query_params.get("page_size", 0) or 0)
        except ValueError:
            custom_ps = 0
        default_ps = int(cat_cfg.get("default_page_size", 12))
        paginator.page_size = min(50, max(1, custom_ps if custom_ps > 0 else default_ps))
        page = paginator.paginate_queryset(qs, request, view=self)
        ser = VehicleListingListSerializer(
            page,
            many=True,
            context={
                "request": request,
                "favorited_ids": _user_favorited_ids(request),
                "origin_city": origin_city,
            },
        )
        paginated_resp = paginator.get_paginated_response(ser.data)

        if str(request.query_params.get("include_facets", "")).lower() in ("1", "true"):
            from apps.catalog.calculators import compute_dgt_environmental_badge

            by_cat: dict[str, int] = {}
            by_fuel: dict[str, int] = {}
            by_trans: dict[str, int] = {}
            by_prov: dict[str, int] = {}
            min_eur: int | None = None
            max_eur: int | None = None
            total_sum_eur = 0
            total_sum_km = 0
            eco_zero_cnt = 0
            total_cnt = 0

            grouped = (
                qs.order_by()
                .values("category__slug", "fuel_type", "transmission", "province", "year")
                .annotate(
                    cnt=Count("id"),
                    min_p=Min("price_eur"),
                    max_p=Max("price_eur"),
                    sum_p=Sum("price_eur"),
                    sum_km=Sum("mileage_km"),
                )
            )
            for row in grouped:
                cnt = int(row["cnt"])
                total_cnt += cnt
                total_sum_eur += int(row["sum_p"] or 0)
                total_sum_km += int(row["sum_km"] or 0)
                c_slug = row["category__slug"]
                by_cat[c_slug] = by_cat.get(c_slug, 0) + cnt
                f_val = row["fuel_type"]
                by_fuel[f_val] = by_fuel.get(f_val, 0) + cnt
                t_val = row["transmission"]
                by_trans[t_val] = by_trans.get(t_val, 0) + cnt
                p_val = row["province"]
                by_prov[p_val] = by_prov.get(p_val, 0) + cnt
                badge = compute_dgt_environmental_badge(
                    category_slug=str(c_slug or "coches"),
                    fuel_type=str(f_val or "gasolina"),
                    year=int(row["year"] or 2020),
                )
                if badge.get("code") in ("0", "ECO"):
                    eco_zero_cnt += cnt
                if row["min_p"] is not None:
                    min_eur = row["min_p"] if min_eur is None else min(min_eur, row["min_p"])
                if row["max_p"] is not None:
                    max_eur = row["max_p"] if max_eur is None else max(max_eur, row["max_p"])

            avg_eur = int(round(total_sum_eur / total_cnt)) if total_cnt > 0 else 0
            avg_km = int(round(total_sum_km / total_cnt)) if total_cnt > 0 else 0
            eco_zero_pct = int(round((eco_zero_cnt * 100) / total_cnt)) if total_cnt > 0 else 0

            paginated_resp.data["facets"] = {
                "by_category": by_cat,
                "by_fuel_type": by_fuel,
                "by_transmission": by_trans,
                "by_province": by_prov,
                "avg_mileage_km": avg_km,
                "eco_zero_count": eco_zero_cnt,
                "eco_zero_pct": eco_zero_pct,
                "price_range": {
                    "min_eur": min_eur or 0,
                    "avg_eur": avg_eur,
                    "max_eur": max_eur or 0,
                },
            }

        if str(request.query_params.get("include_pulse", "")).lower() in ("1", "true"):
            # Catálogo + pulso agregado en un único viaje de red; el pulso llega desde caché (0 SQL en caliente).
            paginated_resp.data["pulse"] = build_public_catalog_pulse_payload()

        if list_cache_key is not None:
            cache.set(list_cache_key, paginated_resp.data, timeout=60)
        return paginated_resp


class PublicListingDetailView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        is_auth = bool(request.user and request.user.is_authenticated)
        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        viewer = f"u{request.user.public_id}" if is_auth else "anon"
        detail_cache_key = f"vertice:listing_detail:{viewer}:v3:e{epoch}:c{cfg_ver}:{slug}"
        cached_detail = cache.get(detail_cache_key)
        if cached_detail is not None:
            return Response(cached_detail)

        deferred_detail_fields = [
            "owner__password",
            "owner__mfa_secret",
            "owner__phone",
            "owner__custom_permissions",
            "owner__sanction_reason",
        ]
        if not is_auth:
            deferred_detail_fields.append("moderation_notes")

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner")
            .defer(*deferred_detail_fields)
            .prefetch_related("images", "price_history"),
            slug=slug,
        )
        is_admin = bool(
            is_auth
            and request.user.has_platform_perm("moderation.review_listings")
        )
        cat_cfg = get_published_section("catalog_schema")
        visible_statuses = ("published", "sold") if cat_cfg.get("show_sold_in_catalog", True) else ("published",)

        # Ningún usuario ordinario ni visitante puede consultar borradores ni anuncios no publicados
        if not is_admin and listing.status not in visible_statuses:
            return Response(
                {"error": {"code": "not_found", "message": "El vehículo solicitado no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        fav_ids = (
            {listing.pk}
            if is_auth and Favorite.objects.filter(user_id=request.user.id, listing_id=listing.pk).exists()
            else set()
        )
        ser = VehicleListingDetailSerializer(
            listing,
            context={
                "request": request,
                "favorited_ids": fav_ids,
                "include_viewer_inquiry": is_auth,
            },
        )
        payload = dict(ser.data)
        # Los vehículos afines viajan dentro de la propia ficha: 1 sola petición para toda la página.
        payload["similar"] = build_listing_similar_payload(listing=listing, request=request)
        if detail_cache_key is not None and listing.status in visible_statuses:
            cache.set(detail_cache_key, payload, timeout=60)
        return Response(payload)


def _scalar_subquery_count(queryset) -> Coalesce:
    """Conteo correlacionado reutilizable como anotación (evita una consulta por métrica)."""
    return Coalesce(
        Subquery(queryset.values("listing").annotate(c=Count("id")).values("c")[:1]),
        Value(0),
    )


def annotate_viewer_favorited(queryset, user):
    """Marca si el usuario que consulta tiene guardado cada anuncio dentro del propio SELECT."""
    from django.db.models import Exists

    if user is None or not getattr(user, "is_authenticated", False):
        return queryset.annotate(_is_fav_by_viewer=Value(False, output_field=BooleanField()))
    return queryset.annotate(
        _is_fav_by_viewer=Exists(Favorite.objects.filter(user=user, listing=OuterRef("pk")))
    )


def with_seller_traction(queryset):
    """Añade la tracción comercial de cada anuncio (guardados, consultas y citas) en el mismo SELECT."""
    from apps.catalog.models import SellerContactRequest as _Inquiry
    from apps.catalog.models import ViewingAppointment as _Appointment

    return queryset.annotate(
        _traction_favs=_scalar_subquery_count(Favorite.objects.filter(listing=OuterRef("pk"))),
        _traction_inq_total=_scalar_subquery_count(_Inquiry.objects.filter(listing=OuterRef("pk"))),
        _traction_inq_open=_scalar_subquery_count(
            _Inquiry.objects.filter(listing=OuterRef("pk"), status__in=("new", "read"))
        ),
        _traction_appts=_scalar_subquery_count(
            _Appointment.objects.filter(listing=OuterRef("pk")).exclude(status="cancelled")
        ),
    )


class SellerListingListCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.catalog.serializers import build_bulk_seller_stats_cache

        is_admin = request.user.has_platform_perm("moderation.review_listings")
        base_qs = annotate_viewer_favorited(
            with_seller_traction(
                VehicleListing.objects.select_related("category", "brand", "owner")
            .defer(
                "owner__password",
                "owner__mfa_secret",
                "owner__phone",
                "owner__custom_permissions",
                "owner__sanction_reason",
            )
                .prefetch_related("images", "price_history")
            ),
            request.user,
        )
        if is_admin and str(request.query_params.get("scope", "")).strip() == "all":
            qs = base_qs.order_by("-updated_at")[:150]
        elif is_admin:
            qs = base_qs.filter(owner=request.user).order_by("-updated_at")
        else:
            qs = base_qs.filter(owner=request.user).exclude(status="draft").order_by("-updated_at")

        items = list(qs)
        viewer_fav_ids = {v.pk for v in items if getattr(v, "_is_fav_by_viewer", False)}
        serialized = VehicleListingDetailSerializer(
            items,
            many=True,
            context={
                "request": request,
                "favorited_ids": viewer_fav_ids,
                "_seller_stats_cache": build_bulk_seller_stats_cache(items),
            },
        ).data

        if items:
            now = timezone.now()
            for raw_obj, row in zip(items, serialized, strict=False):
                days_on_market: int | None = None
                if raw_obj.status == "published" and raw_obj.published_at is not None:
                    days_on_market = max(0, (now - raw_obj.published_at).days)
                # Tracción por anuncio resuelta en subconsultas anotadas dentro del propio SELECT
                # del listado (antes: 3 consultas agregadas adicionales por cada carga del panel).
                row["seller_traction"] = {
                    "favorites_count": int(getattr(raw_obj, "_traction_favs", 0) or 0),
                    "inquiries_count": int(getattr(raw_obj, "_traction_inq_total", 0) or 0),
                    "unanswered_inquiries_count": int(getattr(raw_obj, "_traction_inq_open", 0) or 0),
                    "appointments_count": int(getattr(raw_obj, "_traction_appts", 0) or 0),
                    "days_on_market": days_on_market,
                }

        payload: dict = {"results": serialized}
        if str(request.query_params.get("include_summary", "")).lower() in ("1", "true"):
            # Panel de «Mis solicitudes» hidratado con 1 sola petición: resumen comercial + tasaciones propias.
            payload["summary"] = build_seller_dashboard_summary(request.user)
            payload["valuations"] = build_my_valuation_requests(request.user)
        return Response(payload)

    def post(self, request):
        if not request.user.has_platform_perm("marketplace.create_listings"):
            return Response(
                {
                    "error": {
                        "code": "seller_permission_required",
                        "message": "Su cuenta no dispone de permisos para enviar solicitudes de publicación.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        is_admin = request.user.has_platform_perm("moderation.review_listings")
        mods = get_published_section("modules_features")
        ops = get_published_section("operational")
        if not is_admin and (not mods.get("user_listing_publication", True) or ops.get("read_only_marketplace", False)):
            return Response(
                {
                    "error": {
                        "code": "publication_disabled",
                        "message": "La recepción de solicitudes de publicación está temporalmente deshabilitada.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        check_seller_listing_quota(request.user)

        ser = VehicleListingWriteSerializer(data=request.data, context={"request": request})
        ser.is_valid(raise_exception=True)
        v = ser.validated_data

        if not is_admin:
            # Sin VIN en el modelo, la identidad práctica del vehículo es marca + modelo + año + categoría.
            # Se permite reenviar solo si la solicitud anterior fue rechazada o retirada.
            # shortcut: comprobación en vista; añadir restricción única si se exige concurrencia estricta.
            duplicate = (
                VehicleListing.objects.filter(
                    owner=request.user,
                    category=v["category_obj"],
                    brand=v["brand_obj"],
                    model_name__iexact=str(v["model_name"]).strip(),
                    year=v["year"],
                )
                .exclude(status__in=("rejected", "withdrawn"))
                .exists()
            )
            if duplicate:
                return Response(
                    {
                        "error": {
                            "code": "duplicate_publication_request",
                            "message": "Ya has solicitado la publicación de este vehículo. El administrador la revisará y podrás ver su estado en tu cuenta.",
                        }
                    },
                    status=status.HTTP_409_CONFLICT,
                )

        if is_admin:
            requested_status = str(request.data.get("status", "published")).strip()
            target_status = (
                requested_status
                if requested_status in ("draft", "published", "pending_moderation", "paused")
                else "published"
            )
            published_ts = timezone.now() if target_status == "published" else None
            is_featured = bool(request.data.get("is_featured", False))
            cover_url = str(request.data.get("cover_image_url", "") or "").strip()[:280]
        else:
            # Todo envío de un usuario ordinario se registra como solicitud pendiente de revisión administrativa
            target_status = "pending_moderation"
            published_ts = None
            is_featured = False
            cover_url = ""

        with transaction.atomic():
            listing = VehicleListing.objects.create(
                owner=request.user,
                category=v["category_obj"],
                brand=v["brand_obj"],
                model_name=v["model_name"],
                title=v["title"],
                year=v["year"],
                price_eur=v["price_eur"],
                mileage_km=v["mileage_km"],
                power_cv=v["power_cv"],
                fuel_type=v["fuel_type"],
                transmission=v["transmission"],
                color=v["color"],
                province=v["province"],
                city=v["city"],
                description=v["description"],
                commercial_tags=v["commercial_tags"],
                dynamic_attributes=v["dynamic_attributes"],
                cover_image_url=cover_url,
                is_featured=is_featured,
                status=target_status,
                published_at=published_ts,
            )
            record_audit_event(
                domain="catalog",
                action="listing_created",
                summary=f"Vehículo '{listing.title}' registrado en estado '{target_status}'.",
                actor=request.user,
                request=request,
                target_type="VehicleListing",
                target_id=str(listing.public_id),
            )

        return Response(
            VehicleListingDetailSerializer(listing, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class SellerListingDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_authorized_listing(self, request, public_id: str) -> tuple[VehicleListing | None, str | None]:
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        is_owner = listing.owner_id == request.user.pk
        is_mod = request.user.has_platform_perm("moderation.review_listings")
        if listing.status == "draft" and not is_mod:
            return None, "draft_hidden"
        if not is_owner and not is_mod:
            record_audit_event(
                domain="security",
                action="foreign_listing_access_blocked",
                summary="Intento bloqueado de modificar un anuncio ajeno.",
                actor=request.user,
                request=request,
                target_type="VehicleListing",
                target_id=str(listing.public_id),
                outcome="denied",
            )
            return None, "forbidden"
        return listing, None

    def get(self, request, public_id: str):
        listing, err_reason = self._get_authorized_listing(request, public_id)
        if err_reason == "draft_hidden":
            return Response(
                {"error": {"code": "not_found", "message": "El vehículo solicitado no existe."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if listing is None:
            return Response(
                {"error": {"code": "forbidden_not_owner", "message": "No puede acceder a anuncios de otros usuarios."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(VehicleListingDetailSerializer(listing, context={"request": request}).data)

    def patch(self, request, public_id: str):
        listing, err_reason = self._get_authorized_listing(request, public_id)
        if err_reason == "draft_hidden":
            return Response(
                {"error": {"code": "not_found", "message": "El vehículo solicitado no existe."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if listing is None:
            return Response(
                {"error": {"code": "forbidden_not_owner", "message": "No puede modificar anuncios de otros usuarios."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        merged_input = {
            "category_slug": listing.category.slug,
            "brand_slug": listing.brand.slug,
            "model_name": listing.model_name,
            "title": listing.title,
            "year": listing.year,
            "price_eur": listing.price_eur,
            "mileage_km": listing.mileage_km,
            "power_cv": listing.power_cv,
            "fuel_type": listing.fuel_type,
            "transmission": listing.transmission,
            "color": listing.color,
            "province": listing.province,
            "city": listing.city,
            "description": listing.description,
            "commercial_tags": listing.commercial_tags,
            "dynamic_attributes": listing.dynamic_attributes,
            **request.data,
        }

        ser = VehicleListingWriteSerializer(
            data=merged_input,
            context={
                "request": request,
                "enforce_required_dynamic_attrs": ("dynamic_attributes" in request.data),
            },
        )
        ser.is_valid(raise_exception=True)
        v = ser.validated_data

        previous_price = listing.price_eur
        editorial_changed = (
            listing.title != v["title"]
            or listing.description != v["description"]
            or listing.model_name != v["model_name"]
            or listing.category_id != v["category_obj"].id
            or listing.brand_id != v["brand_obj"].id
        )

        listing.category = v["category_obj"]
        listing.brand = v["brand_obj"]
        listing.model_name = v["model_name"]
        listing.title = v["title"]
        listing.year = v["year"]
        listing.price_eur = v["price_eur"]
        listing.mileage_km = v["mileage_km"]
        listing.power_cv = v["power_cv"]
        listing.fuel_type = v["fuel_type"]
        listing.transmission = v["transmission"]
        listing.color = v["color"]
        listing.province = v["province"]
        listing.city = v["city"]
        listing.description = v["description"]
        listing.commercial_tags = v["commercial_tags"]
        listing.dynamic_attributes = v["dynamic_attributes"]

        is_admin = request.user.has_platform_perm("moderation.review_listings")
        if is_admin:
            if "status" in request.data:
                req_status = str(request.data["status"]).strip()
                if req_status in ("draft", "pending_moderation", "published", "paused", "sold", "rejected", "withdrawn"):
                    listing.status = req_status
                    if req_status == "published" and not listing.published_at:
                        listing.published_at = timezone.now()
            if "is_featured" in request.data:
                listing.is_featured = bool(request.data["is_featured"])
            if "cover_image_url" in request.data:
                listing.cover_image_url = str(request.data["cover_image_url"] or "").strip()[:280]
            if "moderation_notes" in request.data:
                listing.moderation_notes = str(request.data["moderation_notes"] or "").strip()[:400]
        else:
            # Si un usuario ordinario modifica campos editoriales o reenvía un anuncio rechazado, pasa a revisión del administrador
            mods = get_published_section("modules_features")
            if mods.get("prior_moderation", True) and (editorial_changed or listing.status == "rejected"):
                listing.status = "pending_moderation"

        with transaction.atomic():
            listing.save()
            if listing.price_eur != previous_price:
                ListingPriceHistory.objects.create(
                    listing=listing,
                    previous_price_eur=previous_price,
                    new_price_eur=listing.price_eur,
                    changed_by=request.user,
                )
                if listing.price_eur < previous_price and listing.status == "published":
                    from apps.notifications.services import dispatch_price_drop_alerts

                    dispatch_price_drop_alerts(
                        listing=listing,
                        previous_price_eur=previous_price,
                        new_price_eur=listing.price_eur,
                    )

        record_audit_event(
            domain="catalog",
            action="listing_updated",
            summary=f"Anuncio '{listing.title}' actualizado.",
            actor=request.user,
            request=request,
            target_type="VehicleListing",
            target_id=str(listing.public_id),
        )
        return Response(VehicleListingDetailSerializer(listing, context={"request": request}).data)

    def delete(self, request, public_id: str):
        listing, err_reason = self._get_authorized_listing(request, public_id)
        if err_reason == "draft_hidden":
            return Response(
                {"error": {"code": "not_found", "message": "El vehículo solicitado no existe."}},
                status=status.HTTP_404_NOT_FOUND,
            )
        if listing is None:
            return Response(
                {"error": {"code": "forbidden_not_owner", "message": "No puede eliminar anuncios de otros usuarios."}},
                status=status.HTTP_403_FORBIDDEN,
            )
        listing_title = listing.title
        listing_pub_id = str(listing.public_id)
        with transaction.atomic():
            listing.delete()
            record_audit_event(
                domain="catalog",
                action="listing_deleted",
                summary=f"Vehículo '{listing_title}' eliminado.",
                actor=request.user,
                request=request,
                target_type="VehicleListing",
                target_id=listing_pub_id,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class SellerListingTransitionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, public_id: str):
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        if listing.owner_id != request.user.pk and not request.user.has_platform_perm("moderation.review_listings"):
            record_audit_event(
                domain="security",
                action="foreign_listing_transition_blocked",
                summary="Intento bloqueado de cambiar el estado de un anuncio ajeno.",
                actor=request.user,
                request=request,
                target_type="VehicleListing",
                target_id=str(listing.public_id),
                outcome="denied",
            )
            return Response(
                {"error": {"code": "forbidden_not_owner", "message": "No tiene permisos sobre este anuncio."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        action = str(request.data.get("action", "")).strip()
        notes = str(request.data.get("notes", "")).strip()
        updated = apply_listing_transition(listing=listing, action=action, actor=request.user, notes=notes)

        record_audit_event(
            domain="catalog",
            action=f"listing_transition_{action}",
            summary=f"Transición '{action}' aplicada al anuncio '{updated.title}' -> '{updated.status}'.",
            actor=request.user,
            request=request,
            target_type="VehicleListing",
            target_id=str(updated.public_id),
        )
        return Response(VehicleListingDetailSerializer(updated, context={"request": request}).data)


class SellerListingBulkTransitionView(APIView):
    """Transición masiva en 1 clic sobre anuncios propios (pausar, reactivar o marcar vendido)."""

    permission_classes = [IsAuthenticated]

    BULK_SELLER_ACTIONS = ("pause", "resume", "submit", "mark_sold", "reprice")

    def post(self, request):
        action = str(request.data.get("action", "")).strip()
        notes = str(request.data.get("notes", "")).strip()
        raw_ids = request.data.get("public_ids")

        if action not in self.BULK_SELLER_ACTIONS:
            return Response(
                {
                    "error": {
                        "code": "invalid_bulk_action",
                        "message": "Acción no permitida. Utilice pausar, reactivar, enviar a revisión, marcar como vendido o aplicar rebaja.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        discount_pct = 0
        if action == "reprice":
            try:
                discount_pct = int(request.data.get("discount_pct", 0) or 0)
            except (TypeError, ValueError):
                discount_pct = 0
            if discount_pct < 1 or discount_pct > 15:
                return Response(
                    {
                        "error": {
                            "code": "invalid_discount_pct",
                            "message": "La rebaja masiva debe estar entre 1 % y 15 % sobre el precio actual.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 50:
            return Response(
                {
                    "error": {
                        "code": "invalid_bulk_selection",
                        "message": "Seleccione entre 1 y 50 anuncios propios para ejecutar la acción.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        clean_ids = [str(item).strip() for item in raw_ids if str(item).strip()]
        own_listings = list(
            VehicleListing.objects.select_related("category", "brand")
            .defer("description", "moderation_notes")
            .filter(public_id__in=clean_ids, owner=request.user)
        )
        statuses: dict[str, str] = {}
        repriced: dict[str, dict] = {}
        skipped_count = len(clean_ids) - len(own_listings)

        if action == "reprice":
            from apps.notifications.services import dispatch_price_drop_alerts

            with transaction.atomic():
                for listing in own_listings:
                    previous_price = int(listing.price_eur or 0)
                    if previous_price <= 0:
                        skipped_count += 1
                        continue
                    raw_target = previous_price * (100 - discount_pct) / 100.0
                    new_price = max(1, int(round(raw_target / 100.0)) * 100)
                    if new_price >= previous_price:
                        skipped_count += 1
                        continue
                    listing.price_eur = new_price
                    listing.save(update_fields=["price_eur", "updated_at"])
                    ListingPriceHistory.objects.create(
                        listing=listing,
                        previous_price_eur=previous_price,
                        new_price_eur=new_price,
                        changed_by=request.user,
                    )
                    if listing.status == "published":
                        dispatch_price_drop_alerts(
                            listing=listing,
                            previous_price_eur=previous_price,
                            new_price_eur=new_price,
                        )
                    repriced[str(listing.public_id)] = {
                        "previous_price_eur": previous_price,
                        "new_price_eur": new_price,
                        "discount_pct": discount_pct,
                    }
                    statuses[str(listing.public_id)] = listing.status

                record_audit_event(
                    domain="catalog",
                    action=f"seller_bulk_listing_reprice_{discount_pct}pct",
                    summary=(
                        f"El vendedor aplicó una rebaja masiva del {discount_pct} % sobre "
                        f"{len(repriced)} anuncio(s) propios."
                    ),
                    actor=request.user,
                    request=request,
                )

            return Response(
                {
                    "action": action,
                    "discount_pct": discount_pct,
                    "processed_count": len(repriced),
                    "skipped_count": skipped_count,
                    "statuses": statuses,
                    "repriced": repriced,
                },
                status=status.HTTP_200_OK,
            )

        with transaction.atomic():
            for listing in own_listings:
                try:
                    updated = apply_listing_transition(
                        listing=listing, action=action, actor=request.user, notes=notes
                    )
                except ValidationError:
                    skipped_count += 1
                    continue
                statuses[str(updated.public_id)] = updated.status

            if statuses:
                record_audit_event(
                    domain="catalog",
                    action=f"seller_bulk_listing_{action}",
                    summary=(
                        f"El vendedor ejecutó la acción masiva '{action}' sobre "
                        f"{len(statuses)} anuncio(s) propios."
                    ),
                    actor=request.user,
                    request=request,
                )
            elif skipped_count:
                record_audit_event(
                    domain="security",
                    action="seller_bulk_transition_blocked",
                    summary="Intento de transición masiva sin anuncios propios válidos.",
                    actor=request.user,
                    request=request,
                    outcome="denied",
                )

        return Response(
            {
                "action": action,
                "processed_count": len(statuses),
                "skipped_count": skipped_count,
                "statuses": statuses,
            },
            status=status.HTTP_200_OK,
        )


def _remove_listing_image_files(image_url: str) -> None:
    """Borra del disco el JPEG del anuncio y sus variantes WebP (evita huérfanos)."""
    prefix = str(settings.MEDIA_URL)
    if not image_url.startswith(prefix):
        return
    relative = image_url[len(prefix) :]
    media_root = Path(settings.MEDIA_ROOT).resolve()
    try:
        jpeg_path = (media_root / relative).resolve()
    except OSError:
        return
    if not str(jpeg_path).startswith(str(media_root)):
        return
    from apps.catalog.image_variants import delete_webp_variants

    delete_webp_variants(jpeg_path)
    try:
        jpeg_path.unlink()
    except FileNotFoundError:
        return
    except OSError:
        pass


class SellerListingImageUploadView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [MediaUploadThrottle]

    def post(self, request, public_id: str):
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        if listing.owner_id != request.user.pk and not request.user.has_platform_perm("moderation.review_listings"):
            return Response(
                {"error": {"code": "forbidden_not_owner", "message": "No puede adjuntar imágenes a anuncios ajenos."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        ops = get_published_section("operational")
        max_photos = int(ops.get("max_photos_per_listing", 10))
        max_mb = int(ops.get("max_upload_size_mb", 6))

        if listing.images.count() >= max_photos:
            return Response(
                {
                    "error": {
                        "code": "photo_limit_reached",
                        "message": f"Se ha alcanzado el máximo configurado de {max_photos} fotografías por anuncio.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        uploaded = request.FILES.get("image")
        if uploaded is None:
            return Response(
                {"error": {"code": "missing_file", "message": "Adjunte un archivo de imagen en el campo 'image'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        alt_text = str(request.data.get("alt_text", listing.title)).strip()[:180]
        image_url, width, height = validate_and_store_listing_image(
            uploaded_file=uploaded,
            listing_public_id=str(listing.public_id),
            max_mb=max_mb,
        )

        img_obj = ListingImage.objects.create(
            listing=listing,
            image_url=image_url,
            alt_text=alt_text,
            width=width,
            height=height,
            display_order=listing.images.count() + 1,
        )
        if not listing.cover_image_url:
            listing.cover_image_url = image_url
            listing.save(update_fields=["cover_image_url", "updated_at"])

        return Response(ListingImageSerializer(img_obj).data, status=status.HTTP_201_CREATED)


class SellerListingImageDeleteView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, public_id: str, image_id: int):
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        if listing.owner_id != request.user.pk and not request.user.has_platform_perm("moderation.review_listings"):
            return Response(status=status.HTTP_403_FORBIDDEN)
        img = get_object_or_404(ListingImage, pk=image_id, listing=listing)
        deleted_url = img.image_url
        with transaction.atomic():
            _remove_listing_image_files(deleted_url)
            img.delete()
            if listing.cover_image_url == deleted_url:
                next_img = listing.images.order_by("display_order", "id").first()
                listing.cover_image_url = next_img.image_url if next_img else ""
                listing.save(update_fields=["cover_image_url"])
        return Response(status=status.HTTP_204_NO_CONTENT)


def annotate_recent_price_drop(queryset):
    """Anota la mayor rebaja verificada de cada anuncio dentro del propio SELECT."""
    from django.db.models import F

    from apps.catalog.models import ListingPriceHistory

    drops = (
        ListingPriceHistory.objects.filter(listing=OuterRef("pk"), new_price_eur__lt=F("previous_price_eur"))
        .values("listing")
        .annotate(d=Max(F("previous_price_eur") - F("new_price_eur")))
        .values("d")[:1]
    )
    return queryset.annotate(_recent_drop_eur=Coalesce(Subquery(drops), Value(0)))


def _favorites_extra_payload(request) -> dict:
    """Alertas de búsqueda embebidas en la respuesta de favoritos (pestaña «Guardados» en 1 petición)."""
    if str(request.query_params.get("include_alerts", "")).lower() not in ("1", "true"):
        return {}
    mods = get_published_section("modules_features")
    if not mods.get("saved_search_alerts", True):
        return {"saved_alerts": [], "alerts_disabled": True}

    from apps.notifications.models import SavedSearchAlert
    from apps.notifications.serializers import SavedSearchAlertSerializer

    alerts = list(SavedSearchAlert.objects.filter(user=request.user).order_by("-created_at"))
    return {"saved_alerts": SavedSearchAlertSerializer(alerts, many=True).data}


class FavoriteListToggleView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("favorites", True):
            return Response({"results": [], "disabled": True})

        fav_listings = list(
            annotate_recent_price_drop(
                VehicleListing.objects.filter(
                    favorited_by__user=request.user,
                    status__in=["published", "sold"],
                )
                .select_related("category", "brand")
                .defer("description", "moderation_notes")
                .prefetch_related("images")
            )
        )
        ser = VehicleListingListSerializer(
            fav_listings,
            many=True,
            context={"request": request, "favorited_ids": {v.id for v in fav_listings}},
        )
        ser_data = list(ser.data)

        from apps.catalog.calculators import compute_quick_monthly_from_eur

        saved_count = len(fav_listings)
        prices = [int(v.price_eur) for v in fav_listings]
        monthlies = [compute_quick_monthly_from_eur(v.price_eur) for v in fav_listings]
        eco_zero_count = sum(
            1
            for row in ser_data
            if str((row.get("environmental_badge") or {}).get("code") or "") in ("0", "ECO")
        )

        # La mayor rebaja por anuncio llega anotada desde el propio SELECT (sin consulta extra).
        dropped_listing_ids: set[int] = set()
        max_drop_eur = 0
        for v in fav_listings:
            diff = int(getattr(v, "_recent_drop_eur", 0) or 0)
            if diff > 0:
                dropped_listing_ids.add(int(v.id))
                if diff > max_drop_eur:
                    max_drop_eur = diff

        for v_obj, row in zip(fav_listings, ser_data, strict=False):
            row["has_recent_price_drop"] = int(v_obj.id) in dropped_listing_ids

        price_drops_count = len(dropped_listing_ids)
        if saved_count == 0:
            headline_es = "Aún no tienes unidades guardadas en tu selección."
        elif price_drops_count > 0:
            drop_fmt = f"{max_drop_eur:,}".replace(",", ".")
            drop_word = "rebaja reciente verificada" if price_drops_count == 1 else "rebajas recientes verificadas"
            headline_es = (
                f"{saved_count} {'unidad guardada' if saved_count == 1 else 'unidades guardadas'} · "
                f"{price_drops_count} {drop_word} de hasta {drop_fmt} €."
            )
        else:
            headline_es = (
                f"{saved_count} {'unidad guardada' if saved_count == 1 else 'unidades guardadas'} "
                f"listas para comparar o consultar."
            )

        return Response(
            {
                "results": ser_data,
                "portfolio_summary": {
                    "saved_count": saved_count,
                    "min_price_eur": min(prices) if prices else 0,
                    "max_price_eur": max(prices) if prices else 0,
                    "min_monthly_from_eur": min(monthlies) if monthlies else 0,
                    "eco_zero_count": eco_zero_count,
                    "price_drops_count": price_drops_count,
                    "max_price_drop_eur": max_drop_eur,
                    "headline_es": headline_es,
                },
                **_favorites_extra_payload(request),
            }
        )

    def post(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("favorites", True):
            return Response(
                {"error": {"code": "favorites_disabled", "message": "El módulo de favoritos está desactivado."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        public_id = request.data.get("listing_public_id") or request.data.get("public_id")
        listing = get_object_or_404(VehicleListing, public_id=public_id, status__in=["published", "sold"])
        fav, created = Favorite.objects.get_or_create(user=request.user, listing=listing)
        if not created:
            fav.delete()
            return Response({"favorited": False})
        return Response({"favorited": True}, status=status.HTTP_201_CREATED)


class PublicContactSellerView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ContactInquiryThrottle]

    def post(self, request, slug: str):
        mods = get_published_section("modules_features")
        if mods.get("require_login", True) and not (request.user and request.user.is_authenticated):
            return Response(
                {
                    "error": {
                        "code": "login_required",
                        "message": "Inicia sesión para solicitar información de un vehículo.",
                    }
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if not mods.get("seller_contact", True):
            return Response(
                {
                    "error": {
                        "code": "contact_disabled",
                        "message": "El formulario de contacto con vendedores está desactivado temporalmente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings"):
            return Response(
                {
                    "error": {
                        "code": "admin_inquiry_not_allowed",
                        "message": "Las cuentas de administración no pueden enviar consultas sobre vehículos.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        listing = get_object_or_404(VehicleListing, slug=slug, status="published")

        def _perform_contact() -> Response:
            ser = SellerContactRequestCreateSerializer(data=request.data)
            ser.is_valid(raise_exception=True)
            d = ser.validated_data
            if request.user.is_authenticated:
                # La consulta pertenece a la cuenta: el correo de respuesta no puede suplantarse.
                d["sender_email"] = request.user.email

            # shortcut: comprobación en vista sin índice único para no romper consultas históricas;
            # añadir restricción parcial si se exige unicidad estricta bajo concurrencia.
            if request.user.is_authenticated and SellerContactRequest.user_has_inquired(
                listing=listing, user=request.user
            ):
                return Response(
                    {
                        "error": {
                            "code": "duplicate_inquiry",
                            "message": "Ya has enviado una consulta sobre este vehículo. El vendedor te responderá en tu cuenta.",
                        }
                    },
                    status=status.HTTP_409_CONFLICT,
                )

            inquiry = SellerContactRequest.objects.create(
                listing=listing,
                sender_user=request.user if (request.user and request.user.is_authenticated) else None,
                sender_name=d["sender_name"],
                sender_email=d["sender_email"],
                sender_phone=d.get("sender_phone", ""),
                topic=d.get("topic", "Solicitud de información general"),
                message=d["message"],
            )
            from apps.notifications.services import emit_user_notification, render_safe_template

            subj, body = render_safe_template(
                "seller_inquiry",
                {"user_name": listing.owner.full_name, "listing_title": listing.title},
                f"Nueva consulta interesada en '{listing.title}'",
                f"{d['sender_name']} ha enviado una consulta sobre '{listing.title}'.",
            )
            emit_user_notification(
                recipient=listing.owner,
                category="seller_inquiry",
                title=subj,
                body=body,
                action_url="/mi-cuenta",
                metadata={"inquiry_id": inquiry.pk, "listing_public_id": str(listing.public_id)},
            )
            record_audit_event(
                domain="catalog",
                action="seller_contact_sent",
                summary=f"Solicitud de contacto registrada para '{listing.title}'.",
                request=request,
                target_type="SellerContactRequest",
                target_id=str(inquiry.pk),
            )
            return Response(
                {"sent": True, "message": "Su consulta se ha enviado al vendedor correctamente."},
                status=status.HTTP_201_CREATED,
            )

        return execute_with_idempotency(request, f"contact:{listing.slug}", _perform_contact)


class SellerInquiryListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        items = list(
            SellerContactRequest.objects.filter(listing__owner=request.user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")
            .order_by("-created_at")[:150]
        )
        total_count = len(items)
        answered_count = sum(
            1 for item in items if item.replied_at is not None or item.status == "answered"
        )
        pending_count = sum(
            1
            for item in items
            if item.replied_at is None and item.status in ("new", "read")
        )
        response_rate_pct = int(round((answered_count * 100) / total_count)) if total_count > 0 else 100
        response_deltas = [
            max(1, int(round((item.replied_at - item.created_at).total_seconds() / 60.0)))
            for item in items
            if item.replied_at is not None and item.created_at is not None and item.replied_at >= item.created_at
        ]
        avg_response_minutes = (
            int(round(sum(response_deltas) / len(response_deltas))) if response_deltas else None
        )
        if total_count == 0:
            status_label_es = "Sin consultas pendientes"
        elif pending_count > 0:
            unit = "consulta pendiente" if pending_count == 1 else "consultas pendientes"
            status_label_es = f"{pending_count} {unit} · {response_rate_pct} % respondidas"
        else:
            status_label_es = f"Bandeja al día · {response_rate_pct} % respondidas"

        return Response(
            {
                "summary": {
                    "total_count": total_count,
                    "pending_count": pending_count,
                    "answered_count": answered_count,
                    "response_rate_pct": response_rate_pct,
                    "avg_response_minutes": avg_response_minutes,
                    "status_label_es": status_label_es,
                },
                "results": SellerContactRequestReadSerializer(items, many=True).data,
            }
        )


class SellerInquiryDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk: int):
        inquiry = get_object_or_404(
            SellerContactRequest.objects.select_related("listing", "sender_user"),
            pk=pk,
            listing__owner=request.user,
        )
        reply_msg = str(request.data.get("reply_message", "")).strip()
        new_status = str(request.data.get("status", "")).strip()

        updated_fields: list[str] = []
        if reply_msg:
            if "<script" in reply_msg.lower() or "javascript:" in reply_msg.lower():
                return Response(
                    {"error": {"code": "unsafe_reply", "message": "Contenido no permitido en la respuesta."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            inquiry.reply_message = reply_msg[:2000]
            inquiry.replied_at = timezone.now()
            inquiry.status = "answered"
            updated_fields.extend(["reply_message", "replied_at", "status"])
        elif new_status in ("new", "read", "answered", "archived"):
            inquiry.status = new_status
            updated_fields.append("status")

        if updated_fields:
            inquiry.save(update_fields=list(dict.fromkeys(updated_fields)))

        if reply_msg and inquiry.sender_user is not None:
            from apps.notifications.services import emit_user_notification

            emit_user_notification(
                recipient=inquiry.sender_user,
                category="inquiry_reply",
                title=f"Respuesta del vendedor sobre '{inquiry.listing.title}'",
                body=inquiry.reply_message[:600],
                action_url=f"/vehiculo/{inquiry.listing.slug}",
                metadata={"inquiry_id": inquiry.pk, "listing_public_id": str(inquiry.listing.public_id)},
            )

        return Response(SellerContactRequestReadSerializer(inquiry).data)


class SellerInquiryBulkReplyView(APIView):
    """Responde en 1 clic todas las consultas pendientes del vendedor con una plantilla cortés."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [ContactInquiryThrottle]
    MAX_BULK = 50

    TEMPLATES_ES = {
        "availability": {
            "label": "Confirmar disponibilidad",
            "text": (
                "Hola {name}, gracias por su interés. La unidad «{title}» sigue disponible y puede "
                "visitarla cuando lo necesite; si lo prefiere, le reservo una prueba sin compromiso."
            ),
        },
        "history": {
            "label": "Enviar historial y mantenimiento",
            "text": (
                "Hola {name}, gracias por escribir. «{title}» cuenta con libro de mantenimiento al día y "
                "revisiones documentadas; puedo enviarle el detalle completo antes de su visita."
            ),
        },
        "visit": {
            "label": "Proponer visita o prueba",
            "text": (
                "Hola {name}, gracias por su consulta sobre «{title}». Propongo una visita o prueba dinámica "
                "esta semana en el horario que mejor le encaje; dígame qué día le viene bien y lo reservo."
            ),
        },
    }

    def post(self, request):
        mods = get_published_section("modules_features")
        if not mods.get("seller_contact", True):
            return Response(
                {
                    "error": {
                        "code": "contact_disabled",
                        "message": "La bandeja de consultas está desactivada temporalmente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        template_key = str(request.data.get("template", "availability")).strip() or "availability"
        if template_key not in self.TEMPLATES_ES:
            return Response(
                {
                    "error": {
                        "code": "invalid_template",
                        "message": "Seleccione una de las plantillas de respuesta disponibles.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        template = self.TEMPLATES_ES[template_key]

        pending_qs = SellerContactRequest.objects.filter(
            listing__owner=request.user,
            replied_at__isnull=True,
            status__in=("new", "read"),
        ).select_related("listing", "sender_user")

        raw_ids = request.data.get("ids")
        if raw_ids is not None:
            if not isinstance(raw_ids, list) or not raw_ids:
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Seleccione al menos una consulta propia para responder.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                clean_ids = sorted({int(item) for item in raw_ids})[: self.MAX_BULK]
            except (TypeError, ValueError):
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Los identificadores de consulta no son válidos.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            pending_qs = pending_qs.filter(pk__in=clean_ids)

        targets = list(pending_qs[: self.MAX_BULK])
        if not targets:
            return Response(
                {
                    "replied_count": 0,
                    "pending_remaining": 0,
                    "template_label_es": template["label"],
                },
                status=status.HTTP_200_OK,
            )

        from apps.notifications.services import emit_user_notification

        now = timezone.now()
        replied_count = 0
        with transaction.atomic():
            for inquiry in targets:
                # Cada respuesta se personaliza con el nombre del interesado y el vehículo consultado.
                inquiry.reply_message = template["text"].format(
                    name=(inquiry.sender_name or "cliente").strip()[:60] or "cliente",
                    title=inquiry.listing.title,
                )[:2000]
                inquiry.replied_at = now
                inquiry.status = "answered"
                inquiry.save(update_fields=["reply_message", "replied_at", "status"])
                replied_count += 1

                if inquiry.sender_user_id:
                    emit_user_notification(
                        recipient=inquiry.sender_user,
                        category="inquiry_reply",
                        title=f"Respuesta del vendedor sobre '{inquiry.listing.title}'",
                        body=inquiry.reply_message[:600],
                        action_url=f"/vehiculo/{inquiry.listing.slug}",
                        metadata={"inquiry_id": inquiry.pk, "template": template_key},
                    )

            record_audit_event(
                domain="moderation",
                action="seller_inquiries_bulk_replied",
                summary=(
                    f"{replied_count} consulta(s) respondidas en una sola operación con la plantilla "
                    f"«{template['label']}»."
                ),
                actor=request.user,
                request=request,
                target_type="SellerContactRequest",
                metadata={"replied_count": replied_count, "template": template_key},
            )

        pending_remaining = SellerContactRequest.objects.filter(
            listing__owner=request.user,
            replied_at__isnull=True,
            status__in=("new", "read"),
        ).count()

        return Response(
            {
                "replied_count": replied_count,
                "pending_remaining": pending_remaining,
                "template_label_es": template["label"],
            },
            status=status.HTTP_200_OK,
        )


class SellerInquirySmartReplyView(APIView):
    """Redactor 100 % Backend de respuestas comerciales corteses para consultas recibidas por el anunciante."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        from apps.catalog.calculators import build_seller_smart_reply

        inquiry = get_object_or_404(
            SellerContactRequest.objects.select_related("listing"),
            pk=pk,
            listing__owner=request.user,
        )
        data = request.data if isinstance(request.data, dict) else {}
        intent = str(data.get("intent") or "schedule_visit").strip()
        raw_counter = data.get("counter_price_eur")
        counter_price_eur: int | None = None
        if raw_counter not in (None, ""):
            try:
                counter_price_eur = int(raw_counter)
            except (TypeError, ValueError):
                return Response(
                    {"error": {"code": "invalid_counter_price", "message": "Importe de contraoferta no válido."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        payload = build_seller_smart_reply(
            listing=inquiry.listing,
            sender_name=inquiry.sender_name,
            intent=intent,
            counter_price_eur=counter_price_eur,
        )
        return Response(payload, status=status.HTTP_200_OK)


# --- Administración de Moderación y Esquema de Catálogo ---


class AdminModerationQueueView(APIView):
    permission_classes = [make_permission_class("moderation.review_listings")]

    def get(self, request):
        from apps.catalog.serializers import build_bulk_seller_stats_cache

        status_filter = str(request.query_params.get("status", "")).strip()
        qs = (
            VehicleListing.objects.select_related("category", "brand", "owner")
            .defer(
                "owner__password",
                "owner__mfa_secret",
                "owner__phone",
                "owner__custom_permissions",
                "owner__sanction_reason",
            )
            .prefetch_related("images", "price_history")
        )
        if status_filter:
            qs = qs.filter(status=status_filter)

        from django.core.paginator import Paginator

        paginator = Paginator(qs.order_by("-updated_at"), 50)
        try:
            requested_page = int(request.query_params.get("page", "1"))
        except (TypeError, ValueError):
            requested_page = 1
        page = paginator.get_page(max(1, requested_page))
        items_list = list(page.object_list)
        serialized = VehicleListingDetailSerializer(
            items_list,
            many=True,
            context={
                "request": request,
                "_seller_stats_cache": build_bulk_seller_stats_cache(items_list),
            },
        ).data

        for raw_obj, row in zip(items_list, serialized, strict=False):
            photo_count = len(raw_obj.images.all())
            owner = raw_obj.owner
            if owner.seller_type == "professional":
                seller_badge = "Vendedor profesional"
            else:
                seller_badge = "Vendedor particular"

            hints: list[str] = []
            if photo_count == 0:
                hints.append("Sin fotografías subidas; conviene solicitar al vendedor al menos 3 fotos reales")
            elif photo_count == 1:
                hints.append("1 fotografía subida; recomendable pedir alguna toma adicional")
            elif photo_count == 2:
                hints.append("2 fotografías subidas; recomendable pedir alguna toma adicional")
            else:
                hints.append(f"{photo_count} fotografías verificadas")

            desc_len = len((raw_obj.description or "").strip())
            if desc_len < 60:
                hints.append("Descripción breve; puede sugerirse ampliar estado e historial de revisiones")
            else:
                hints.append("Descripción comercial completa")

            row["photo_count"] = photo_count
            row["seller_badge_es"] = seller_badge
            row["moderation_readiness_es"] = (
                "Listo para publicar"
                if photo_count >= 1 and desc_len >= 40
                else "Revisar fotografías o detalles antes de aprobar"
            )
            row["moderation_hints_es"] = hints

            from apps.catalog.calculators import compute_market_price_indicator

            ind = compute_market_price_indicator(
                category_slug=raw_obj.category.slug,
                year=raw_obj.year,
                mileage_km=raw_obj.mileage_km,
                power_cv=raw_obj.power_cv,
                fuel_type=raw_obj.fuel_type,
                transmission=raw_obj.transmission,
                price_eur=raw_obj.price_eur,
            )
            dev_pct = float(ind.get("deviation_pct", 0.0) or 0.0)
            ref_eur = int(ind.get("reference_eur", 0) or 0)
            is_anom = abs(dev_pct) >= 32.0
            if dev_pct <= -32.0:
                p_fmt = f"{raw_obj.price_eur:,}".replace(",", ".")
                r_fmt = f"{ref_eur:,}".replace(",", ".")
                anomaly_warn = (
                    f"Atención: el importe solicitado ({p_fmt} €) está un {abs(int(round(dev_pct)))} % por debajo "
                    f"de la referencia estimada ({r_fmt} €). Verifique posible error tipográfico o señal antifraude."
                )
            elif dev_pct >= 32.0:
                p_fmt = f"{raw_obj.price_eur:,}".replace(",", ".")
                r_fmt = f"{ref_eur:,}".replace(",", ".")
                anomaly_warn = (
                    f"Nota comercial: el precio solicitado ({p_fmt} €) supera en un {int(round(dev_pct))} % "
                    f"la referencia orientativa ({r_fmt} €). Confirme equipamiento especial o edición limitada."
                )
            else:
                anomaly_warn = ""

            if is_anom and row["moderation_readiness_es"] == "Listo para publicar":
                row["moderation_readiness_es"] = "Revisar anomalía de precio"

            row["price_triage"] = {
                "tier": ind.get("tier", "fair_price"),
                "label_es": ind.get("label", "Precio en mercado"),
                "reference_eur": ref_eur,
                "deviation_pct": round(dev_pct, 1),
                "is_anomalous": is_anom,
                "anomaly_warning_es": anomaly_warn,
            }

            templates: list[str] = []
            if photo_count < 3:
                templates.append(
                    "Por favor, incorpore al menos 3 fotografías reales y luminosas (exterior, interior y cuadro)."
                )
            if desc_len < 60:
                templates.append(
                    "Amplíe la descripción indicando historial de mantenimiento, estado general y número de llaves."
                )
            if is_anom:
                templates.append(
                    "Por favor, confirme que el precio de venta indicado es correcto y detalle equipamiento o estado."
                )
            if not templates:
                templates.append(
                    "Ficha revisada: agradeceríamos confirmar disponibilidad actual antes de su publicación."
                )
            row["quick_review_templates_es"] = templates

        # El triaje se refiere exclusivamente a la cola de revisión: los anuncios ya publicados
        # (o borradores) no deben inflar el contador del botón de publicación en 1 clic.
        pending_rows = [r for r in serialized if r.get("status") == "pending_moderation"]
        ready_cnt = sum(
            1
            for r in pending_rows
            if r.get("moderation_readiness_es") == "Listo para publicar"
            and not bool((r.get("price_triage") or {}).get("is_anomalous"))
        )
        missing_data_cnt = sum(
            1
            for r in pending_rows
            if r.get("moderation_readiness_es") == "Revisar fotografías o detalles antes de aprobar"
        )
        anomaly_cnt = sum(
            1 for r in serialized if bool((r.get("price_triage") or {}).get("is_anomalous"))
        )
        featured_cnt = sum(1 for r in serialized if bool(r.get("is_featured")))

        status_totals = dict(VehicleListing.objects.values_list("status").annotate(total=Count("id")))

        return Response(
            {
                "results": serialized,
                "triage_summary": {
                    "visible_count": len(serialized),
                    "ready_to_publish_count": ready_cnt,
                    "needs_attention_count": missing_data_cnt,
                    "price_anomaly_count": anomaly_cnt,
                    "featured_count": featured_cnt,
                },
                "page": page.number,
                "pages": paginator.num_pages,
                "count": paginator.count,
                "next": page.has_next(),
                "previous": page.has_previous(),
                "counts": {
                    st_key: int(status_totals.get(st_key, 0))
                    for st_key in ("draft", "pending_moderation", "published", "paused", "sold", "rejected")
                },
            }
        )


class AdminModerationDecisionView(APIView):
    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request, public_id: str):
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        action = str(request.data.get("action") or request.data.get("decision") or "").strip()
        notes = str(request.data.get("notes", "")).strip()
        updated = apply_listing_transition(listing=listing, action=action, actor=request.user, notes=notes)
        record_audit_event(
            domain="moderation",
            action=f"listing_{action}",
            summary=f"Decisión administrativa '{action}' aplicada a '{updated.title}'.",
            actor=request.user,
            request=request,
            target_type="VehicleListing",
            target_id=str(updated.public_id),
        )
        return Response(VehicleListingDetailSerializer(updated, context={"request": request}).data)


class AdminModerationBulkDecisionView(APIView):
    """Moderación masiva en lote (hasta 50 anuncios por operación) con auditoría trazable."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        raw_ids = request.data.get("public_ids")
        action = str(request.data.get("action") or request.data.get("decision") or "").strip()
        notes = str(request.data.get("notes", "")).strip()

        if action not in ("approve", "reject", "draft", "withdraw", "feature", "unfeature"):
            return Response(
                {
                    "error": {
                        "code": "invalid_bulk_action",
                        "message": "Acción de lote inválida. Utilice aprobar, solicitar corrección, borrador, retirar o destacar.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not isinstance(raw_ids, list) or not raw_ids or len(raw_ids) > 50:
            return Response(
                {
                    "error": {
                        "code": "invalid_bulk_selection",
                        "message": "Seleccione entre 1 y 50 anuncios para ejecutar una acción en lote.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        clean_ids = [str(item).strip() for item in raw_ids if str(item).strip()]
        listings = list(VehicleListing.objects.select_related("owner").filter(public_id__in=clean_ids))
        processed_ids: list[str] = []
        skipped_count = 0

        with transaction.atomic():
            if action in ("feature", "unfeature"):
                target_featured = action == "feature"
                for listing in listings:
                    listing.is_featured = target_featured
                    listing.save(update_fields=["is_featured", "updated_at"])
                    processed_ids.append(str(listing.public_id))
                if processed_ids:
                    invalidate_catalog_metadata_cache()
            else:
                for listing in listings:
                    try:
                        apply_listing_transition(listing=listing, action=action, actor=request.user, notes=notes)
                        processed_ids.append(str(listing.public_id))
                    except Exception:  # noqa: BLE001
                        skipped_count += 1

            record_audit_event(
                domain="moderation",
                action=f"bulk_listing_{action}",
                summary=f"Acción masiva '{action}' ejecutada sobre {len(processed_ids)} anuncio(s).",
                actor=request.user,
                request=request,
                target_type="VehicleListingBatch",
                target_id=f"batch-{len(processed_ids)}",
                metadata={"processed_count": len(processed_ids), "skipped_count": skipped_count},
            )

        return Response(
            {
                "action": action,
                "processed_count": len(processed_ids),
                "skipped_count": skipped_count,
                "processed_ids": processed_ids,
            }
        )


class AdminModerationApproveReadyView(APIView):
    """Publica en 1 clic todos los anuncios pendientes que ya cumplen los criterios de revisión."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]
    MAX_READY_BATCH = 50
    MIN_DESCRIPTION_CHARS = 40
    PRICE_ANOMALY_THRESHOLD_PCT = 32.0

    def post(self, request):
        from apps.catalog.calculators import compute_market_price_indicator
        from apps.catalog.services import apply_listing_transition

        candidates = list(
            VehicleListing.objects.filter(status="pending_moderation")
            .select_related("category", "brand", "owner")
            .prefetch_related("images")
            .order_by("updated_at")[: self.MAX_READY_BATCH]
        )

        ready: list[VehicleListing] = []
        skipped_count = 0
        for listing in candidates:
            photo_count = len(list(listing.images.all()))
            desc_len = len((listing.description or "").strip())
            if photo_count < 1 or desc_len < self.MIN_DESCRIPTION_CHARS:
                skipped_count += 1
                continue
            indicator = compute_market_price_indicator(
                category_slug=listing.category.slug,
                year=listing.year,
                mileage_km=listing.mileage_km,
                power_cv=listing.power_cv,
                fuel_type=listing.fuel_type,
                transmission=listing.transmission,
                price_eur=listing.price_eur,
            )
            if abs(float(indicator.get("deviation_pct", 0.0) or 0.0)) >= self.PRICE_ANOMALY_THRESHOLD_PCT:
                skipped_count += 1
                continue
            ready.append(listing)

        processed_ids: list[str] = []
        notes = str(request.data.get("notes", "")).strip() or "Revisión automática de fichas completas."
        with transaction.atomic():
            for listing in ready:
                try:
                    apply_listing_transition(
                        listing=listing, action="approve", actor=request.user, notes=notes
                    )
                    processed_ids.append(str(listing.public_id))
                except Exception:  # noqa: BLE001
                    skipped_count += 1

            if processed_ids:
                record_audit_event(
                    domain="moderation",
                    action="admin_listings_approved_ready",
                    summary=(
                        f"{len(processed_ids)} anuncio(s) completos publicados en una sola operación "
                        f"({skipped_count} pendiente(s) que requieren revisión manual)."
                    ),
                    actor=request.user,
                    request=request,
                    target_type="VehicleListingBatch",
                    target_id=f"ready-{len(processed_ids)}",
                    metadata={"processed_count": len(processed_ids), "skipped_count": skipped_count},
                )

        return Response(
            {
                "processed_count": len(processed_ids),
                "skipped_count": skipped_count,
                "processed_ids": processed_ids,
                "pending_remaining": VehicleListing.objects.filter(status="pending_moderation").count(),
            },
            status=status.HTTP_200_OK,
        )


class AdminToggleFeaturedListingView(APIView):
    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, public_id: str):
        listing = get_object_or_404(VehicleListing, public_id=public_id)
        listing.is_featured = bool(request.data.get("is_featured", not listing.is_featured))
        listing.save(update_fields=["is_featured", "updated_at"])
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="listing_featured_toggled",
            summary=f"Estado destacado de '{listing.title}' cambiado a {listing.is_featured}.",
            actor=request.user,
            request=request,
            target_type="VehicleListing",
            target_id=str(listing.public_id),
        )
        return Response({"public_id": str(listing.public_id), "is_featured": listing.is_featured})


class AdminCategoryManageView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        return Response({"results": VehicleCategorySerializer(VehicleCategory.objects.all(), many=True).data})

    def post(self, request):
        ser = VehicleCategorySerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        cat = ser.save()
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="category_created",
            summary=f"Categoría de vehículo '{cat.name}' creada.",
            actor=request.user,
            request=request,
            target_type="VehicleCategory",
            target_id=cat.slug,
        )
        return Response(VehicleCategorySerializer(cat).data, status=status.HTTP_201_CREATED)


class AdminCategoryDetailView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, pk: int):
        cat = get_object_or_404(VehicleCategory, pk=pk)
        ser = VehicleCategorySerializer(instance=cat, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        cat = ser.save()
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="category_updated",
            summary=f"Categoría '{cat.name}' actualizada.",
            actor=request.user,
            request=request,
            target_type="VehicleCategory",
            target_id=cat.slug,
        )
        return Response(VehicleCategorySerializer(cat).data)

    def delete(self, request, pk: int):
        from django.db.models import ProtectedError

        cat = get_object_or_404(VehicleCategory, pk=pk)
        slug = cat.slug
        name = cat.name
        try:
            cat.delete()
        except ProtectedError:
            return Response(
                {
                    "error": {
                        "code": "category_in_use",
                        "message": "No puede eliminar una categoría con vehículos asociados; reasigne o elimine antes dichos vehículos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="category_deleted",
            summary=f"Categoría '{name}' eliminada.",
            actor=request.user,
            request=request,
            target_type="VehicleCategory",
            target_id=slug,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminBrandManageView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        published_by_brand = {
            row["brand_id"]: int(row["cnt"])
            for row in VehicleListing.objects.filter(status="published")
            .values("brand_id")
            .annotate(cnt=Count("id"))
        }
        brands = Brand.objects.prefetch_related("categories").all()
        return Response(
            {
                "results": BrandSerializer(
                    brands,
                    many=True,
                    context={"published_by_brand": published_by_brand},
                ).data
            }
        )

    def post(self, request):
        ser = BrandSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        brand = ser.save()
        cat_slugs = request.data.get("category_slugs", [])
        if isinstance(cat_slugs, list) and cat_slugs:
            brand.categories.set(VehicleCategory.objects.filter(slug__in=cat_slugs))
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="brand_created",
            summary=f"Marca '{brand.name}' añadida al catálogo.",
            actor=request.user,
            request=request,
            target_type="Brand",
            target_id=brand.slug,
        )
        return Response(BrandSerializer(brand).data, status=status.HTTP_201_CREATED)


class AdminBrandDetailView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, pk: int):
        brand = get_object_or_404(Brand, pk=pk)
        ser = BrandSerializer(instance=brand, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        brand = ser.save()
        cat_slugs = request.data.get("category_slugs")
        if isinstance(cat_slugs, list):
            brand.categories.set(VehicleCategory.objects.filter(slug__in=cat_slugs))
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="brand_updated",
            summary=f"Marca '{brand.name}' actualizada.",
            actor=request.user,
            request=request,
            target_type="Brand",
            target_id=brand.slug,
        )
        return Response(BrandSerializer(brand).data)

    def delete(self, request, pk: int):
        from django.db.models import ProtectedError

        brand = get_object_or_404(Brand, pk=pk)
        slug = brand.slug
        name = brand.name
        try:
            brand.delete()
        except ProtectedError:
            return Response(
                {
                    "error": {
                        "code": "brand_in_use",
                        "message": "No puede eliminar una marca con vehículos asociados; reasigne o elimine antes dichos vehículos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="brand_deleted",
            summary=f"Marca '{name}' eliminada.",
            actor=request.user,
            request=request,
            target_type="Brand",
            target_id=slug,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminDynamicAttributeManageView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        attrs = DynamicAttributeDefinition.objects.select_related("category").all()
        return Response({"results": DynamicAttributeDefinitionSerializer(attrs, many=True).data})

    def post(self, request):
        ser = DynamicAttributeDefinitionSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        attr = ser.save()
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="dynamic_attribute_created",
            summary=f"Atributo dinámico '{attr.category.slug}.{attr.key}' creado.",
            actor=request.user,
            request=request,
            target_type="DynamicAttributeDefinition",
            target_id=str(attr.pk),
        )
        return Response(DynamicAttributeDefinitionSerializer(attr).data, status=status.HTTP_201_CREATED)


class AdminDynamicAttributeDetailView(APIView):
    permission_classes = [make_permission_class("catalog.manage_schema")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, pk: int):
        attr = get_object_or_404(DynamicAttributeDefinition, pk=pk)
        ser = DynamicAttributeDefinitionSerializer(instance=attr, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        attr = ser.save()
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="dynamic_attribute_updated",
            summary=f"Atributo dinámico '{attr.category.slug}.{attr.key}' actualizado.",
            actor=request.user,
            request=request,
            target_type="DynamicAttributeDefinition",
            target_id=str(attr.pk),
        )
        return Response(DynamicAttributeDefinitionSerializer(attr).data)

    def delete(self, request, pk: int):
        attr = get_object_or_404(DynamicAttributeDefinition, pk=pk)
        attr_id = str(attr.pk)
        attr_key = f"{attr.category.slug}.{attr.key}"
        attr.delete()
        invalidate_catalog_metadata_cache()
        record_audit_event(
            domain="catalog",
            action="dynamic_attribute_deleted",
            summary=f"Atributo dinámico '{attr_key}' eliminado.",
            actor=request.user,
            request=request,
            target_type="DynamicAttributeDefinition",
            target_id=attr_id,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


def _neutralize_csv_formula_input(raw: str) -> str:
    """Elimina prefijos de inyección de fórmulas CSV/Excel (=, +, -, @, tabulador, retorno)."""
    cleaned = str(raw or "").strip()
    while cleaned and cleaned[0] in ("=", "+", "-", "@", "\t", "\r"):
        cleaned = cleaned[1:].strip()
    return cleaned


def _escape_csv_formula_output(raw: str) -> str:
    sval = str(raw or "")
    if sval and sval[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{sval}"
    return sval


class SellerListingCsvImportView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not request.user.has_platform_perm("marketplace.create_listings"):
            return Response(
                {
                    "error": {
                        "code": "seller_permission_required",
                        "message": "Su cuenta debe disponer de permisos de vendedor para importar inventario.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        mods = get_published_section("modules_features")
        ops = get_published_section("operational")
        if not mods.get("user_listing_publication", True) or ops.get("read_only_marketplace", False):
            return Response(
                {
                    "error": {
                        "code": "publication_disabled",
                        "message": "La importación de anuncios está temporalmente deshabilitada.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        uploaded = request.FILES.get("file")
        if uploaded is None:
            return Response(
                {"error": {"code": "missing_csv", "message": "Adjunte un archivo CSV en el campo 'file'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if uploaded.size > 2 * 1024 * 1024:
            return Response(
                {"error": {"code": "csv_too_large", "message": "El archivo CSV no puede superar 2 MB."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            text_content = uploaded.read().decode("utf-8-sig")
        except UnicodeDecodeError:
            return Response(
                {"error": {"code": "invalid_encoding", "message": "El archivo CSV debe estar codificado en UTF-8."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reader = csv.DictReader(io.StringIO(text_content))
        created_ids: list[str] = []
        row_errors: list[dict[str, object]] = []

        for idx, row in enumerate(reader, start=2):
            if idx > 102:
                row_errors.append({"row": idx, "error": "Máximo 100 vehículos por lote CSV."})
                break

            try:
                check_seller_listing_quota(request.user)
                payload = {
                    "category_slug": _neutralize_csv_formula_input(row.get("category_slug", "")),
                    "brand_slug": _neutralize_csv_formula_input(row.get("brand_slug", "")),
                    "model_name": _neutralize_csv_formula_input(row.get("model_name", "")),
                    "title": _neutralize_csv_formula_input(row.get("title", "")),
                    "year": int(str(row.get("year", "0")).strip()),
                    "price_eur": int(str(row.get("price_eur", "0")).strip()),
                    "mileage_km": int(str(row.get("mileage_km", "0")).strip() or "0"),
                    "power_cv": int(str(row.get("power_cv", "100")).strip() or "100"),
                    "fuel_type": _neutralize_csv_formula_input(row.get("fuel_type", "gasolina")),
                    "transmission": _neutralize_csv_formula_input(row.get("transmission", "automatico")),
                    "color": _neutralize_csv_formula_input(row.get("color", "")),
                    "province": _neutralize_csv_formula_input(row.get("province", "")),
                    "city": _neutralize_csv_formula_input(row.get("city", "")),
                    "description": _neutralize_csv_formula_input(row.get("description", "")),
                    "commercial_tags": [],
                    "dynamic_attributes": {},
                }
                # Para atributos dinámicos obligatorios no enviados en CSV básico, usar primera opción válida si existe
                cat_obj = VehicleCategory.objects.filter(slug=payload["category_slug"], is_active=True).first()
                if cat_obj is not None:
                    dyn_defaults: dict[str, object] = {}
                    for attr_def in cat_obj.attribute_definitions.filter(is_active=True, is_required=True):
                        csv_val = _neutralize_csv_formula_input(row.get(attr_def.key, ""))
                        if csv_val:
                            dyn_defaults[attr_def.key] = csv_val
                        elif attr_def.field_type == "select" and attr_def.options:
                            dyn_defaults[attr_def.key] = attr_def.options[0]
                        elif attr_def.field_type == "number":
                            dyn_defaults[attr_def.key] = int(attr_def.min_value or 100)
                        else:
                            dyn_defaults[attr_def.key] = "Estándar"
                    payload["dynamic_attributes"] = dyn_defaults

                ser = VehicleListingWriteSerializer(data=payload, context={"request": request})
                ser.is_valid(raise_exception=True)
                v = ser.validated_data
                listing = VehicleListing.objects.create(
                    owner=request.user,
                    category=v["category_obj"],
                    brand=v["brand_obj"],
                    model_name=v["model_name"],
                    title=v["title"],
                    year=v["year"],
                    price_eur=v["price_eur"],
                    mileage_km=v["mileage_km"],
                    power_cv=v["power_cv"],
                    fuel_type=v["fuel_type"],
                    transmission=v["transmission"],
                    color=v["color"],
                    province=v["province"],
                    city=v["city"],
                    description=v["description"],
                    commercial_tags=v["commercial_tags"],
                    dynamic_attributes=v["dynamic_attributes"],
                    status="draft",
                )
                created_ids.append(str(listing.public_id))
            except Exception as exc:  # noqa: BLE001
                row_errors.append({"row": idx, "error": str(exc)[:220]})

        record_audit_event(
            domain="catalog",
            action="seller_csv_imported",
            summary=f"Importación CSV completada: {len(created_ids)} vehículos creados, {len(row_errors)} incidencias.",
            actor=request.user,
            request=request,
        )
        return Response(
            {
                "imported_count": len(created_ids),
                "created_public_ids": created_ids,
                "errors": row_errors,
            },
            status=status.HTTP_201_CREATED if created_ids else status.HTTP_400_BAD_REQUEST,
        )


class SellerListingCsvExportView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = (
            VehicleListing.objects.filter(owner=request.user)
            .select_related("category", "brand")
            .order_by("-created_at")
        )
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "public_id",
                "status",
                "category_slug",
                "brand_slug",
                "model_name",
                "title",
                "year",
                "price_eur",
                "mileage_km",
                "power_cv",
                "fuel_type",
                "transmission",
                "province",
                "city",
            ]
        )
        rows_list = list(qs)
        for item in rows_list:
            writer.writerow(
                [
                    str(item.public_id),
                    item.status,
                    _escape_csv_formula_output(item.category.slug),
                    _escape_csv_formula_output(item.brand.slug),
                    _escape_csv_formula_output(item.model_name),
                    _escape_csv_formula_output(item.title),
                    item.year,
                    item.price_eur,
                    item.mileage_km,
                    item.power_cv,
                    _escape_csv_formula_output(item.fuel_type),
                    _escape_csv_formula_output(item.transmission),
                    _escape_csv_formula_output(item.province),
                    _escape_csv_formula_output(item.city),
                ]
            )

        csv_text = buf.getvalue()
        if str(request.query_params.get("enc_csv", "")).strip() == "1":
            return Response(
                {
                    "filename": "inventario_vertice_motors.csv",
                    "rows_count": len(rows_list),
                    "csv_content": csv_text,
                },
                status=status.HTTP_200_OK,
            )

        resp = HttpResponse(csv_text.encode(), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="inventario_vertice_motors.csv"'
        return resp


class AdminAnalyticsOverviewView(APIView):
    """Resumen ejecutivo 100 % funcional y comercial (sin colas asíncronas ni primitivas criptográficas)."""

    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        from django.core.cache import cache
        from django.db import connection
        from django.db.models import Exists, OuterRef

        from apps.audit.models import AuditLog
        from apps.audit.serializers import AuditLogSerializer
        from apps.notifications.models import SavedSearchAlert

        can_view_audit = request.user.has_platform_perm("audit.view_logs")
        cache_key = "vertice:admin_analytics_overview:v1"
        cached_core = cache.get(cache_key)

        if cached_core is None:
            inv_agg = VehicleListing.objects.aggregate(
                total=Count("id"),
                published=Count("id", filter=Q(status="published")),
                featured_published=Count("id", filter=Q(status="published", is_featured=True)),
                without_photos=Count(
                    "id",
                    filter=Q(status="published")
                    & ~Exists(ListingImage.objects.filter(listing_id=OuterRef("pk"))),
                ),
                pending_moderation=Count("id", filter=Q(status="pending_moderation")),
                sold=Count("id", filter=Q(status="sold")),
                avg_price_eur=Avg("price_eur", filter=Q(status="published")),
                portfolio_value_eur=Sum("price_eur", filter=Q(status="published")),
            )

            published_without_photos = int(inv_agg["without_photos"] or 0)
            pending_mod_cnt = int(inv_agg["pending_moderation"] or 0)
            priority_queue = (
                [
                    {
                        "public_id": str(item.public_id),
                        "title": item.title,
                        "slug": item.slug,
                        "price_eur": int(item.price_eur),
                        "city": item.city,
                        "seller_name": item.owner.full_name or item.owner.email,
                        "created_at": item.created_at.isoformat(),
                    }
                    for item in VehicleListing.objects.filter(status="pending_moderation")
                    .select_related("owner")
                    .only(
                        "id",
                        "public_id",
                        "title",
                        "slug",
                        "price_eur",
                        "city",
                        "created_at",
                        "owner__id",
                        "owner__full_name",
                        "owner__email",
                    )
                    .order_by("created_at")[:5]
                ]
                if pending_mod_cnt > 0
                else []
            )

            published_total = int(inv_agg["published"] or 0)
            raw_categories = list(
                VehicleCategory.objects.filter(is_active=True)
                .annotate(published_count=Count("listings", filter=Q(listings__status="published")))
                .values("name", "published_count")
            )
            by_category = []
            for row in raw_categories:
                share_pct = int(round((row["published_count"] * 100) / published_total)) if published_total > 0 else 0
                by_category.append(
                    {
                        "name": row["name"],
                        "published_count": row["published_count"],
                        "share_pct": share_pct,
                        "bar_width_pct": max(4, min(100, share_pct)),
                    }
                )

            inq_tbl = connection.ops.quote_name(SellerContactRequest._meta.db_table)
            appt_tbl = connection.ops.quote_name(ViewingAppointment._meta.db_table)
            user_tbl = connection.ops.quote_name(User._meta.db_table)
            rep_tbl = connection.ops.quote_name(ListingAbuseReport._meta.db_table)
            alerts_tbl = connection.ops.quote_name(SavedSearchAlert._meta.db_table)
            brands_tbl = connection.ops.quote_name(Brand._meta.db_table)
            attrs_tbl = connection.ops.quote_name(DynamicAttributeDefinition._meta.db_table)

            with connection.cursor() as cur:
                cur.execute(
                    "SELECT "  # nosec B608 - solo se interpolan nombres de tabla/columna citados por el ORM
                    f"(SELECT COUNT(*) FROM {inq_tbl}), "
                    f"(SELECT COUNT(*) FROM {inq_tbl} WHERE status = %s AND replied_at IS NULL), "
                    f"(SELECT COUNT(*) FROM {inq_tbl} WHERE status IN (%s, %s) OR replied_at IS NOT NULL), "
                    f"(SELECT COUNT(*) FROM {appt_tbl}), "
                    f"(SELECT COUNT(*) FROM {appt_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {appt_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {appt_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {user_tbl} WHERE role_slug = %s AND account_status = %s AND is_active = %s), "
                    f"(SELECT COUNT(*) FROM {user_tbl} WHERE role_slug = %s AND account_status = %s AND is_active = %s), "
                    f"(SELECT COUNT(*) FROM {user_tbl} WHERE account_status = %s), "
                    f"(SELECT COUNT(*) FROM {rep_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {rep_tbl} WHERE status <> %s), "
                    f"(SELECT COUNT(*) FROM {alerts_tbl} WHERE is_active = %s), "
                    f"(SELECT COUNT(*) FROM {brands_tbl} WHERE is_active = %s), "
                    f"(SELECT COUNT(*) FROM {attrs_tbl} WHERE is_active = %s)",
                    [
                        "new",
                        "answered",
                        "replied",
                        "pending",
                        "confirmed",
                        "completed",
                        "user",
                        "active",
                        True,
                        "admin",
                        "active",
                        True,
                        "suspended",
                        "open",
                        "open",
                        True,
                        True,
                        True,
                    ],
                )
                (
                    raw_inq_total,
                    raw_inq_new,
                    raw_inq_answered,
                    raw_appt_total,
                    raw_appt_pending,
                    raw_appt_confirmed,
                    raw_appt_completed,
                    raw_active_users,
                    raw_active_admins,
                    raw_sanctioned_users,
                    raw_rep_open,
                    raw_rep_resolved,
                    active_alerts_cnt,
                    active_brands_cnt,
                    dyn_attrs_cnt,
                ) = cur.fetchone()

            inq_total = int(raw_inq_total or 0)
            inq_answered = int(raw_inq_answered or 0)
            response_rate_pct = int(round((inq_answered * 100) / inq_total)) if inq_total > 0 else 100
            active_users_cnt = int(raw_active_users or 0)
            inq_agg = {"new_count": int(raw_inq_new or 0)}
            appt_agg = {
                "total": int(raw_appt_total or 0),
                "pending": int(raw_appt_pending or 0),
                "confirmed": int(raw_appt_confirmed or 0),
                "completed": int(raw_appt_completed or 0),
            }
            user_agg = {
                "active_admins": int(raw_active_admins or 0),
                "sanctioned_users": int(raw_sanctioned_users or 0),
            }
            rep_agg = {
                "open_cnt": int(raw_rep_open or 0),
                "resolved_cnt": int(raw_rep_resolved or 0),
            }

            recent_audit_rows = AuditLogSerializer(AuditLog.objects.defer("metadata")[:6], many=True).data

            cached_core = {
                "payload": {
                    "inventory": {
                        "total": inv_agg["total"] or 0,
                        "published": published_total,
                        "pendingModeration": pending_mod_cnt,
                        "sold": inv_agg["sold"] or 0,
                        "avgPublishedPriceEur": int(round(inv_agg["avg_price_eur"] or 0)),
                        "publishedPortfolioValueEur": int(inv_agg["portfolio_value_eur"] or 0),
                        "byCategory": by_category,
                    },
                    "inquiries": {
                        "total": inq_total,
                        "new": inq_agg["new_count"] or 0,
                        "answered": inq_answered,
                        "responseRatePct": response_rate_pct,
                        "activeSavedSearchAlerts": int(active_alerts_cnt or 0),
                    },
                    "appointments": {
                        "total": appt_agg["total"] or 0,
                        "pending": appt_agg["pending"] or 0,
                        "confirmed": appt_agg["confirmed"] or 0,
                        "completed": appt_agg["completed"] or 0,
                    },
                    "community": {
                        "activeUsers": active_users_cnt,
                        "activeAdmins": int(user_agg["active_admins"] or 0),
                        "sanctionedUsers": int(user_agg["sanctioned_users"] or 0),
                        "activeBuyers": active_users_cnt,
                        "activeSellers": active_users_cnt,
                        "openAbuseReports": int(rep_agg["open_cnt"] or 0),
                        "resolvedAbuseReports": int(rep_agg["resolved_cnt"] or 0),
                    },
                    "catalogHealth": {
                        "featuredPublished": int(inv_agg["featured_published"] or 0),
                        "listingsWithoutPhotos": published_without_photos,
                        "activeBrands": int(active_brands_cnt or 0),
                        "dynamicAttributes": int(dyn_attrs_cnt or 0),
                    },
                    "marketMix": self._compute_market_mix(
                        published_total=published_total,
                        has_inquiries=(inq_total > 0),
                    ),
                    "priorityQueue": priority_queue,
                },
                "recent_audit_rows": recent_audit_rows,
            }
            cache.set(cache_key, cached_core, timeout=30)

        response_payload = {
            **cached_core["payload"],
            "recentActivity": cached_core["recent_audit_rows"] if can_view_audit else [],
        }
        if str(request.query_params.get("include_communications", "")).lower() in ("1", "true"):
            # Bandeja comercial en la misma respuesta: el enlace directo «?tab=analytics&inbox=…»
            # se resuelve con 1 sola petición en lugar de 2.
            response_payload["communications"] = build_admin_communications_payload()

        return Response(
            response_payload
        )

    @staticmethod
    def _compute_market_mix(*, published_total: int, has_inquiries: bool = True) -> dict[str, Any]:
        from apps.catalog.calculators import compute_dgt_environmental_badge

        fuel_labels = {
            "gasolina": "Gasolina",
            "diesel": "Diésel",
            "hibrido": "Híbrido",
            "hibrido_enchufable": "Híbrido enchufable",
            "electrico": "Eléctrico",
        }
        grouped_rows = (
            VehicleListing.objects.filter(status="published")
            .values("category__slug", "fuel_type", "year")
            .annotate(cnt=Count("id"))
            if published_total > 0
            else []
        )
        eco_zero = 0
        counts_by_fuel: dict[str, int] = {}
        for row in grouped_rows:
            cnt = int(row["cnt"] or 0)
            f_key = str(row["fuel_type"] or "gasolina").strip().lower()
            counts_by_fuel[f_key] = counts_by_fuel.get(f_key, 0) + cnt
            badge = compute_dgt_environmental_badge(
                category_slug=str(row["category__slug"] or "coches"),
                fuel_type=f_key,
                year=int(row["year"] or 2020),
            )
            if badge.get("code") in ("0", "ECO"):
                eco_zero += cnt

        by_fuel = []
        for f_key, cnt in sorted(counts_by_fuel.items(), key=lambda r: (-r[1], r[0])):
            sh = int(round((cnt * 100) / published_total)) if published_total > 0 else 0
            by_fuel.append(
                {
                    "fuel_type": f_key,
                    "label": fuel_labels.get(f_key, f_key.capitalize()),
                    "published_count": cnt,
                    "share_pct": sh,
                    "bar_width_pct": max(6, min(100, sh)),
                }
            )

        top_row = (
            VehicleListing.objects.filter(status="published")
            .annotate(inq_cnt=Count("inquiries"))
            .filter(inq_cnt__gt=0)
            .order_by("-inq_cnt", "-published_at")
            .values("title", "slug", "inq_cnt")
            .first()
            if (published_total > 0 and has_inquiries)
            else None
        )
        top_inquired = (
            {
                "title": top_row["title"],
                "slug": top_row["slug"],
                "inquiries_count": int(top_row["inq_cnt"]),
            }
            if top_row
            else None
        )

        return {
            "ecoAndZeroPublished": eco_zero,
            "ecoAndZeroSharePct": int(round((eco_zero * 100) / published_total)) if published_total > 0 else 0,
            "byFuelType": by_fuel,
            "topInquiredListing": top_inquired,
        }


def build_admin_communications_payload(
    *,
    inquiry_limit: int = 20,
    appointment_limit: int = 20,
    include_summary: bool = False,
    inquiry_page: int = 1,
    inquiry_scope: str = "active",
) -> dict:
    """Consultas comerciales y citas concertadas listas para supervisión ejecutiva.

    Reutilizable por ``GET /admin/operations/communications/`` y por el resumen ejecutivo
    (``/admin/analytics/overview/?include_communications=1``) para abrir la bandeja en 1 sola petición.
    """
    from apps.catalog.models import SellerContactRequest, ViewingAppointment

    appointment_kind_labels = {
        "visita_presencial": "Visita presencial",
        "prueba_dinamica": "Prueba dinámica",
        "videollamada": "Videollamada",
    }
    appointment_status_labels = {
        "pending": "Pendiente de confirmar",
        "confirmed": "Confirmada",
        "cancelled": "Cancelada",
        "completed": "Realizada",
    }

    from django.core.paginator import Paginator

    if inquiry_scope == "deleted":
        inquiry_base = SellerContactRequest.all_objects.filter(deleted_at__isnull=False)
    elif inquiry_scope == "all":
        inquiry_base = SellerContactRequest.all_objects.all()
    else:
        inquiry_base = SellerContactRequest.objects.all()

    inquiry_qs = inquiry_base.select_related("listing").order_by("-created_at")
    if inquiry_limit <= 0:
        inquiry_paginator = None
        inquiry_page_obj = None
        inquiry_rows = []
        inquiry_page_number = 1
        inquiry_pages = 0
        inquiry_count = inquiry_qs.count()
        inquiry_next = False
        inquiry_previous = False
    else:
        inquiry_paginator = Paginator(inquiry_qs, min(200, inquiry_limit))
        inquiry_page_obj = inquiry_paginator.get_page(max(1, int(inquiry_page or 1)))
        inquiry_rows = list(inquiry_page_obj.object_list)
        inquiry_page_number = inquiry_page_obj.number
        inquiry_pages = inquiry_paginator.num_pages
        inquiry_count = inquiry_paginator.count
        inquiry_next = inquiry_page_obj.has_next()
        inquiry_previous = inquiry_page_obj.has_previous()
    inquiries = SellerContactRequestReadSerializer(inquiry_rows, many=True).data
    inquiry_agg = inquiry_base.aggregate(
        total=Count("id"),
        new=Count("id", filter=Q(status="new")),
        pending=Count("id", filter=Q(status__in=("new", "read"))),
        answered=Count("id", filter=Q(status="answered")),
    )

    appointments = [
        {
            "public_id": str(appt.public_id),
            "listing_title": appt.listing.title,
            "listing_slug": appt.listing.slug,
            "requester_name": appt.requester_name,
            "appointment_kind_label": appointment_kind_labels.get(appt.appointment_kind, "Visita"),
            "scheduled_for": appt.scheduled_for.isoformat(),
            "status": appt.status,
            "status_label": appointment_status_labels.get(appt.status, appt.status),
            "created_at": appt.created_at.isoformat(),
        }
        for appt in ViewingAppointment.objects.select_related("listing")
        .only(
            "id",
            "public_id",
            "requester_name",
            "appointment_kind",
            "scheduled_for",
            "status",
            "created_at",
            "listing_id",
            "listing__id",
            "listing__title",
            "listing__slug",
        )
        .order_by("-created_at")[:appointment_limit]
    ]

    payload: dict = {"inquiries": inquiries, "appointments": appointments}
    if include_summary:
        payload.update(
            {
                "inquiry_page": inquiry_page_number,
                "inquiry_pages": inquiry_pages,
                "inquiry_count": inquiry_count,
                "inquiry_next": inquiry_next,
                "inquiry_previous": inquiry_previous,
                "inquiry_scope": inquiry_scope,
            }
        )
        payload["summary"] = {
            "total_count": int(inquiry_agg["total"] or 0),
            "new_count": int(inquiry_agg["new"] or 0),
            "pending_count": int(inquiry_agg["pending"] or 0),
            "answered_count": int(inquiry_agg["answered"] or 0),
        }
    return payload


class AdminOperationsCommunicationsView(APIView):
    """Bandeja administrativa de consultas comerciales y citas concertadas."""

    permission_classes = [make_permission_class("moderation.review_listings")]

    def get(self, request):
        try:
            limit = int(request.query_params.get("limit", 100))
        except (TypeError, ValueError):
            limit = 100
        limit = max(1, min(200, limit))
        include_summary = str(request.query_params.get("include_summary", "")).lower() in ("1", "true")
        try:
            inquiry_page = int(request.query_params.get("page", "1"))
        except (TypeError, ValueError):
            inquiry_page = 1
        inquiry_scope = str(request.query_params.get("inquiry_scope", "active")).strip()
        if inquiry_scope not in ("active", "deleted", "all"):
            inquiry_scope = "active"
        return Response(
            build_admin_communications_payload(
                inquiry_limit=limit,
                appointment_limit=limit,
                include_summary=include_summary,
                inquiry_page=inquiry_page,
                inquiry_scope=inquiry_scope,
            )
        )


class AdminOperationAppointmentBulkConfirmView(APIView):
    """Confirma en 1 clic todas las citas pendientes de la exposición y avisa a cada solicitante."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]
    MAX_BULK_IDS = 50

    def post(self, request):
        from apps.catalog.models import ViewingAppointment as _Appointment

        pending_qs = _Appointment.objects.filter(status="pending").select_related("listing")
        raw_ids = request.data.get("public_ids")
        if raw_ids is not None:
            if not isinstance(raw_ids, list) or not raw_ids:
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Seleccione al menos una cita para confirmar.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            pending_qs = pending_qs.filter(public_id__in=[str(i) for i in raw_ids][: self.MAX_BULK_IDS])

        targets = list(pending_qs[: self.MAX_BULK_IDS])
        if not targets:
            return Response({"confirmed_count": 0, "pending_remaining": 0}, status=status.HTTP_200_OK)

        from apps.notifications.models import InAppNotification

        with transaction.atomic():
            _Appointment.objects.filter(pk__in=[a.pk for a in targets]).update(status="confirmed")
            InAppNotification.objects.bulk_create(
                [
                    InAppNotification(
                        recipient_id=a.requester_user_id,
                        category="system",
                        title=f"Cita confirmada: {a.listing.title}"[:180],
                        body=f"Su cita para '{a.listing.title}' ha quedado confirmada por la exposición.",
                        action_url=f"/vehiculo/{a.listing.slug}",
                    )
                    for a in targets
                    if a.requester_user_id
                ]
            )
            record_audit_event(
                domain="moderation",
                action="admin_appointments_bulk_confirmed",
                summary=f"{len(targets)} cita(s) de exposición confirmadas en una sola operación.",
                actor=request.user,
                request=request,
                target_type="ViewingAppointment",
                metadata={"confirmed_count": len(targets)},
            )

        return Response(
            {
                "confirmed_count": len(targets),
                "pending_remaining": _Appointment.objects.filter(status="pending").count(),
            },
            status=status.HTTP_200_OK,
        )


class AdminOperationAppointmentUpdateView(APIView):
    """Gestión directa por administración de citas de exposición (confirmar, completar o cancelar)."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, public_id):
        appt = get_object_or_404(ViewingAppointment.objects.select_related("listing", "requester_user"), public_id=public_id)
        new_status = str(request.data.get("status", "")).strip()
        seller_response = str(request.data.get("seller_response", "")).strip()[:600]

        allowed_statuses = {
            "confirmed": "Confirmada",
            "completed": "Realizada",
            "cancelled": "Cancelada",
        }
        if new_status not in allowed_statuses:
            return Response(
                {
                    "error": {
                        "code": "invalid_appointment_status",
                        "message": "El estado debe ser confirmada, realizada o cancelada.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            appt.status = new_status
            if seller_response:
                appt.seller_response = seller_response
            appt.save(update_fields=["status", "seller_response"] if seller_response else ["status"])

            if appt.requester_user_id:
                from apps.notifications.models import InAppNotification

                InAppNotification.objects.create(
                    recipient=appt.requester_user,
                    category="system",
                    title=f"Cita {allowed_statuses[new_status].lower()}: {appt.listing.title}"[:180],
                    body=(
                        seller_response
                        or f"El estado de su cita para '{appt.listing.title}' es ahora: {allowed_statuses[new_status]}."
                    ),
                    action_url=f"/vehiculo/{appt.listing.slug}",
                )

            record_audit_event(
                domain="moderation",
                action="admin_appointment_updated",
                summary=f"Cita '{appt.public_id}' actualizada a '{allowed_statuses[new_status]}' desde administración.",
                actor=request.user,
                request=request,
                target_type="ViewingAppointment",
                target_id=str(appt.public_id),
                metadata={"status": new_status},
            )

        return Response(
            {
                "public_id": str(appt.public_id),
                "status": appt.status,
                "status_label": allowed_statuses[new_status],
                "seller_response": appt.seller_response,
            }
        )


class AdminOperationInquiryUpdateView(APIView):
    """Gestión directa por administración del estado de atención de consultas comerciales."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, pk: int):
        inquiry = get_object_or_404(SellerContactRequest.objects.select_related("listing"), pk=pk)
        new_status = str(request.data.get("status", "")).strip()
        status_labels = {
            "read": "Leída",
            "answered": "Respondida",
            "archived": "Archivada",
        }
        if new_status not in status_labels:
            return Response(
                {
                    "error": {
                        "code": "invalid_inquiry_status",
                        "message": "El estado debe ser leída, respondida o archivada.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            inquiry.status = new_status
            update_fields = ["status"]
            if new_status == "answered" and inquiry.replied_at is None:
                inquiry.replied_at = timezone.now()
                update_fields.append("replied_at")
            inquiry.save(update_fields=update_fields)

            record_audit_event(
                domain="moderation",
                action="admin_inquiry_updated",
                summary=f"Consulta comercial #{inquiry.pk} marcada como '{status_labels[new_status]}'.",
                actor=request.user,
                request=request,
                target_type="SellerContactRequest",
                target_id=str(inquiry.pk),
                metadata={"status": new_status},
            )

        return Response(
            {
                "id": inquiry.pk,
                "status": inquiry.status,
                "status_label": status_labels[new_status],
            }
        )


class AdminOperationInquiryDeleteView(APIView):
    """Borrado lógico de una consulta: deja de mostrarse pero puede restaurarse."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request, pk: int):
        inquiry = get_object_or_404(SellerContactRequest.all_objects.select_related("listing"), pk=pk)
        if inquiry.deleted_at is None:
            inquiry.deleted_at = timezone.now()
            inquiry.deleted_by = request.user
            inquiry.save(update_fields=["deleted_at", "deleted_by"])
            record_audit_event(
                domain="moderation",
                action="admin_inquiry_soft_deleted",
                summary=f"Consulta comercial #{inquiry.pk} enviada a la papelera.",
                actor=request.user,
                request=request,
                target_type="SellerContactRequest",
                target_id=str(inquiry.pk),
            )
        return Response(
            {"id": inquiry.pk, "deleted": True, "deleted_at": inquiry.deleted_at.isoformat()}
        )


class AdminOperationInquiryRestoreView(APIView):
    """Restaura una consulta enviada a la papelera lógica."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request, pk: int):
        inquiry = get_object_or_404(SellerContactRequest.all_objects.select_related("listing"), pk=pk)
        if inquiry.deleted_at is not None:
            inquiry.deleted_at = None
            inquiry.deleted_by = None
            inquiry.save(update_fields=["deleted_at", "deleted_by"])
            record_audit_event(
                domain="moderation",
                action="admin_inquiry_restored",
                summary=f"Consulta comercial #{inquiry.pk} restaurada desde la papelera.",
                actor=request.user,
                request=request,
                target_type="SellerContactRequest",
                target_id=str(inquiry.pk),
            )
        return Response({"id": inquiry.pk, "deleted": False, "deleted_at": None})


class AdminOperationInquiryBulkAnswerView(APIView):
    """Cierra en 1 clic toda la bandeja de consultas comerciales pendientes de atender."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]
    MAX_BULK_IDS = 50

    def post(self, request):
        from apps.catalog.models import SellerContactRequest as _Inquiry

        pending_qs = _Inquiry.objects.filter(status__in=("new", "read"))
        raw_ids = request.data.get("ids")
        if raw_ids is not None:
            if not isinstance(raw_ids, list) or not raw_ids:
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Seleccione al menos una consulta para marcar como atendida.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                clean_ids = sorted({int(item) for item in raw_ids})[: self.MAX_BULK_IDS]
            except (TypeError, ValueError):
                return Response(
                    {
                        "error": {
                            "code": "invalid_bulk_selection",
                            "message": "Los identificadores de consulta no son válidos.",
                        }
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            pending_qs = pending_qs.filter(pk__in=clean_ids)

        now = timezone.now()
        with transaction.atomic():
            updated = pending_qs.update(status="answered", replied_at=now)
            if updated:
                record_audit_event(
                    domain="moderation",
                    action="admin_inquiries_bulk_answered",
                    summary=f"{updated} consulta(s) comercial(es) marcadas como atendidas en una sola operación.",
                    actor=request.user,
                    request=request,
                    target_type="SellerContactRequest",
                    metadata={"answered_count": updated},
                )

        return Response(
            {
                "answered_count": updated,
                "pending_remaining": _Inquiry.objects.filter(status__in=("new", "read")).count(),
            },
            status=status.HTTP_200_OK,
        )


class PublicAppointmentCreateView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ContactInquiryThrottle]

    def post(self, request, slug: str):
        mods = get_published_section("modules_features")
        if not mods.get("appointment_booking", True):
            return Response(
                {"error": {"code": "appointments_disabled", "message": "La reserva de citas está temporalmente desactivada."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        listing = get_object_or_404(VehicleListing.objects.select_related("owner"), slug=slug, status="published")

        def _book() -> Response:
            ser = ViewingAppointmentCreateSerializer(data=request.data)
            ser.is_valid(raise_exception=True)
            d = ser.validated_data

            with transaction.atomic():
                occupied = ViewingAppointment.objects.filter(
                    listing=listing,
                    scheduled_for=d["scheduled_for"],
                    status__in=("pending", "confirmed"),
                ).exists()
                if occupied:
                    return Response(
                        {
                            "error": {
                                "code": "slot_unavailable",
                                "message": "Ese tramo horario ya está reservado para este vehículo. Seleccione otra hora.",
                            }
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                appt = ViewingAppointment.objects.create(
                    listing=listing,
                    requester_user=request.user if (request.user and request.user.is_authenticated) else None,
                    appointment_kind=d["appointment_kind"],
                    scheduled_for=d["scheduled_for"],
                    requester_name=d["requester_name"],
                    requester_email=d["requester_email"],
                    requester_phone=d.get("requester_phone", ""),
                    notes=d.get("notes", ""),
                )

            from apps.notifications.services import emit_user_notification

            emit_user_notification(
                recipient=listing.owner,
                category="appointment_requested",
                title=f"Nueva solicitud de cita para '{listing.title}'",
                body=f"{appt.requester_name} ha solicitado {appt.get_appointment_kind_display()} para {appt.scheduled_for:%d/%m/%Y %H:%M}.",
                action_url="/mi-cuenta?tab=inquiries",
                metadata={"appointment_public_id": str(appt.public_id)},
            )
            record_audit_event(
                domain="catalog",
                action="appointment_requested",
                summary=f"Cita previa solicitada sobre '{listing.title}'.",
                request=request,
                target_type="ViewingAppointment",
                target_id=str(appt.public_id),
            )
            from apps.catalog.calculators import build_appointment_ics_payload

            ics_info = build_appointment_ics_payload(appt)
            resp_data = dict(ViewingAppointmentReadSerializer(appt).data)
            resp_data["reference_code"] = f"VM-CITA-{str(appt.public_id).split('-')[0].upper()}"
            resp_data["ics_filename"] = ics_info["filename"]
            resp_data["ics_content"] = ics_info["ics_content"]
            return Response(resp_data, status=status.HTTP_201_CREATED)

        return execute_with_idempotency(request, f"appointment:{listing.slug}", _book)


class MyAppointmentListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        items = list(
            ViewingAppointment.objects.filter(requester_user=request.user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")[:150]
        )
        summary = {
            "total_count": len(items),
            "pending_count": sum(1 for a in items if a.status == "pending"),
            "confirmed_count": sum(1 for a in items if a.status == "confirmed"),
            "cancelled_count": sum(1 for a in items if a.status == "cancelled"),
        }
        return Response({"summary": summary, "results": ViewingAppointmentReadSerializer(items, many=True).data})


class MyAppointmentCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, public_id: str):
        appt = get_object_or_404(
            ViewingAppointment.objects.select_related("listing", "listing__owner"),
            public_id=public_id,
            requester_user=request.user,
        )
        if appt.status != "cancelled":
            appt.status = "cancelled"
            appt.save(update_fields=["status", "updated_at"])

            from apps.notifications.services import emit_user_notification

            emit_user_notification(
                recipient=appt.listing.owner,
                category="system",
                title=f"Cita cancelada por el interesado: {appt.listing.title}",
                body=f"El interesado ha liberado el tramo horario del {appt.scheduled_for:%d/%m/%Y %H:%M}.",
                action_url="/mi-cuenta?tab=inquiries",
                metadata={"appointment_public_id": str(appt.public_id), "status": "cancelled"},
            )
            record_audit_event(
                domain="catalog",
                action="appointment_cancelled_by_requester",
                summary=f"Cita '{appt.public_id}' cancelada por su solicitante.",
                actor=request.user,
                request=request,
                target_type="ViewingAppointment",
                target_id=str(appt.public_id),
            )
        return Response(ViewingAppointmentReadSerializer(appt).data, status=status.HTTP_200_OK)


class MyInquiryListView(APIView):
    """Bandeja personal del comprador con las consultas que envió y las respuestas descifradas de cada vendedor."""

    permission_classes = [IsAuthenticated]
    default_page_size = 100
    max_page_size = 100

    def get(self, request):
        owner_filter = Q(sender_user=request.user)
        if request.user.email_verified and request.user.email:
            owner_filter |= Q(sender_user__isnull=True, sender_email__iexact=request.user.email)
        inquiries = (
            SellerContactRequest.objects.filter(owner_filter)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")
            .order_by("-created_at")
        )
        try:
            page_size = int(request.query_params.get("page_size", self.default_page_size))
        except (TypeError, ValueError):
            page_size = self.default_page_size
        page_size = max(1, min(self.max_page_size, page_size))
        try:
            requested_page = int(request.query_params.get("page", 1))
        except (TypeError, ValueError):
            requested_page = 1
        paginator = Paginator(inquiries, page_size)
        page = paginator.get_page(max(1, requested_page))
        total_count = paginator.count
        answered_count = inquiries.filter(Q(replied_at__isnull=False) | Q(status="answered")).count()
        summary = {
            "total_count": total_count,
            "answered_count": answered_count,
            "awaiting_reply_count": max(0, total_count - answered_count),
        }
        return Response(
            {
                "summary": summary,
                "results": SellerContactRequestReadSerializer(list(page.object_list), many=True).data,
                "page": page.number,
                "pages": paginator.num_pages,
                "count": total_count,
                "next": page.has_next(),
                "previous": page.has_previous(),
            }
        )


class SellerAppointmentListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        items = list(
            ViewingAppointment.objects.filter(listing__owner=request.user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")[:150]
        )
        summary = {
            "total_count": len(items),
            "pending_count": sum(1 for a in items if a.status == "pending"),
            "confirmed_count": sum(1 for a in items if a.status == "confirmed"),
            "cancelled_count": sum(1 for a in items if a.status == "cancelled"),
        }
        return Response({"summary": summary, "results": ViewingAppointmentReadSerializer(items, many=True).data})


class SellerAppointmentDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, public_id: str):
        appt = get_object_or_404(
            ViewingAppointment.objects.select_related("listing", "requester_user"),
            public_id=public_id,
            listing__owner=request.user,
        )
        new_status = str(request.data.get("status", "")).strip()
        seller_resp = str(request.data.get("seller_response", "")).strip()

        if "<script" in seller_resp.lower() or "javascript:" in seller_resp.lower():
            return Response(
                {"error": {"code": "unsafe_content", "message": "Contenido no permitido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        updated_fields = ["updated_at"]
        if new_status in ("confirmed", "cancelled", "completed"):
            appt.status = new_status
            updated_fields.append("status")
        if seller_resp:
            appt.seller_response = seller_resp[:800]
            updated_fields.append("seller_response")
        appt.save(update_fields=updated_fields)

        if appt.requester_user is not None and new_status in ("confirmed", "cancelled"):
            from apps.notifications.services import emit_user_notification

            label = "Cita confirmada" if new_status == "confirmed" else "Cita cancelada"
            emit_user_notification(
                recipient=appt.requester_user,
                category="appointment_status",
                title=f"{label}: {appt.listing.title}",
                body=appt.seller_response or f"Estado actualizado para el {appt.scheduled_for:%d/%m/%Y %H:%M}.",
                action_url=f"/vehiculo/{appt.listing.slug}",
                metadata={"appointment_public_id": str(appt.public_id), "status": appt.status},
            )

        record_audit_event(
            domain="catalog",
            action="appointment_updated",
            summary=f"Cita '{appt.public_id}' actualizada a estado '{appt.status}'.",
            actor=request.user,
            request=request,
            target_type="ViewingAppointment",
            target_id=str(appt.public_id),
        )
        return Response(ViewingAppointmentReadSerializer(appt).data)


class SellerAppointmentBulkConfirmView(APIView):
    """Confirma en 1 clic todas (o las seleccionadas) citas pendientes recibidas sobre anuncios propios."""

    permission_classes = [IsAuthenticated]

    def post(self, request):
        from django.core.cache import cache

        from apps.notifications.models import InAppNotification

        data = request.data if isinstance(request.data, dict) else {}
        seller_resp = str(data.get("seller_response", "")).strip()
        if "<script" in seller_resp.lower() or "javascript:" in seller_resp.lower():
            return Response(
                {"error": {"code": "unsafe_content", "message": "Contenido no permitido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_ids = data.get("public_ids")
        qs = (
            ViewingAppointment.objects.filter(listing__owner=request.user, status="pending")
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")
        )
        if isinstance(raw_ids, list) and raw_ids:
            cleaned_ids = [str(pid).strip() for pid in raw_ids if str(pid).strip()]
            if cleaned_ids:
                qs = qs.filter(public_id__in=cleaned_ids)

        now = timezone.now()
        clean_note = seller_resp[:800]

        with transaction.atomic():
            pending_items = list(qs[:150])
            if not pending_items:
                return Response({"confirmed_count": 0, "results": []}, status=status.HTTP_200_OK)

            notifications_to_create: list[InAppNotification] = []
            for appt in pending_items:
                appt.status = "confirmed"
                appt.updated_at = now
                if clean_note:
                    appt.seller_response = clean_note
                if appt.requester_user_id:
                    notifications_to_create.append(
                        InAppNotification(
                            recipient_id=appt.requester_user_id,
                            category="appointment_status",
                            title=f"Cita confirmada: {appt.listing.title}",
                            body=appt.seller_response or f"Estado actualizado para el {appt.scheduled_for:%d/%m/%Y %H:%M}.",
                            action_url=f"/vehiculo/{appt.listing.slug}",
                            metadata={"appointment_public_id": str(appt.public_id), "status": "confirmed"},
                        )
                    )

            update_cols = ["status", "updated_at"]
            if clean_note:
                update_cols.append("seller_response")
            ViewingAppointment.objects.bulk_update(pending_items, update_cols)

            if notifications_to_create:
                InAppNotification.objects.bulk_create(notifications_to_create)

            record_audit_event(
                domain="catalog",
                action="appointments_bulk_confirmed",
                summary=f"{len(pending_items)} citas pendientes confirmadas en bloque por el anunciante.",
                actor=request.user,
                request=request,
                target_type="ViewingAppointment",
                target_id="bulk",
                metadata={"confirmed_count": len(pending_items)},
            )

        cache.delete_many(("vertice:admin_ribbon_global:v1", "vertice:admin_analytics_overview:v1"))
        return Response(
            {
                "confirmed_count": len(pending_items),
                "results": ViewingAppointmentReadSerializer(pending_items, many=True).data,
            },
            status=status.HTTP_200_OK,
        )


class AccountCommunicationsOverviewView(APIView):
    """Entrega en un único viaje cifrado toda la bandeja de consultas, citas y notificaciones de Mi cuenta."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.notifications.models import InAppNotification
        from apps.notifications.serializers import InAppNotificationSerializer

        user = request.user
        mods = get_published_section("modules_features")

        # 1. Consultas enviadas por el comprador
        owner_filter = Q(sender_user=user)
        if user.email_verified and user.email:
            owner_filter |= Q(sender_user__isnull=True, sender_email__iexact=user.email)
        sent_items = list(
            SellerContactRequest.objects.filter(owner_filter)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")
            .order_by("-created_at")[:100]
        )
        sent_answered = sum(1 for item in sent_items if item.replied_at is not None or item.status == "answered")
        sent_summary = {
            "total_count": len(sent_items),
            "answered_count": sent_answered,
            "awaiting_reply_count": max(0, len(sent_items) - sent_answered),
        }

        # 2. Citas solicitadas por el comprador
        my_appts = list(
            ViewingAppointment.objects.filter(requester_user=user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")[:150]
        )
        my_appt_summary = {
            "total_count": len(my_appts),
            "pending_count": sum(1 for a in my_appts if a.status == "pending"),
            "confirmed_count": sum(1 for a in my_appts if a.status == "confirmed"),
            "cancelled_count": sum(1 for a in my_appts if a.status == "cancelled"),
        }

        # 3. Consultas recibidas sobre anuncios propios
        recv_items = list(
            SellerContactRequest.objects.filter(listing__owner=user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")
            .order_by("-created_at")[:150]
        )
        recv_total = len(recv_items)
        recv_answered = sum(1 for item in recv_items if item.replied_at is not None or item.status == "answered")
        recv_pending = sum(
            1 for item in recv_items if item.replied_at is None and item.status in ("new", "read")
        )
        response_rate_pct = int(round((recv_answered * 100) / recv_total)) if recv_total > 0 else 100
        response_deltas = [
            max(1, int(round((item.replied_at - item.created_at).total_seconds() / 60.0)))
            for item in recv_items
            if item.replied_at is not None and item.created_at is not None and item.replied_at >= item.created_at
        ]
        avg_response_minutes = (
            int(round(sum(response_deltas) / len(response_deltas))) if response_deltas else None
        )
        if recv_total == 0:
            status_label_es = "Sin consultas pendientes"
        elif recv_pending > 0:
            unit = "consulta pendiente" if recv_pending == 1 else "consultas pendientes"
            status_label_es = f"{recv_pending} {unit} · {response_rate_pct} % respondidas"
        else:
            status_label_es = f"Bandeja al día · {response_rate_pct} % respondidas"
        recv_summary = {
            "total_count": recv_total,
            "pending_count": recv_pending,
            "answered_count": recv_answered,
            "response_rate_pct": response_rate_pct,
            "avg_response_minutes": avg_response_minutes,
            "status_label_es": status_label_es,
        }

        # 4. Citas recibidas sobre anuncios propios
        recv_appts = list(
            ViewingAppointment.objects.filter(listing__owner=user)
            .select_related("listing")
            .defer("listing__description", "listing__moderation_notes")[:150]
        )
        recv_appt_summary = {
            "total_count": len(recv_appts),
            "pending_count": sum(1 for a in recv_appts if a.status == "pending"),
            "confirmed_count": sum(1 for a in recv_appts if a.status == "confirmed"),
            "cancelled_count": sum(1 for a in recv_appts if a.status == "cancelled"),
        }

        # 5. Notificaciones internas
        if mods.get("notifications_center", True):
            notif_items = list(InAppNotification.objects.filter(recipient=user).order_by("-created_at", "-id")[:60])
            if len(notif_items) < 60:
                unread_count = sum(1 for item in notif_items if not item.is_read)
            else:
                unread_count = InAppNotification.objects.filter(recipient=user, is_read=False).count()
            notif_payload = {
                "unread_count": unread_count,
                "results": InAppNotificationSerializer(notif_items, many=True).data,
            }
        else:
            notif_payload = {"unread_count": 0, "results": [], "disabled": True}

        return Response(
            {
                "unified": True,
                "sent_inquiries": {
                    "summary": sent_summary,
                    "results": SellerContactRequestReadSerializer(sent_items, many=True).data,
                },
                "my_appointments": {
                    "summary": my_appt_summary,
                    "results": ViewingAppointmentReadSerializer(my_appts, many=True).data,
                },
                "received_inquiries": {
                    "summary": recv_summary,
                    "results": SellerContactRequestReadSerializer(recv_items, many=True).data,
                },
                "received_appointments": {
                    "summary": recv_appt_summary,
                    "results": ViewingAppointmentReadSerializer(recv_appts, many=True).data,
                },
                "notifications": notif_payload,
            },
            status=status.HTTP_200_OK,
        )


class PublicListingReportCreateView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ContactInquiryThrottle]

    def post(self, request, slug: str):
        mods = get_published_section("modules_features")
        if not mods.get("abuse_reporting", True):
            return Response(
                {"error": {"code": "reporting_disabled", "message": "El canal de reporte está desactivado."}},
                status=status.HTTP_403_FORBIDDEN,
            )

        listing = get_object_or_404(VehicleListing, slug=slug, status="published")
        ser = ListingAbuseReportCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data

        reporter = request.user if (request.user and request.user.is_authenticated) else None
        if reporter is not None:
            if ListingAbuseReport.objects.filter(listing=listing, reporter_user=reporter, status="open").exists():
                return Response(
                    {
                        "error": {
                            "code": "duplicate_report",
                            "message": "Ya hemos registrado su reporte sobre este vehículo y está pendiente de revisión.",
                        }
                    },
                    status=status.HTTP_409_CONFLICT,
                )

        up_cfg = get_published_section("users_permissions")
        quarantine_threshold = max(2, int(up_cfg.get("auto_quarantine_reports_threshold", 3)))

        with transaction.atomic():
            report = ListingAbuseReport.objects.create(
                listing=listing,
                reporter_user=reporter,
                reason=d["reason"],
                details=d["details"],
            )
            open_count = ListingAbuseReport.objects.filter(listing=listing, status="open").count()
            quarantined = False
            if listing.status == "published" and open_count >= quarantine_threshold:
                listing.status = "pending_moderation"
                listing.moderation_notes = (
                    f"Cuarentena preventiva automática tras alcanzar {open_count} reportes abiertos."
                )
                listing.save(update_fields=["status", "moderation_notes", "updated_at"])
                quarantined = True

        record_audit_event(
            domain="moderation",
            action="listing_auto_quarantined" if quarantined else "listing_abuse_reported",
            summary=(
                f"Anuncio '{listing.title}' puesto en cuarentena preventiva ({open_count} reportes)."
                if quarantined
                else f"Reporte antifraude registrado sobre '{listing.title}' ({report.reason})."
            ),
            request=request,
            target_type="VehicleListing",
            target_id=str(listing.public_id),
        )
        return Response(
            {"public_id": str(report.public_id), "quarantined": quarantined},
            status=status.HTTP_201_CREATED,
        )


class AdminAbuseReportQueueView(APIView):
    permission_classes = [make_permission_class("moderation.review_listings")]

    def get(self, request):
        from django.db.models import Count

        status_filter = str(request.query_params.get("status", "")).strip()
        high_reasons = ListingAbuseReportReadSerializer.HIGH_SEVERITY_REASONS
        agg = ListingAbuseReport.objects.aggregate(
            total_count=Count("id"),
            open_count=Count("id", filter=Q(status="open")),
            high_priority_open_count=Count("id", filter=Q(status="open", reason__in=high_reasons)),
            resolved_count=Count("id", filter=Q(status__in=("upheld", "dismissed"))),
            quarantined_listings_count=Count(
                "listing_id",
                filter=Q(status="open", listing__status="pending_moderation"),
                distinct=True,
            ),
        )
        open_count_val = int(agg["open_count"] or 0)
        up_cfg = get_published_section("users_permissions")
        quarantine_threshold = max(2, int(up_cfg.get("auto_quarantine_reports_threshold", 3)))

        base_qs = ListingAbuseReport.objects.select_related("listing", "reporter_user").defer(
            "listing__description",
            "listing__moderation_notes",
            "reporter_user__phone",
            "reporter_user__mfa_secret",
        )
        if status_filter == "resolved":
            visible = list(base_qs.filter(status__in=("upheld", "dismissed"))[:100])
        elif status_filter:
            visible = list(base_qs.filter(status=status_filter)[:100])
        else:
            visible = list(base_qs[:100])

        visible_listing_ids = {r.listing_id for r in visible if r.listing_id}
        open_counts_by_listing = (
            dict(
                ListingAbuseReport.objects.filter(status="open", listing_id__in=visible_listing_ids)
                .values_list("listing_id")
                .annotate(cnt=Count("id"))
            )
            if (open_count_val > 0 and visible_listing_ids)
            else {}
        )

        summary = {
            "total_count": int(agg["total_count"] or 0),
            "open_count": open_count_val,
            "high_priority_open_count": int(agg["high_priority_open_count"] or 0),
            "resolved_count": int(agg["resolved_count"] or 0),
            "quarantined_listings_count": int(agg["quarantined_listings_count"] or 0),
            "auto_quarantine_threshold": quarantine_threshold,
        }
        return Response(
            {
                "summary": summary,
                "results": ListingAbuseReportReadSerializer(
                    visible,
                    many=True,
                    context={"open_counts_by_listing": open_counts_by_listing},
                ).data,
            }
        )


class AdminAbuseReportDetailView(APIView):
    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, public_id: str):
        from django.core.cache import cache

        report = get_object_or_404(ListingAbuseReport.objects.select_related("listing", "reporter_user"), public_id=public_id)
        new_status = str(request.data.get("status", "")).strip()
        notes = str(request.data.get("resolution_notes", "")).strip()
        listing_action = str(request.data.get("listing_action", "")).strip()

        if new_status not in ("upheld", "dismissed"):
            return Response(
                {"error": {"code": "invalid_status", "message": "El estado de resolución debe ser 'upheld' o 'dismissed'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if listing_action and listing_action not in ("withdraw", "draft"):
            return Response(
                {"error": {"code": "invalid_listing_action", "message": "La acción sobre el anuncio debe ser 'withdraw' o 'draft'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            report.status = new_status
            report.resolution_notes = notes[:1000]
            report.resolved_by = request.user
            report.resolved_at = timezone.now()
            report.save(update_fields=["status", "resolution_notes", "resolved_by", "resolved_at"])

            if new_status == "upheld" and listing_action and report.listing_id:
                apply_listing_transition(
                    listing=report.listing,
                    action=listing_action,
                    actor=request.user,
                    notes=notes or "Medida cautelar adoptada tras confirmar aviso de incidencia.",
                )

            record_audit_event(
                domain="moderation",
                action=f"abuse_report_{new_status}",
                summary=f"Reporte antifraude '{report.public_id}' resuelto como '{new_status}'.",
                actor=request.user,
                request=request,
                target_type="ListingAbuseReport",
                target_id=str(report.public_id),
                metadata={"listing_action": listing_action} if listing_action else {},
            )
        cache.delete_many(("vertice:admin_ribbon_global:v1", "vertice:admin_analytics_overview:v1"))
        return Response(ListingAbuseReportReadSerializer(report).data)


class AdminAbuseReportBulkResolveView(APIView):
    """Resuelve en lote avisos antifraude pendientes (desestimar o confirmar con medida cautelar)."""

    permission_classes = [make_permission_class("moderation.review_listings")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        from django.core.cache import cache

        data = request.data if isinstance(request.data, dict) else {}
        raw_ids = data.get("public_ids")
        new_status = str(data.get("status", "")).strip()
        notes = str(data.get("resolution_notes", "")).strip()[:1000]
        listing_action = str(data.get("listing_action", "")).strip()

        if new_status not in ("upheld", "dismissed"):
            return Response(
                {"error": {"code": "invalid_status", "message": "El estado de resolución debe ser 'upheld' o 'dismissed'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if listing_action and listing_action not in ("withdraw", "draft"):
            return Response(
                {"error": {"code": "invalid_listing_action", "message": "La acción sobre el anuncio debe ser 'withdraw' o 'draft'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response(
                {"error": {"code": "missing_ids", "message": "Seleccione al menos un aviso pendiente para resolver en lote."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        cleaned_ids = [str(pid).strip() for pid in raw_ids[:100] if str(pid).strip()]
        now = timezone.now()

        with transaction.atomic():
            open_reports = list(
                ListingAbuseReport.objects.filter(public_id__in=cleaned_ids, status="open")
                .select_related("listing")
            )
            if not open_reports:
                return Response({"resolved_count": 0, "affected_listings_count": 0}, status=status.HTTP_200_OK)

            seen_listings: set[int] = set()
            for rep in open_reports:
                rep.status = new_status
                rep.resolution_notes = notes
                rep.resolved_by = request.user
                rep.resolved_at = now
                if new_status == "upheld" and listing_action and rep.listing_id and rep.listing_id not in seen_listings:
                    if rep.listing.status not in ("withdrawn", "draft"):
                        apply_listing_transition(
                            listing=rep.listing,
                            action=listing_action,
                            actor=request.user,
                            notes=notes or "Medida cautelar adoptada en resolución masiva de avisos.",
                        )
                        seen_listings.add(rep.listing_id)

            ListingAbuseReport.objects.bulk_update(
                open_reports,
                ["status", "resolution_notes", "resolved_by", "resolved_at"],
            )

            record_audit_event(
                domain="moderation",
                action=f"abuse_reports_bulk_{new_status}",
                summary=f"{len(open_reports)} avisos antifraude resueltos en lote como '{new_status}'.",
                actor=request.user,
                request=request,
                target_type="ListingAbuseReport",
                target_id="bulk",
                metadata={
                    "resolved_count": len(open_reports),
                    "listing_action": listing_action or "none",
                    "affected_listings_count": len(seen_listings),
                },
            )

        cache.delete_many(("vertice:admin_ribbon_global:v1", "vertice:admin_analytics_overview:v1"))
        return Response(
            {
                "resolved_count": len(open_reports),
                "affected_listings_count": len(seen_listings),
                "status": new_status,
            },
            status=status.HTTP_200_OK,
        )


class PublicListingQuoteView(APIView):
    """Calcula en servidor ITP autonómico, tasa DGT y cuota/TAE exacta de financiación (cero cálculo en frontend)."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import calculate_vehicle_quote

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
            ),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = request.data if isinstance(request.data, dict) else {}
        default_sale_mode = "professional" if listing.owner.seller_type == "professional" else "private"
        region = str(data.get("region") or listing.province or "Madrid").strip()
        sale_mode = str(data.get("sale_mode") or default_sale_mode).strip()
        try:
            down_payment_pct = int(data.get("down_payment_pct", 20))
            months = int(data.get("months", 60))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_quote_params", "message": "Los parámetros numéricos de simulación no son válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        quote = calculate_vehicle_quote(
            price_eur=listing.price_eur,
            region=region,
            sale_mode=sale_mode,
            down_payment_pct=down_payment_pct,
            months=months,
        )
        return Response(quote, status=status.HTTP_200_OK)


class PublicListingRegionalTransferMatrixView(APIView):
    """Compara en servidor ITP, tasa DGT y precio llave en mano en todas las CC.AA. configuradas."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import build_regional_transfer_matrix
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        sale_mode_param = str(request.query_params.get("sale_mode") or "").strip()
        is_auth = bool(request.user and request.user.is_authenticated)
        cache_key: str | None = None
        if not is_auth:
            epoch = get_catalog_cache_epoch()
            cfg_ver = get_published_bundle().get("version", 1)
            cache_key = f"vertice:transfer_matrix:v1:e{epoch}:c{cfg_ver}:{slug}:{sale_mode_param or 'auto'}"
            cached_matrix = cache.get(cache_key)
            if cached_matrix is not None:
                return Response(cached_matrix, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
            ),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        default_sale_mode = "professional" if listing.owner.seller_type == "professional" else "private"
        sale_mode = sale_mode_param or default_sale_mode
        payload = build_regional_transfer_matrix(
            price_eur=listing.price_eur,
            sale_mode=sale_mode,
        )
        if cache_key is not None and listing.status == "published":
            cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingInspectionScorecardView(APIView):
    """Evalúa en servidor la tarjeta interactiva de revisión en visita y redacta mensaje de seguimiento."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import evaluate_buyer_inspection_scorecard

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner", "category"),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = request.data if isinstance(request.data, dict) else {}
        raw_checks = data.get("checks") if isinstance(data.get("checks"), list) else []
        payload = evaluate_buyer_inspection_scorecard(listing=listing, checks=raw_checks)
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingTripEnergyEstimateView(APIView):
    """Calcula en servidor el gasto energético orientativo por viaje e ida/vuelta y uso mensual."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import calculate_trip_and_energy_cost

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner", "category"),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = request.data if isinstance(request.data, dict) else {}
        try:
            trip_km = int(data.get("trip_distance_km", 300) or 300)
            monthly_km = int(data.get("monthly_distance_km", 1200) or 1200)
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_trip_params", "message": "Distancias numéricas no válidas."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = calculate_trip_and_energy_cost(
            listing=listing,
            trip_distance_km=trip_km,
            monthly_distance_km=monthly_km,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingTargetInstallmentView(APIView):
    """Calcula en servidor la entrada necesaria para una cuota objetivo y el ahorro por amortización anticipada."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import calculate_target_installment_plan

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
            ),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = request.data if isinstance(request.data, dict) else {}
        try:
            target_monthly = int(data.get("target_monthly_eur", 450) or 450)
            months = int(data.get("months", 60) or 60)
            extra_prepay = int(data.get("extra_prepayment_eur", 0) or 0)
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_target_params", "message": "Importes numéricos no válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = calculate_target_installment_plan(
            price_eur=listing.price_eur,
            target_monthly_eur=target_monthly,
            months=months,
            extra_prepayment_eur=extra_prepay,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicVehicleCompareView(APIView):
    """Genera matriz comparativa en servidor con destacados objetivos (mejor precio, menor km, mayor potencia)."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import compute_comparison_highlights

        data = request.data if isinstance(request.data, dict) else {}
        raw_slugs = data.get("slugs")
        raw_public_ids = data.get("public_ids")
        region = str(data.get("region") or "Madrid").strip()
        priority_profile = str(data.get("priority_profile") or "balanced").strip()
        try:
            annual_km = max(3000, min(80000, int(data.get("annual_km", 15000) or 15000)))
            horizon_years = max(1, min(10, int(data.get("horizon_years", 5) or 5)))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_compare_profile", "message": "Perfil de kilometraje o años no válido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        from apps.platform_config.services import get_published_section

        reg_cfg = get_published_section("regional")
        rates_map = reg_cfg.get("transfer_tax_rates_by_region") or {"Madrid": 4.0}
        clean_region = region if region in rates_map else ("Madrid" if "Madrid" in rates_map else next(iter(rates_map)))

        if raw_public_ids is not None and not isinstance(raw_public_ids, list):
            return Response(
                {"error": {"code": "invalid_public_ids", "message": "Envíe una lista válida de identificadores."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if raw_slugs is not None and not isinstance(raw_slugs, list):
            return Response(
                {"error": {"code": "invalid_slugs", "message": "Envíe una lista de identificadores de vehículos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        clean_ids = [str(i).strip() for i in (raw_public_ids or []) if str(i).strip()][:3]
        clean_slugs = [str(s).strip() for s in (raw_slugs or []) if str(s).strip()][:3]
        clean_priority = (
            priority_profile
            if priority_profile in ("balanced", "economy", "performance", "urban_eco")
            else "balanced"
        )

        is_auth = bool(request.user and request.user.is_authenticated)
        compare_cache_key: str | None = None
        if not is_auth and (clean_ids or clean_slugs):
            import hashlib

            from django.core.cache import cache

            from apps.catalog.models import get_catalog_cache_epoch
            from apps.platform_config.services import get_published_bundle

            epoch = get_catalog_cache_epoch()
            cfg_ver = get_published_bundle().get("version", 1)
            raw_sig = (
                f"ids={','.join(clean_ids)}|slugs={','.join(clean_slugs)}|"
                f"r={clean_region}|km={annual_km}|y={horizon_years}|p={clean_priority}"
            )
            sig = hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()[:24]
            compare_cache_key = f"vertice:compare_matrix:anon:v1:e{epoch}:c{cfg_ver}:{sig}"
            cached_compare = cache.get(compare_cache_key)
            if cached_compare is not None:
                return Response(cached_compare)

        deferred_fields = [
            "owner__password",
            "owner__mfa_secret",
            "owner__phone",
            "owner__custom_permissions",
            "owner__sanction_reason",
        ]
        if not is_auth:
            deferred_fields.append("moderation_notes")

        if clean_ids:
            qs = (
                VehicleListing.objects.filter(public_id__in=clean_ids, status="published")
                .select_related("category", "brand", "owner")
                .defer(*deferred_fields)
                .prefetch_related("images", "price_history")
            )
            by_pid = {str(v.public_id): v for v in qs}
            ordered = [by_pid[pid] for pid in clean_ids if pid in by_pid]
        elif clean_slugs:
            qs = (
                VehicleListing.objects.filter(slug__in=clean_slugs, status="published")
                .select_related("category", "brand", "owner")
                .defer(*deferred_fields)
                .prefetch_related("images", "price_history")
            )
            by_slug = {v.slug: v for v in qs}
            ordered = [by_slug[s] for s in clean_slugs if s in by_slug]
        else:
            return Response(
                {
                    "vehicles": [],
                    "remaining_slots": 3,
                    "share_relative_url": "/comparar",
                    "profile": {
                        "region": clean_region,
                        "annual_km": annual_km,
                        "horizon_years": horizon_years,
                    },
                    "highlights": compute_comparison_highlights(
                        [],
                        region=clean_region,
                        annual_km=annual_km,
                        horizon_years=horizon_years,
                        priority_profile=priority_profile,
                    ),
                }
            )

        from urllib.parse import urlencode

        published_slugs = ",".join(v.slug for v in ordered)
        if published_slugs:
            qs_str = urlencode(
                {
                    "slugs": published_slugs,
                    "region": clean_region,
                    "km": annual_km,
                    "years": horizon_years,
                    "priority": clean_priority,
                },
                safe=",",
            )
            share_relative_url = f"/comparar?{qs_str}"
        else:
            share_relative_url = "/comparar"

        from apps.catalog.serializers import build_bulk_seller_stats_cache

        serialized = VehicleListingDetailSerializer(
            ordered,
            many=True,
            context={
                "request": request,
                "favorited_ids": _user_favorited_ids(request),
                "_seller_stats_cache": build_bulk_seller_stats_cache(ordered),
            },
        ).data
        payload = {
            "vehicles": serialized,
            "remaining_slots": max(0, 3 - len(ordered)),
            "share_relative_url": share_relative_url,
            "profile": {
                "region": clean_region,
                "annual_km": annual_km,
                "horizon_years": horizon_years,
            },
            "highlights": compute_comparison_highlights(
                ordered,
                region=clean_region,
                annual_km=annual_km,
                horizon_years=horizon_years,
                priority_profile=priority_profile,
            ),
        }
        if compare_cache_key is not None:
            from django.core.cache import cache

            cache.set(compare_cache_key, payload, timeout=300)
        return Response(payload)


class PublicSellerNetProceedsView(APIView):
    """Calcula en servidor cuánto importe limpio percibirá el vendedor y la cuota visible para compradores."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import calculate_seller_net_proceeds

        data = request.data if isinstance(request.data, dict) else {}
        region = str(data.get("region") or "Madrid").strip()
        try:
            asking_price_eur = int(data.get("asking_price_eur", 0) or 0)
            outstanding_loan_eur = int(data.get("outstanding_loan_eur", 0) or 0)
            pre_sale_prep_eur = int(data.get("pre_sale_prep_eur", 0) or 0)
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "invalid_net_proceeds_params",
                        "message": "Revise los importes numéricos indicados.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = calculate_seller_net_proceeds(
            asking_price_eur=asking_price_eur,
            outstanding_loan_eur=outstanding_loan_eur,
            pre_sale_prep_eur=pre_sale_prep_eur,
            region=region,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicValuationEstimateView(APIView):
    """Tasación orientativa y sugerencia de titular en servidor para vendedores sin conocimientos comerciales."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import estimate_seller_vehicle_valuation

        data = request.data if isinstance(request.data, dict) else {}
        cat_slug = str(data.get("category_slug") or "coches").strip()
        brand_slug = str(data.get("brand_slug") or "").strip()
        model_name = str(data.get("model_name") or "").strip()
        fuel_type = str(data.get("fuel_type") or "gasolina").strip()
        transmission = str(data.get("transmission") or "automatico").strip()

        brand_obj = Brand.objects.filter(slug=brand_slug).first() if brand_slug else None
        brand_name = brand_obj.name if brand_obj is not None else (brand_slug.capitalize() or "Vehículo")

        try:
            year = max(1960, min(2028, int(data.get("year", 2023))))
            mileage_km = max(0, min(1_500_000, int(data.get("mileage_km", 25000))))
            power_cv = max(5, min(2500, int(data.get("power_cv", 150))))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_valuation_input", "message": "Revise año, kilómetros y potencia."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = estimate_seller_vehicle_valuation(
            category_slug=cat_slug,
            brand_name=brand_name,
            brand_slug=brand_slug,
            model_name=model_name,
            year=year,
            mileage_km=mileage_km,
            power_cv=power_cv,
            fuel_type=fuel_type,
            transmission=transmission,
        )
        return Response(result, status=status.HTTP_200_OK)


def _serialize_valuation_request(item: ValuationReviewRequest) -> dict:
    status_labels = {
        "pending": "Pendiente de revisión",
        "reviewed": "Revisada",
        "archived": "Archivada",
    }
    return {
        "public_id": str(item.public_id),
        "reference_code": item.reference_code,
        "category_slug": item.category_slug,
        "brand_name": item.brand_name,
        "brand_slug": item.brand_slug,
        "model_name": item.model_name,
        "year": item.year,
        "mileage_km": item.mileage_km,
        "power_cv": item.power_cv,
        "fuel_type": item.fuel_type,
        "transmission": item.transmission,
        "estimated_min_eur": item.estimated_min_eur,
        "estimated_ideal_eur": item.estimated_ideal_eur,
        "estimated_max_eur": item.estimated_max_eur,
        "requester_name": item.requester_name,
        "requester_email": item.requester_email,
        "requester_phone": item.requester_phone or "",
        "notes": item.notes or "",
        "status": item.status,
        "status_label_es": status_labels.get(item.status, item.status),
        "admin_appraised_eur": item.admin_appraised_eur,
        "admin_notes": item.admin_notes or "",
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "reviewed_at": item.reviewed_at.isoformat() if item.reviewed_at else None,
    }


class PublicValuationRequestCreateView(APIView):
    """Registra una solicitud real de revisión de tasación calculando la horquilla oficial 100 % en servidor."""

    permission_classes = [AllowAny]

    def post(self, request):
        from django.core.exceptions import ValidationError
        from django.core.validators import validate_email

        from apps.catalog.calculators import estimate_seller_vehicle_valuation

        ops = get_published_section("operational")
        if ops.get("read_only_marketplace", False):
            return Response(
                {
                    "error": {
                        "code": "read_only_mode",
                        "message": "La plataforma se encuentra temporalmente en modo solo lectura.",
                    }
                },
                status=status.HTTP_423_LOCKED,
            )

        data = request.data if isinstance(request.data, dict) else {}
        cat_slug = str(data.get("category_slug") or "coches").strip()[:32]
        if cat_slug not in ("coches", "motos"):
            cat_slug = "coches"
        brand_slug = str(data.get("brand_slug") or "").strip()[:80]
        model_name = str(data.get("model_name") or "").strip()[:120]
        fuel_type = str(data.get("fuel_type") or "gasolina").strip()[:32]
        transmission = str(data.get("transmission") or "automatico").strip()[:32]
        requester_name = str(data.get("requester_name") or "").strip()[:120]
        requester_email = str(data.get("requester_email") or "").strip().lower()[:254]
        requester_phone = str(data.get("requester_phone") or "").strip()[:40]
        notes = str(data.get("notes") or "").strip()[:1500]

        if not model_name or not requester_name or not requester_email:
            return Response(
                {
                    "error": {
                        "code": "missing_valuation_fields",
                        "message": "Indica modelo, nombre de contacto y correo electrónico.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            validate_email(requester_email)
        except ValidationError:
            return Response(
                {
                    "error": {
                        "code": "invalid_email",
                        "message": "Introduce un correo electrónico válido.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            year = max(1960, min(2028, int(data.get("year", 2023))))
            mileage_km = max(0, min(1_500_000, int(data.get("mileage_km", 25000))))
            power_cv = max(5, min(2500, int(data.get("power_cv", 150))))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_valuation_input", "message": "Revisa año, kilómetros y potencia."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        brand_obj = Brand.objects.filter(slug=brand_slug).first() if brand_slug else None
        brand_name = brand_obj.name if brand_obj is not None else (brand_slug.capitalize() or "Vehículo")

        est = estimate_seller_vehicle_valuation(
            category_slug=cat_slug,
            brand_name=brand_name,
            brand_slug=brand_slug,
            model_name=model_name,
            year=year,
            mileage_km=mileage_km,
            power_cv=power_cv,
            fuel_type=fuel_type,
            transmission=transmission,
        )

        req_user = request.user if getattr(request, "user", None) and request.user.is_authenticated else None
        item = ValuationReviewRequest.objects.create(
            requester_user=req_user,
            category_slug=cat_slug,
            brand_name=brand_name,
            brand_slug=brand_slug,
            model_name=model_name,
            year=year,
            mileage_km=mileage_km,
            power_cv=power_cv,
            fuel_type=fuel_type,
            transmission=transmission,
            estimated_min_eur=int(est["min_recommended_eur"]),
            estimated_ideal_eur=int(est["ideal_recommended_eur"]),
            estimated_max_eur=int(est["max_recommended_eur"]),
            requester_name=requester_name,
            requester_email=requester_email,
            requester_phone=requester_phone,
            notes=notes,
            status="pending",
        )
        return Response(_serialize_valuation_request(item), status=status.HTTP_201_CREATED)


class AdminValuationQueueView(APIView):
    """Bandeja administrativa de tasaciones recibidas pendientes de revisión."""

    permission_classes = [make_permission_class("moderation.review_listings")]

    def get(self, request):
        status_filter = str(request.query_params.get("status", "")).strip()
        agg = ValuationReviewRequest.objects.aggregate(
            total_count=Count("id"),
            pending_count=Count("id", filter=Q(status="pending")),
            reviewed_count=Count("id", filter=Q(status="reviewed")),
        )

        if status_filter in ("pending", "reviewed", "archived"):
            visible = list(ValuationReviewRequest.objects.filter(status=status_filter)[:100])
        else:
            visible = list(ValuationReviewRequest.objects.all()[:100])

        resp = Response(
            {
                "summary": {
                    "pending_count": int(agg["pending_count"] or 0),
                    "reviewed_count": int(agg["reviewed_count"] or 0),
                    "total_count": int(agg["total_count"] or 0),
                },
                "results": [_serialize_valuation_request(v) for v in visible],
            }
        )
        resp["Cache-Control"] = "no-store, private"
        return resp


class AdminValuationReviewView(APIView):
    """Resolución auditada de una solicitud de revisión de tasación por parte de administración."""

    permission_classes = [make_permission_class("moderation.review_listings")]

    def post(self, request, public_id):
        from apps.notifications.models import InAppNotification

        item = get_object_or_404(ValuationReviewRequest, public_id=public_id)
        data = request.data if isinstance(request.data, dict) else {}
        decision = str(data.get("decision") or "review").strip()
        if decision not in ("review", "archive"):
            return Response(
                {"error": {"code": "invalid_decision", "message": "La acción debe ser 'review' o 'archive'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_amount = data.get("admin_appraised_eur")
        appraised_eur = item.estimated_ideal_eur
        if raw_amount not in (None, ""):
            try:
                appraised_eur = max(300, min(10_000_000, int(raw_amount)))
            except (TypeError, ValueError):
                return Response(
                    {"error": {"code": "invalid_amount", "message": "Importe de tasación no válido."}},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        admin_notes = str(data.get("admin_notes") or "").strip()[:1500]
        with transaction.atomic():
            item.status = "reviewed" if decision == "review" else "archived"
            item.admin_appraised_eur = appraised_eur if decision == "review" else item.admin_appraised_eur
            item.admin_notes = admin_notes
            item.reviewed_by = request.user
            item.reviewed_at = timezone.now()
            item.save(
                update_fields=[
                    "status",
                    "admin_appraised_eur",
                    "admin_notes",
                    "reviewed_by",
                    "reviewed_at",
                ]
            )

            if decision == "review" and item.requester_user_id:
                InAppNotification.objects.create(
                    recipient_id=item.requester_user_id,
                    category="moderation",
                    title=f"Tasación revisada: {item.brand_name} {item.model_name}",
                    body=(
                        f"Administración ha revisado tu solicitud ({item.reference_code}) con una valoración "
                        f"orientativa de {appraised_eur:,} €.".replace(",", ".")
                    ),
                    action_url="/mi-cuenta?tab=publish",
                )

            record_audit_event(
                domain="moderation",
                action=f"valuation_{item.status}",
                summary=f"Solicitud de tasación '{item.reference_code}' marcada como '{item.status}'.",
                actor=request.user,
                request=request,
                target_type="ValuationReviewRequest",
                target_id=str(item.public_id),
                metadata={"admin_appraised_eur": item.admin_appraised_eur},
            )

        resp = Response(_serialize_valuation_request(item))
        resp["Cache-Control"] = "no-store, private"
        return resp


class AdminValuationBulkReviewView(APIView):
    """Confirmación o archivo en lote (atómico y auditado) de solicitudes de revisión de tasación."""

    permission_classes = [make_permission_class("moderation.review_listings")]

    def post(self, request):
        from apps.notifications.models import InAppNotification

        data = request.data if isinstance(request.data, dict) else {}
        raw_ids = data.get("public_ids")
        if not isinstance(raw_ids, list) or not raw_ids:
            return Response(
                {
                    "error": {
                        "code": "invalid_public_ids",
                        "message": "Seleccione al menos una solicitud de tasación pendiente.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        clean_ids = [str(pid).strip() for pid in raw_ids if str(pid).strip()][:50]
        decision = str(data.get("decision") or "review").strip()
        if decision not in ("review", "archive"):
            return Response(
                {"error": {"code": "invalid_decision", "message": "La acción debe ser 'review' o 'archive'."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        explicit_notes = str(data.get("admin_notes") or "").strip()[:1500]
        default_note = (
            "Confirmado en el punto óptimo estimado de mercado."
            if decision == "review"
            else ""
        )
        final_notes = explicit_notes or default_note
        now = timezone.now()

        with transaction.atomic():
            items = list(
                ValuationReviewRequest.objects.select_for_update().filter(
                    public_id__in=clean_ids,
                    status="pending",
                )
            )
            notifications_to_create: list[InAppNotification] = []
            for item in items:
                item.status = "reviewed" if decision == "review" else "archived"
                if decision == "review":
                    item.admin_appraised_eur = item.estimated_ideal_eur
                item.admin_notes = final_notes
                item.reviewed_by = request.user
                item.reviewed_at = now
                item.save(
                    update_fields=[
                        "status",
                        "admin_appraised_eur",
                        "admin_notes",
                        "reviewed_by",
                        "reviewed_at",
                    ]
                )
                if decision == "review" and item.requester_user_id:
                    notifications_to_create.append(
                        InAppNotification(
                            recipient_id=item.requester_user_id,
                            category="moderation",
                            title=f"Tasación revisada: {item.brand_name} {item.model_name}",
                            body=(
                                f"Administración ha revisado tu solicitud ({item.reference_code}) con una valoración "
                                f"orientativa de {item.admin_appraised_eur:,} €.".replace(",", ".")
                            ),
                            action_url="/mi-cuenta?tab=publish",
                        )
                    )

            if notifications_to_create:
                InAppNotification.objects.bulk_create(notifications_to_create)

            record_audit_event(
                domain="moderation",
                action=f"valuation_bulk_{'reviewed' if decision == 'review' else 'archived'}",
                summary=(
                    f"Resolución en lote de {len(items)} solicitudes de tasación "
                    f"({'confirmadas en punto óptimo' if decision == 'review' else 'archivadas'})."
                ),
                actor=request.user,
                request=request,
                target_type="ValuationReviewRequest",
                target_id=",".join(str(i.public_id) for i in items)[:96],
                metadata={
                    "processed_count": len(items),
                    "decision": decision,
                },
            )

        resp = Response(
            {
                "processed_count": len(items),
                "decision": decision,
                "results": [_serialize_valuation_request(i) for i in items],
            }
        )
        resp["Cache-Control"] = "no-store, private"
        return resp


class MyValuationRequestListView(APIView):
    """Devuelve al usuario autenticado únicamente sus propias solicitudes de tasación."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        resp = Response({"results": build_my_valuation_requests(request.user)})
        resp["Cache-Control"] = "no-store, private"
        return resp


class PublicListingSafeDossierView(APIView):
    """Genera en servidor la Hoja Informativa de Compra Segura con desglose llave en mano y pasos legales."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import build_safe_purchase_dossier
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        data = request.data if isinstance(request.data, dict) else {}
        try:
            down_payment_pct = int(data.get("down_payment_pct", 20))
            months = int(data.get("months", 60))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_dossier_params", "message": "Parámetros de simulación no válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        explicit_region = str(data.get("region") or "").strip()[:64]
        explicit_sale_mode = str(data.get("sale_mode") or "").strip()[:32]
        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = (
            f"vertice:safe_dossier:v1:e{epoch}:c{cfg_ver}:{slug}:"
            f"{explicit_region}:{explicit_sale_mode}:{down_payment_pct}:{months}"
        )
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner", "category", "brand").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
                "owner__sanction_reason",
            ),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        default_sale_mode = "professional" if listing.owner.seller_type == "professional" else "private"
        region = explicit_region or str(listing.province or "Madrid").strip()
        sale_mode = explicit_sale_mode or default_sale_mode

        dossier = build_safe_purchase_dossier(
            listing=listing,
            region=region,
            sale_mode=sale_mode,
            down_payment_pct=down_payment_pct,
            months=months,
        )
        if listing.status == "published":
            cache.set(cache_key, dossier, timeout=60)
        return Response(dossier, status=status.HTTP_200_OK)


class PublicAffordabilityCalculatorView(APIView):
    """Motor inverso 100 % Backend de presupuesto mensual («¿Qué vehículo me puedo permitir?»)."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import calculate_affordability_budget

        data = request.data if isinstance(request.data, dict) else {}
        try:
            max_monthly_eur = int(data.get("max_monthly_eur", 350))
            down_payment_eur = int(data.get("down_payment_eur", 4000))
            months = int(data.get("months", 60))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_affordability_params", "message": "Importes o plazo no válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        region = str(data.get("region") or "Madrid").strip()
        sale_mode = str(data.get("sale_mode") or "private").strip()
        category_slug = str(data.get("category_slug") or "").strip()

        raw = calculate_affordability_budget(
            max_monthly_eur=max_monthly_eur,
            down_payment_eur=down_payment_eur,
            months=months,
            region=region,
            sale_mode=sale_mode,
            category_slug=category_slug,
        )
        top_objs = raw.pop("top_listings_objs", [])
        raw["recommended_listings"] = VehicleListingListSerializer(
            top_objs,
            many=True,
            context={"request": request, "favorited_ids": _user_favorited_ids(request)},
        ).data
        return Response(raw, status=status.HTTP_200_OK)


class PublicListingOwnershipCostView(APIView):
    """Motor 100 % Backend de Coste Anual de Uso y Propiedad (energía, IVTM municipal, mantenimiento e ITV)."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import calculate_annual_ownership_cost
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        data = request.data if isinstance(request.data, dict) else {}
        try:
            annual_km = int(data.get("annual_km", 15000))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_annual_km", "message": "Kilometraje anual no válido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = f"vertice:ownership_cost:v1:e{epoch}:c{cfg_ver}:{slug}:{annual_km}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner", "category", "brand").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
                "owner__sanction_reason",
            ),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        result = calculate_annual_ownership_cost(listing=listing, annual_km=annual_km)
        if listing.status == "published":
            cache.set(cache_key, result, timeout=60)
        return Response(result, status=status.HTTP_200_OK)


class PublicListingTradeInQuoteView(APIView):
    """Motor 100 % Backend para entregar el vehículo actual como parte de pago sobre el anuncio consultado."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import calculate_trade_in_upgrade_quote

        listing = get_object_or_404(
            VehicleListing.objects.select_related("owner", "category", "brand"),
            slug=slug,
        )
        is_owner = request.user.is_authenticated and request.user.pk == listing.owner_id
        is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        data = request.data if isinstance(request.data, dict) else {}
        trade_cat = str(data.get("trade_category_slug") or "coches").strip()
        trade_brand_slug = str(data.get("trade_brand_slug") or "").strip()
        brand_obj = Brand.objects.filter(slug=trade_brand_slug).first() if trade_brand_slug else None
        trade_brand_name = brand_obj.name if brand_obj else (trade_brand_slug.capitalize() or "Vehículo actual")
        trade_model = str(data.get("trade_model_name") or "").strip()[:80]
        trade_fuel = str(data.get("trade_fuel_type") or "gasolina").strip()
        trade_trans = str(data.get("trade_transmission") or "manual").strip()

        default_sale_mode = "professional" if listing.owner.seller_type == "professional" else "private"
        region = str(data.get("region") or listing.province or "Madrid").strip()
        sale_mode = str(data.get("sale_mode") or default_sale_mode).strip()
        try:
            months = int(data.get("months", 60))
            trade_year = max(1985, min(2027, int(data.get("trade_year", 2019))))
            trade_km = max(0, min(900000, int(data.get("trade_mileage_km", 80000))))
            trade_cv = max(5, min(2500, int(data.get("trade_power_cv", 130))))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "invalid_trade_in_params", "message": "Datos del vehículo a entregar no válidos."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = calculate_trade_in_upgrade_quote(
            listing=listing,
            region=region,
            sale_mode=sale_mode,
            months=months,
            trade_category_slug=trade_cat,
            trade_brand_name=trade_brand_name,
            trade_brand_slug=trade_brand_slug,
            trade_model_name=trade_model,
            trade_year=trade_year,
            trade_mileage_km=trade_km,
            trade_power_cv=trade_cv,
            trade_fuel_type=trade_fuel,
            trade_transmission=trade_trans,
        )
        return Response(result, status=status.HTTP_200_OK)


def build_listing_similar_payload(*, listing: VehicleListing, request) -> dict:
    """Calcula (o recupera de caché) hasta 3 vehículos afines con delta de precio y cuota.

    Reutilizable por ``GET /catalog/listings/<slug>/similar/`` y por el detalle del vehículo
    (``?include_similar=1``) para hidratar la ficha completa en un único viaje de red.
    """
    from django.core.cache import cache

    from apps.catalog.calculators import (
        compute_quick_monthly_from_eur,
        recommend_similar_listings,
    )
    from apps.catalog.models import get_catalog_cache_epoch
    from apps.platform_config.services import get_published_bundle

    is_auth = bool(request.user and request.user.is_authenticated)
    similar_cache_key: str | None = None
    if not is_auth:
        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        similar_cache_key = f"vertice:listing_similar:anon:v1:e{epoch}:c{cfg_ver}:{listing.slug}"
        cached_similar = cache.get(similar_cache_key)
        if cached_similar is not None:
            return cached_similar

    base_monthly = compute_quick_monthly_from_eur(listing.price_eur)
    pairs = recommend_similar_listings(listing=listing, limit=3)
    fav_ids = _user_favorited_ids(request)
    results = []
    for cand, reason_es in pairs:
        serialized = dict(
            VehicleListingListSerializer(
                cand,
                context={"request": request, "favorited_ids": fav_ids},
            ).data
        )
        serialized["affinity_reason_es"] = reason_es
        price_diff = int(cand.price_eur - listing.price_eur)
        cand_monthly = compute_quick_monthly_from_eur(cand.price_eur)
        monthly_diff = int(cand_monthly - base_monthly)
        if price_diff < 0:
            diff_fmt = f"{abs(price_diff):,}".replace(",", ".")
            delta_badge_es = f"{diff_fmt} € menos que esta unidad"
        elif price_diff > 0:
            diff_fmt = f"{price_diff:,}".replace(",", ".")
            delta_badge_es = f"{diff_fmt} € más que esta unidad"
        else:
            delta_badge_es = "Mismo nivel de precio"
        serialized["comparison_delta"] = {
            "price_diff_eur": price_diff,
            "monthly_diff_eur": monthly_diff,
            "delta_badge_es": delta_badge_es,
        }
        results.append(serialized)
    payload = {"results": results}
    if similar_cache_key is not None and listing.status == "published":
        cache.set(similar_cache_key, payload, timeout=60)
    return payload


class PublicListingSimilarView(APIView):
    """Devuelve hasta 3 vehículos publicados similares ordenados por afinidad real en servidor."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        is_auth = bool(request.user and request.user.is_authenticated)
        if not is_auth:
            epoch = get_catalog_cache_epoch()
            cfg_ver = get_published_bundle().get("version", 1)
            cached_similar = cache.get(f"vertice:listing_similar:anon:v1:e{epoch}:c{cfg_ver}:{slug}")
            if cached_similar is not None:
                return Response(cached_similar, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand").defer("description", "moderation_notes"),
            slug=slug,
        )
        is_owner = is_auth and request.user.pk == listing.owner_id
        is_mod = is_auth and request.user.has_platform_perm("moderation.review_listings")
        if listing.status != "published" and not (is_owner or is_mod):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "El vehículo no está disponible públicamente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            build_listing_similar_payload(listing=listing, request=request),
            status=status.HTTP_200_OK,
        )


class PublicCatalogHomeCuratedView(APIView):
    """Entrega todas las colecciones editoriales y métricas curadas 100 % en servidor para la portada Black Emerald Luxury."""

    permission_classes = [AllowAny]

    def get(self, request):
        import copy

        from django.core.cache import cache
        from django.db.models import Count, F, Min

        from apps.catalog.calculators import build_dgt_badge_q, compute_quick_monthly_from_eur

        is_auth = bool(request.user and request.user.is_authenticated)
        is_admin = bool(is_auth and getattr(request.user, "role_slug", "") == "admin")
        cache_key = "vertice:home_curated:anon:v2"

        if not is_admin:
            cached_payload = cache.get(cache_key)
            if cached_payload is not None:
                if not is_auth:
                    return Response(cached_payload)
                fav_slugs = set(
                    Favorite.objects.filter(user=request.user).values_list("listing__slug", flat=True)
                )
                if not fav_slugs:
                    return Response(cached_payload)
                personalized = copy.deepcopy(cached_payload)
                for col_key in (
                    "featured_vehicles",
                    "latest_arrivals",
                    "exclusive_opportunities",
                    "sports_vehicles",
                    "premium_suvs",
                    "executive_sedans",
                    "hybrid_electric_vehicles",
                ):
                    for card in personalized.get(col_key, []):
                        if card.get("slug") in fav_slugs:
                            card["is_favorited"] = True
                return Response(personalized)

        # Sin `prefetch_related("images")`: cada colección de la portada comparte una única
        # consulta de imágenes resuelta más abajo (antes: 1 consulta de adjuntos por colección).
        base_qs = (
            VehicleListing.objects.filter(status="published", category__is_active=True)
            .select_related("category", "brand")
            .defer("description", "moderation_notes")
        )
        fav_ids: set[int] = set()
        fav_slugs: set[str] = set()
        if is_auth:
            # Una única consulta de favoritos para ids y slugs (antes se repetía al personalizar).
            for listing_id, slug in Favorite.objects.filter(user=request.user).values_list(
                "listing_id", "listing__slug"
            ):
                fav_ids.add(listing_id)
                if slug:
                    fav_slugs.add(slug)
        ser_ctx = {"request": request, "favorited_ids": fav_ids} if is_admin else {"favorited_ids": set()}

        q_zero = build_dgt_badge_q("0")
        q_eco = build_dgt_badge_q("ECO")
        # Una sola proyección escalar para total, precio mínimo y recuento ECO/0 (antes: 3 consultas).
        counter_kwargs: dict = {"total": Count("id"), "min_price": Min("price_eur")}
        if q_zero is not None and q_eco is not None:
            counter_kwargs["eco_zero"] = Count("id", filter=(q_zero | q_eco))
        counters = base_qs.aggregate(**counter_kwargs)
        published_total = int(counters["total"] or 0)
        min_price_val = counters["min_price"] or 0
        min_monthly_from_eur = compute_quick_monthly_from_eur(int(min_price_val)) if min_price_val else 0
        dgt_eco_zero_count = int(counters.get("eco_zero") or 0)

        latest_list = list(base_qs.order_by("-published_at", "-created_at")[:6])
        featured_list = list(base_qs.filter(is_featured=True).order_by("-published_at", "-created_at")[:6])
        if not featured_list:
            # Sin destacados, la colección "Destacados" reutiliza «Recién llegados» (0 consultas extra).
            featured_list = latest_list

        # Oportunidades exclusivas: rebajas verificadas recientes + mejores indicadores de mercado
        drop_listing_ids = list(
            ListingPriceHistory.objects.filter(
                listing__status="published",
                listing__category__is_active=True,
                new_price_eur__lt=F("previous_price_eur"),
            )
            .order_by("-created_at")
            .values_list("listing_id", flat=True)[:6]
        )
        opportunities_list = list(base_qs.filter(pk__in=drop_listing_ids))
        if len(opportunities_list) < 3:
            extra_opps = list(
                base_qs.exclude(pk__in=[v.pk for v in opportunities_list]).order_by("mileage_km", "price_eur")[: 3 - len(opportunities_list)]
            )
            opportunities_list.extend(extra_opps)

        # Marcas más buscadas con stock real publicado
        brands_agg = (
            Brand.objects.filter(is_active=True)
            .annotate(
                published_count=Count("listings", filter=Q(listings__status="published")),
                min_price_eur=Min("listings__price_eur", filter=Q(listings__status="published")),
            )
            .filter(published_count__gt=0)
            .order_by("-published_count", "name")[:8]
        )
        most_searched_brands = [
            {
                "slug": b.slug,
                "name": b.name,
                "country_origin": b.country_origin,
                "published_count": int(b.published_count or 0),
                "min_price_eur": int(b.min_price_eur or 0),
            }
            for b in brands_agg
        ]

        # Deportivos (Coupés, Cabrios, Superbikes o alta potencia)
        all_candidates = list(base_qs.order_by("-power_cv", "-published_at")[:60])
        from apps.catalog.calculators import _norm_token

        sports_list = [
            v
            for v in all_candidates
            if _norm_token(str((v.dynamic_attributes or {}).get("carroceria") or "")) in ("coupe", "cabrio")
            or "sport" in _norm_token(str((v.dynamic_attributes or {}).get("tipo_moto") or ""))
            or "superbike" in _norm_token(str((v.dynamic_attributes or {}).get("tipo_moto") or ""))
            or (v.category.slug == "coches" and v.power_cv >= 450)
            or (v.category.slug == "motos" and v.power_cv >= 180)
        ][:4]

        # SUV premium
        suvs_list = sorted(
            [
                v
                for v in all_candidates
                if _norm_token(str((v.dynamic_attributes or {}).get("carroceria") or "")) == "suv"
                or "suv" in _norm_token(v.title)
                or "range rover" in _norm_token(v.model_name)
                or "cayenne" in _norm_token(v.model_name)
            ],
            key=lambda x: (-x.price_eur, -x.power_cv),
        )[:4]

        # Berlinas ejecutivas
        sedans_list = sorted(
            [
                v
                for v in all_candidates
                if _norm_token(str((v.dynamic_attributes or {}).get("carroceria") or "")) in ("berlina", "familiar")
                or "berlina" in _norm_token(v.title)
                or "taycan" in _norm_token(v.model_name)
            ],
            key=lambda x: (-x.price_eur, -x.power_cv),
        )[:4]

        # Híbridos y eléctricos
        hybrid_ev_list = list(
            base_qs.filter(fuel_type__in=["electrico", "hibrido"]).order_by("-power_cv", "-published_at")[:4]
        )

        # Selección editorial del director de producto (sin diferir la descripción: 1 sola consulta)
        flagship = base_qs.defer(None).order_by("-price_eur", "-power_cv").first()

        # Una única consulta de imágenes para todas las colecciones editoriales (antes: una por
        # colección). Se cuelga del caché de objetos precargados de Django para que el serializador
        # lea `listing.images.all()` sin tocar la base de datos.
        collections = (
            featured_list,
            latest_list,
            opportunities_list,
            sports_list,
            suvs_list,
            sedans_list,
            hybrid_ev_list,
            all_candidates,
            [flagship] if flagship is not None else [],
        )
        # Una misma ficha puede venir de dos consultas distintas (instancias diferentes), así que
        # el caché de precarga se aplica a cada instancia, no solo a una por identificador.
        every_listing: list[VehicleListing] = [item for collection in collections for item in collection]
        if every_listing:
            images_by_listing: dict[int, list] = {}
            for image in ListingImage.objects.filter(
                listing_id__in={item.pk for item in every_listing}
            ).order_by("display_order", "id"):
                images_by_listing.setdefault(image.listing_id, []).append(image)
            for listing in every_listing:
                listing._prefetched_objects_cache = {"images": images_by_listing.get(listing.pk, [])}

        # Serialización compartida: 16 de los 35 vehículos de la portada aparecen en dos o más
        # colecciones. Serializar por `pk` una sola vez evita repetir el cálculo de imagen
        # principal, galería, distintivo DGT e indicador de mercado, y el JSON resultante es
        # idéntico al de antes (cada colección conserva sus objetos completos). Compartir el
        # mismo diccionario es seguro porque la personalización por favoritos ya trabaja sobre
        # una copia profunda y el resto del camino solo lee.
        serialized_listings: dict[int, object] = {}

        def serialize_collection(items) -> list:
            output = []
            for item in items:
                data = serialized_listings.get(item.pk)
                if data is None:
                    data = VehicleListingListSerializer(item, context=ser_ctx).data
                    serialized_listings[item.pk] = data
                output.append(data)
            return output

        editorial_selection = None
        if flagship is not None:
            editorial_selection = {
                "vehicle": serialize_collection([flagship])[0],
                "curatorial_headline_es": (
                    f"{flagship.brand.name} {flagship.model_name}: arquitectura de {flagship.power_cv} CV "
                    f"con procedencia contrastada en {flagship.city}"
                ),
                "curatorial_note_es": (
                    flagship.description[:240].rstrip() + ("…" if len(flagship.description) > 240 else "")
                ),
            }

        price_drop_highlights = []
        seen_drop_ids: set[int] = set()
        recent_drops_qs = (
            ListingPriceHistory.objects.filter(
                listing__status="published",
                listing__category__is_active=True,
                new_price_eur__lt=F("previous_price_eur"),
            )
            .select_related("listing", "listing__brand")
            .order_by("-created_at", "-id")
        )
        for entry in recent_drops_qs[:15]:
            if entry.listing_id in seen_drop_ids:
                continue
            seen_drop_ids.add(entry.listing_id)
            prev_p = max(1, int(entry.previous_price_eur))
            curr_p = int(entry.listing.price_eur)
            effective_drop = max(int(prev_p - int(entry.new_price_eur)), int(prev_p - curr_p))
            if effective_drop <= 0:
                continue
            drop_pct = round((effective_drop / prev_p) * 100.0, 1)
            price_drop_highlights.append(
                {
                    "slug": entry.listing.slug,
                    "title": entry.listing.title,
                    "brand_name": entry.listing.brand.name,
                    "city": entry.listing.city or entry.listing.province or "España",
                    "previous_price_eur": prev_p,
                    "new_price_eur": curr_p,
                    "drop_eur": effective_drop,
                    "drop_pct": drop_pct,
                    "monthly_from_eur": compute_quick_monthly_from_eur(curr_p),
                }
            )
            if len(price_drop_highlights) >= 3:
                break

        # Preguntas frecuentes incluidas en el mismo payload: la portada se hidrata con 1 sola petición.
        faq_payload = cache.get("vertice:cms_faqs:v1")
        if faq_payload is None:
            from apps.cms.models import FaqItem
            from apps.cms.serializers import FaqItemSerializer

            faq_payload = {"results": FaqItemSerializer(FaqItem.objects.filter(is_visible=True), many=True).data}
            cache.set("vertice:cms_faqs:v1", faq_payload, timeout=300)

        payload = {
            "faqs": faq_payload.get("results", []),
            "summary": {
                "published_total": published_total,
                "dgt_eco_zero_count": dgt_eco_zero_count,
                "min_monthly_from_eur": min_monthly_from_eur,
                "brands_active_count": len(most_searched_brands),
            },
            "featured_vehicles": serialize_collection(featured_list),
            "latest_arrivals": serialize_collection(latest_list),
            "exclusive_opportunities": serialize_collection(opportunities_list),
            "most_searched_brands": most_searched_brands,
            "sports_vehicles": serialize_collection(sports_list),
            "premium_suvs": serialize_collection(suvs_list),
            "executive_sedans": serialize_collection(sedans_list),
            "hybrid_electric_vehicles": serialize_collection(hybrid_ev_list),
            "editorial_selection": editorial_selection,
            "price_drop_highlights": price_drop_highlights,
        }

        if not is_admin:
            cache.set(cache_key, payload, timeout=120)
            if is_auth and fav_ids:
                import copy

                personalized = copy.deepcopy(payload)
                for col_key in (
                    "featured_vehicles",
                    "latest_arrivals",
                    "exclusive_opportunities",
                    "sports_vehicles",
                    "premium_suvs",
                    "executive_sedans",
                    "hybrid_electric_vehicles",
                ):
                    for card in personalized.get(col_key, []):
                        if card.get("slug") in fav_slugs:
                            card["is_favorited"] = True
                return Response(personalized)

        return Response(payload)


def build_public_catalog_pulse_payload(*, force_refresh: bool = False) -> dict:
    """Construye (o recupera de caché) el pulso agregado del catálogo público.

    Reutilizable por ``GET /catalog/pulse/`` y por ``GET /catalog/listings/?include_pulse=1``
    para que el catálogo se hidrate en un único viaje de red, sin SQL adicional en caliente.
    """
    from django.core.cache import cache
    from django.db.models import Count, F, Min

    from apps.catalog.calculators import build_dgt_badge_q, compute_quick_monthly_from_eur
    from apps.catalog.models import ListingPriceHistory

    cache_key = "vertice:catalog_pulse:v1"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    published_qs = VehicleListing.objects.filter(status="published", category__is_active=True)
    published_total = published_qs.count()
    min_price_val = published_qs.aggregate(m=Min("price_eur"))["m"] or 0
    min_monthly_from_eur = compute_quick_monthly_from_eur(int(min_price_val)) if min_price_val else 0

    q_zero = build_dgt_badge_q("0")
    q_eco = build_dgt_badge_q("ECO")
    dgt_eco_zero_count = (
        published_qs.filter(q_zero | q_eco).count() if (q_zero is not None and q_eco is not None) else 0
    )

    drops_qs = (
        ListingPriceHistory.objects.filter(
            listing__status="published",
            listing__category__is_active=True,
            new_price_eur__lt=F("previous_price_eur"),
        )
        .select_related("listing", "listing__brand")
        .order_by("-created_at")
    )
    seen_ids: set[int] = set()
    highlights = []
    for entry in drops_qs[:12]:
        if entry.listing_id in seen_ids:
            continue
        seen_ids.add(entry.listing_id)
        highlights.append(
            {
                "slug": entry.listing.slug,
                "title": entry.listing.title,
                "brand_name": entry.listing.brand.name,
                "previous_price_eur": entry.previous_price_eur,
                "new_price_eur": entry.new_price_eur,
                "drop_eur": int(entry.previous_price_eur) - int(entry.new_price_eur),
            }
        )
        if len(highlights) >= 3:
            break

    cats_agg = (
        VehicleCategory.objects.filter(is_active=True)
        .annotate(
            published_count=Count("listings", filter=Q(listings__status="published")),
            from_price_eur=Min("listings__price_eur", filter=Q(listings__status="published")),
        )
        .order_by("display_order", "name")
    )
    categories_summary = [
        {
            "slug": c.slug,
            "name": c.name,
            "published_count": int(c.published_count or 0),
            "from_price_eur": int(c.from_price_eur or 0),
        }
        for c in cats_agg
    ]

    payload = {
        "published_total": published_total,
        "dgt_eco_zero_count": dgt_eco_zero_count,
        "min_monthly_from_eur": min_monthly_from_eur,
        "recent_price_drops_count": len(seen_ids),
        "price_drop_highlights": highlights,
        "categories_summary": categories_summary,
    }
    cache.set(cache_key, payload, timeout=120)
    return payload


class PublicCatalogPulseView(APIView):
    """Métricas agregadas y oportunidades con rebaja reciente calculadas 100 % en servidor para portada."""

    permission_classes = [AllowAny]

    def get(self, _request):
        return Response(build_public_catalog_pulse_payload(), status=status.HTTP_200_OK)


def build_seller_dashboard_summary(user) -> dict:
    """Resumen comercial del vendedor autenticado, reutilizable por su endpoint y por el listado unificado."""
    from django.db import connection

    # Una única consulta agrega el inventario propio y su tracción comercial
    # (antes: 1 aggregate del ORM + 1 cursor SQL = 2 viajes a base de datos).
    listing_tbl = connection.ops.quote_name(VehicleListing._meta.db_table)
    fav_tbl = connection.ops.quote_name(Favorite._meta.db_table)
    inq_tbl = connection.ops.quote_name(SellerContactRequest._meta.db_table)
    appt_tbl = connection.ops.quote_name(ViewingAppointment._meta.db_table)
    status_col = connection.ops.quote_name("status")
    price_col = connection.ops.quote_name("price_eur")
    owner_col = connection.ops.quote_name("owner_id")
    uid = int(user.id)
    with connection.cursor() as cur:
        cur.execute(
            "SELECT COUNT(*), "  # nosec B608 - nombres de tabla/columna citados; los valores van como parámetros
            f"COUNT(*) FILTER (WHERE {status_col} = %s), "
            f"COUNT(*) FILTER (WHERE {status_col} = %s), "
            f"COUNT(*) FILTER (WHERE {status_col} = %s), "
            f"COUNT(*) FILTER (WHERE {status_col} = %s), "
            f"COALESCE(SUM({price_col}) FILTER (WHERE {status_col} IN (%s, %s)), 0), "
            f"(SELECT COUNT(*) FROM {fav_tbl} f INNER JOIN {listing_tbl} l ON f.listing_id = l.id WHERE l.owner_id = %s), "
            f"(SELECT COUNT(*) FROM {inq_tbl} i INNER JOIN {listing_tbl} l ON i.listing_id = l.id WHERE l.owner_id = %s AND i.status = %s), "
            f"(SELECT COUNT(*) FROM {appt_tbl} a INNER JOIN {listing_tbl} l ON a.listing_id = l.id WHERE l.owner_id = %s AND a.status = %s) "
            f"FROM {listing_tbl} WHERE {owner_col} = %s",
            [
                "published",
                "pending_moderation",
                "draft",
                "sold",
                "published",
                "pending_moderation",
                uid,
                uid,
                "new",
                uid,
                "pending",
                uid,
            ],
        )
        (
            total_count,
            published_count,
            pending_moderation_count,
            draft_count,
            sold_count,
            total_portfolio_eur,
            fav_cnt,
            inq_cnt,
            appt_cnt,
        ) = cur.fetchone()

    total_count = int(total_count or 0)
    published_count = int(published_count or 0)
    pending_moderation_count = int(pending_moderation_count or 0)
    draft_count = int(draft_count or 0)
    sold_count = int(sold_count or 0)
    total_portfolio_eur = int(total_portfolio_eur or 0)
    favorites_received_count = int(fav_cnt or 0)
    unanswered_inquiries_count = int(inq_cnt or 0)
    pending_appointments_count = int(appt_cnt or 0)

    tips: list[str] = []
    if unanswered_inquiries_count > 0:
        inq_noun = "1 consulta" if unanswered_inquiries_count == 1 else f"{unanswered_inquiries_count} consultas"
        tips.append(
            f"Tienes {inq_noun} de interesados sin responder: contestar rápido multiplica tus opciones de cerrar la venta."
        )
    if pending_appointments_count > 0:
        appt_noun = (
            "1 solicitud de visita o prueba pendiente"
            if pending_appointments_count == 1
            else f"{pending_appointments_count} solicitudes de visita o prueba pendientes"
        )
        tips.append(f"Tienes {appt_noun} de confirmar en tu agenda.")
    if pending_moderation_count > 0:
        if pending_moderation_count == 1:
            tips.append(
                "Tienes 1 anuncio en revisión comercial; te avisaremos en cuanto quede publicado."
            )
        else:
            tips.append(
                f"Tienes {pending_moderation_count} anuncios en revisión comercial; te avisaremos en cuanto queden publicados."
            )
    if published_count == 0 and draft_count == 0:
        tips.append(
            "Aún no tienes vehículos activos. Pulsa «Nuevo anuncio» y usa el tasador automático para publicar en menos de 2 minutos."
        )
    if not tips:
        tips.append(
            "Tus anuncios están al día y sin mensajes pendientes. Mantén fotografías luminosas para atraer más favoritos."
        )

    return {
        "published_count": published_count,
        "pending_moderation_count": pending_moderation_count,
        "draft_count": draft_count,
        "sold_count": sold_count,
        "total_portfolio_eur": total_portfolio_eur,
        "favorites_received_count": favorites_received_count,
        "unanswered_inquiries_count": unanswered_inquiries_count,
        "pending_appointments_count": pending_appointments_count,
        "action_tips_es": tips,
    }


def build_my_valuation_requests(user, *, limit: int = 100) -> list[dict]:
    """Solicitudes de tasación propias del usuario, reutilizable por su endpoint y por el listado unificado."""
    q_filter = Q(requester_user=user)
    if getattr(user, "email_verified", False) and user.email:
        q_filter |= Q(requester_user__isnull=True, requester_email__iexact=user.email)
    items = list(ValuationReviewRequest.objects.filter(q_filter)[:limit])
    return [_serialize_valuation_request(v) for v in items]


class SellerDashboardSummaryView(APIView):
    """Resumen ejecutivo comercial 100 % Backend para el vendedor autenticado (particular o profesional)."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(build_seller_dashboard_summary(request.user), status=status.HTTP_200_OK)


class PublicVehicleAdvisorView(APIView):
    """Asesor guiado en 3 pasos ejecutado 100 % en servidor para recomendar el vehículo ideal sin jerga técnica."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import recommend_vehicles_for_buyer

        data = request.data if isinstance(request.data, dict) else {}
        try:
            advisor = recommend_vehicles_for_buyer(
                usage_profile=str(data.get("usage_profile", "ciudad_diario")),
                payment_mode=str(data.get("payment_mode", "monthly")),
                max_monthly_eur=int(data.get("max_monthly_eur", 400)),
                down_payment_eur=int(data.get("down_payment_eur", 5000)),
                months=int(data.get("months", 60)),
                region=str(data.get("region", "Madrid")),
                max_price_eur=int(data.get("max_price_eur", 45000)),
                needs_zbe_access=bool(data.get("needs_zbe_access", False)),
                limit=int(data.get("limit", 6)),
            )
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "invalid_advisor_params",
                        "message": "Por favor, revisa los importes indicados para calcular tus recomendaciones.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        fav_ids = _user_favorited_ids(request)
        results_payload = []
        for entry in advisor["matched_items"]:
            ser_data = dict(
                VehicleListingListSerializer(
                    entry["listing"],
                    context={"request": request, "favorited_ids": fav_ids},
                ).data
            )
            ser_data["match_score_pct"] = entry["match_score_pct"]
            ser_data["match_reasons_es"] = entry["match_reasons_es"]
            results_payload.append(ser_data)

        return Response(
            {
                "usage_profile": advisor["usage_profile"],
                "payment_mode": advisor["payment_mode"],
                "effective_max_vehicle_price_eur": advisor["effective_max_vehicle_price_eur"],
                "needs_zbe_access": advisor["needs_zbe_access"],
                "advisor_summary_es": advisor["advisor_summary_es"],
                "results": results_payload,
            },
            status=status.HTTP_200_OK,
        )


class PublicListingInspectionGuideView(APIView):
    """Guía práctica 100 % Backend de puntos mecánicos a revisar y preguntas en 1 clic para el comprador."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import build_vehicle_inspection_guide
        from apps.catalog.models import get_catalog_cache_epoch

        epoch = get_catalog_cache_epoch()
        cache_key = f"vertice:inspection_guide:v1:e{epoch}:{slug}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand").defer("description", "moderation_notes"),
            slug=slug,
            status="published",
        )
        payload = build_vehicle_inspection_guide(listing)
        cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingAvailableSlotsView(APIView):
    """Próximos huecos libres reales 100 % Backend para reservar visita o prueba sin solapamientos."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache
        from django.utils import timezone

        from apps.catalog.calculators import compute_available_appointment_slots
        from apps.catalog.models import get_catalog_cache_epoch

        epoch = get_catalog_cache_epoch()
        hour_bucket = timezone.localtime(timezone.now()).strftime("%Y%m%d%H")
        cache_key = f"vertice:avail_slots:v1:e{epoch}:{hour_bucket}:{slug}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.defer("description", "moderation_notes"),
            slug=slug,
            status="published",
        )
        payload = {"slots": compute_available_appointment_slots(listing)}
        cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingFinancingScenariosView(APIView):
    """Comparativa instantánea 100 % Backend de cuotas y TAE a 36, 60 y 84 meses."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import compute_financing_term_scenarios
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        try:
            dp_pct = int(request.query_params.get("down_payment_pct", 20))
        except (TypeError, ValueError):
            dp_pct = 20

        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = f"vertice:fin_scenarios:v1:e{epoch}:c{cfg_ver}:{slug}:{dp_pct}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.defer("description", "moderation_notes"),
            slug=slug,
            status="published",
        )
        payload = compute_financing_term_scenarios(price_eur=listing.price_eur, down_payment_pct=dp_pct)
        cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class PublicSmartSearchView(APIView):
    """Buscador en lenguaje cotidiano 100 % Backend para compradores sin conocimientos técnicos."""

    permission_classes = [AllowAny]

    def post(self, request):
        from apps.catalog.calculators import parse_and_execute_smart_search

        query_es = str(request.data.get("query_es", "")).strip()
        if len(query_es) < 3:
            return Response(
                {
                    "error": {
                        "code": "query_too_short",
                        "message": "Escribe con tus palabras qué tipo de vehículo o presupuesto estás buscando.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        parsed = parse_and_execute_smart_search(query_es)
        fav_ids = _user_favorited_ids(request)
        serialized = VehicleListingListSerializer(
            parsed["matched_listings"],
            many=True,
            context={"request": request, "favorited_ids": fav_ids},
        ).data
        return Response(
            {
                "query_es": parsed["query_es"],
                "understood_filters": parsed["understood_filters"],
                "catalog_params": parsed["catalog_params"],
                "detected_chips": parsed["detected_chips"],
                "interpretation_es": parsed["interpretation_es"],
                "results": serialized,
            },
            status=status.HTTP_200_OK,
        )


class SellerListingQualityScoreView(APIView):
    """Diagnóstico comercial 100 % Backend para ayudar al vendedor a mejorar su anuncio."""

    permission_classes = [IsAuthenticated]

    def get(self, request, public_id: str):
        from apps.catalog.calculators import compute_seller_listing_quality_score

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand").prefetch_related("images"),
            public_id=public_id,
            owner=request.user,
        )
        return Response(compute_seller_listing_quality_score(listing), status=status.HTTP_200_OK)


class PublicListingSummarySheetView(APIView):
    """Ficha resumen ejecutiva 100 % Backend en español llano lista para guardar o compartir."""

    permission_classes = [AllowAny]

    def get(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import build_buyer_plain_summary_sheet
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = f"vertice:summary_sheet:v1:e{epoch}:c{cfg_ver}:{slug}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
            ),
            slug=slug,
            status="published",
        )
        payload = build_buyer_plain_summary_sheet(listing)
        cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingCashVsFinancingView(APIView):
    """Comparador llave en mano 100 % Backend: Pago al Contado vs. Financiado."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import compute_cash_vs_financing_comparison
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        body = request.data if isinstance(request.data, dict) else {}
        explicit_region = str(body.get("region") or "")[:64]
        try:
            dp_pct = float(body.get("down_payment_pct", 20.0))
        except (TypeError, ValueError):
            dp_pct = 20.0
        try:
            months = int(body.get("months", 60))
        except (TypeError, ValueError):
            months = 60

        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = f"vertice:cash_vs_fin:v1:e{epoch}:c{cfg_ver}:{slug}:{explicit_region}:{dp_pct:.2f}:{months}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
                "owner__sanction_reason",
            ),
            slug=slug,
            status="published",
        )
        region = explicit_region or str(listing.province or "Madrid")[:64]
        result = compute_cash_vs_financing_comparison(
            listing,
            region=region,
            down_payment_pct=dp_pct,
            months=months,
        )
        cache.set(cache_key, result, timeout=60)
        return Response(result, status=status.HTTP_200_OK)


class SellerListingPriceImpactView(APIView):
    """Simulador privado 100 % Backend de impacto comercial al ajustar el precio del anuncio."""

    permission_classes = [IsAuthenticated]

    def post(self, request, public_id: str):
        from apps.catalog.calculators import compute_seller_price_impact_simulation

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand"),
            public_id=public_id,
            owner=request.user,
        )
        body = request.data if isinstance(request.data, dict) else {}
        try:
            sim_price = int(body.get("simulated_price_eur", listing.price_eur))
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Indique un importe numérico válido en euros.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(
            compute_seller_price_impact_simulation(listing, simulated_price_eur=sim_price),
            status=status.HTTP_200_OK,
        )


class PublicListingEconomyCheckView(APIView):
    """Comprobador 100 % Backend de encaje real en la economía mensual del comprador."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import compute_personal_economy_check

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner"),
            slug=slug,
            status="published",
        )
        body = request.data if isinstance(request.data, dict) else {}
        try:
            income = int(body.get("monthly_net_income_eur", 2400))
            if "down_payment_eur" in body and body.get("down_payment_eur") is not None:
                dp = int(body.get("down_payment_eur", 4000))
            elif "down_payment_pct" in body and body.get("down_payment_pct") is not None:
                dp = int(round(listing.price_eur * (float(body.get("down_payment_pct", 20.0)) / 100.0)))
            else:
                dp = 4000
            months = int(body.get("months", 60))
            annual_km = int(body.get("annual_km", 15000))
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Revisa que los importes de ingresos y entrada sean números válidos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        region = str(body.get("region") or listing.province or "Madrid")[:64]
        result = compute_personal_economy_check(
            listing,
            monthly_net_income_eur=income,
            down_payment_eur=dp,
            months=months,
            region=region,
            annual_km=annual_km,
        )
        return Response(result, status=status.HTTP_200_OK)


class PublicListingZbeMobilityCheckView(APIView):
    """
    Comprobador 100 % en servidor de movilidad urbana ZBE 2026, aparcamiento regulado SER/ORA
    y ahorro anual estimado por ciudad española sobre el canal cifrado de API.
    """

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import compute_zbe_urban_mobility_check

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand"),
            slug=slug,
            status="published",
        )
        body = request.data if isinstance(request.data, dict) else {}
        city = str(body.get("city") or listing.city or listing.province or "Madrid").strip()[:64]
        parks_on_street = bool(body.get("parks_on_street", True))
        result = compute_zbe_urban_mobility_check(
            listing,
            city=city,
            parks_on_street=parks_on_street,
        )
        return Response(result, status=status.HTTP_200_OK)


class PublicListingResidualValueView(APIView):
    """Proyección 100 % Backend de valor residual y curva anual de depreciación (con aislamiento de borradores)."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from django.core.cache import cache

        from apps.catalog.calculators import calculate_residual_value_projection
        from apps.catalog.models import get_catalog_cache_epoch
        from apps.platform_config.services import get_published_bundle

        body = request.data if isinstance(request.data, dict) else {}
        try:
            annual_km = int(body.get("annual_km", 15000))
            horizon_years = int(body.get("horizon_years", 5))
        except (TypeError, ValueError):
            return Response(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Indica un kilometraje anual y un horizonte numérico válidos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        epoch = get_catalog_cache_epoch()
        cfg_ver = get_published_bundle().get("version", 1)
        cache_key = f"vertice:residual_val:v1:e{epoch}:c{cfg_ver}:{slug}:{annual_km}:{horizon_years}"
        cached = cache.get(cache_key)
        if cached is not None:
            return Response(cached, status=status.HTTP_200_OK)

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner").defer(
                "description",
                "moderation_notes",
                "owner__phone",
                "owner__mfa_secret",
                "owner__password",
                "owner__custom_permissions",
                "owner__sanction_reason",
            ),
            slug=slug,
        )
        if listing.status != "published":
            is_owner = request.user.is_authenticated and listing.owner_id == request.user.id
            is_mod = request.user.is_authenticated and request.user.has_platform_perm("moderation.review_listings")
            if not (is_owner or is_mod):
                return Response(
                    {"error": {"code": "listing_unavailable", "message": "Vehículo no disponible."}},
                    status=status.HTTP_404_NOT_FOUND,
                )

        payload = calculate_residual_value_projection(
            listing,
            annual_km=annual_km,
            horizon_years=horizon_years,
        )
        if listing.status == "published":
            cache.set(cache_key, payload, timeout=60)
        return Response(payload, status=status.HTTP_200_OK)


class MyAppointmentCalendarIcsView(APIView):
    """Exportación iCalendar (.ics) RFC 5545 saneada para citas concertadas (comprador, propietario o moderador)."""

    permission_classes = [IsAuthenticated]

    def get(self, request, public_id: str):
        from apps.catalog.calculators import build_appointment_ics_payload

        appt = get_object_or_404(
            ViewingAppointment.objects.select_related("listing", "listing__owner"),
            public_id=public_id,
        )
        is_requester = appt.requester_user_id == request.user.id
        is_seller = appt.listing.owner_id == request.user.id
        is_mod = request.user.has_platform_perm("moderation.review_listings")
        if not (is_requester or is_seller or is_mod):
            return Response(
                {"error": {"code": "not_found", "message": "Cita no encontrada."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(build_appointment_ics_payload(appt), status=status.HTTP_200_OK)


def _ensure_listing_public_or_authorized(request, listing: VehicleListing) -> bool:
    if listing.status == "published":
        return True
    if request.user.is_authenticated:
        if listing.owner_id == request.user.id or request.user.has_platform_perm("moderation.review_listings"):
            return True
    return False


class PublicListingContractDraftView(APIView):
    """Generador 100 % Backend de borrador de contrato de compraventa o acuerdo de señal/reserva."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import build_vehicle_contract_draft

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner"),
            slug=slug,
        )
        if not _ensure_listing_public_or_authorized(request, listing):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "Vehículo no disponible."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        body = request.data if isinstance(request.data, dict) else {}
        try:
            agreed_price = int(body["agreed_price_eur"]) if body.get("agreed_price_eur") not in (None, "") else None
            deposit_eur = int(body.get("deposit_eur", 1500))
            reservation_days = int(body.get("reservation_days", 10))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "validation_error", "message": "Revisa los importes numéricos indicados."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = build_vehicle_contract_draft(
            listing,
            document_kind=str(body.get("document_kind") or "compraventa"),
            agreed_price_eur=agreed_price,
            deposit_eur=deposit_eur,
            reservation_days=reservation_days,
            region=str(body.get("region") or listing.province or "Madrid"),
            buyer_full_name=str(body.get("buyer_full_name") or ""),
            buyer_doc_id=str(body.get("buyer_doc_id") or ""),
            buyer_city=str(body.get("buyer_city") or ""),
            seller_full_name=str(body.get("seller_full_name") or ""),
            seller_doc_id=str(body.get("seller_doc_id") or ""),
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicListingDeliveryEstimateView(APIView):
    """Calculadora geodésica 100 % Backend de recogida personal vs. transporte abierto/cubierto."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import calculate_vehicle_delivery_estimate

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner"),
            slug=slug,
        )
        if not _ensure_listing_public_or_authorized(request, listing):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "Vehículo no disponible."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        body = request.data if isinstance(request.data, dict) else {}
        destination_city = str(body.get("destination_city") or "Madrid")[:64]
        return Response(
            calculate_vehicle_delivery_estimate(listing, destination_city=destination_city),
            status=status.HTTP_200_OK,
        )


class PublicListingOfferPreviewView(APIView):
    """Estudio 100 % Backend de propuesta económica formal del comprador."""

    permission_classes = [AllowAny]

    def post(self, request, slug: str):
        from apps.catalog.calculators import build_purchase_offer_preview

        listing = get_object_or_404(
            VehicleListing.objects.select_related("category", "brand", "owner"),
            slug=slug,
        )
        if not _ensure_listing_public_or_authorized(request, listing):
            return Response(
                {"error": {"code": "listing_unavailable", "message": "Vehículo no disponible."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        body = request.data if isinstance(request.data, dict) else {}
        try:
            offered_price = int(body.get("offered_price_eur") or listing.price_eur)
            timeline_days = int(body.get("timeline_days", 7))
        except (TypeError, ValueError):
            return Response(
                {"error": {"code": "validation_error", "message": "Indica un importe numérico válido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payload = build_purchase_offer_preview(
            listing,
            offered_price_eur=offered_price,
            payment_method=str(body.get("payment_method") or "cash"),
            region=str(body.get("region") or listing.province or "Madrid"),
            timeline_days=timeline_days,
        )
        return Response(payload, status=status.HTTP_200_OK)














