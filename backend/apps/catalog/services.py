"""Reglas de negocio de validación de atributos dinámicos y máquina de estados de anuncios."""
from __future__ import annotations

from typing import Any

from django.core.exceptions import ValidationError
from django.utils import timezone

from apps.catalog.models import DynamicAttributeDefinition, VehicleCategory, VehicleListing
from apps.platform_config.services import get_published_section


def validate_dynamic_attributes_for_category(
    category: VehicleCategory,
    raw_attrs: Any,
    *,
    enforce_required: bool = True,
) -> dict[str, Any]:
    if raw_attrs is None:
        raw_attrs = {}
    if not isinstance(raw_attrs, dict):
        raise ValidationError({"dynamic_attributes": "Los atributos técnicos deben enviarse como un objeto clave-valor."})

    defs = list(DynamicAttributeDefinition.objects.filter(category=category, is_active=True))
    defs_by_key = {d.key: d for d in defs}
    cleaned: dict[str, Any] = {}

    for d in defs:
        val = raw_attrs.get(d.key)
        if val in (None, ""):
            if enforce_required and d.is_required:
                raise ValidationError({f"dynamic_attributes.{d.key}": f"El campo '{d.label}' es obligatorio."})
            continue

        if d.field_type == "number":
            try:
                num = float(val)
            except (TypeError, ValueError) as exc:
                raise ValidationError({f"dynamic_attributes.{d.key}": f"'{d.label}' debe ser numérico."}) from exc
            if d.min_value is not None and num < d.min_value:
                raise ValidationError({f"dynamic_attributes.{d.key}": f"'{d.label}' no puede ser menor que {d.min_value}."})
            if d.max_value is not None and num > d.max_value:
                raise ValidationError({f"dynamic_attributes.{d.key}": f"'{d.label}' no puede superar {d.max_value}."})
            cleaned[d.key] = int(num) if num.is_integer() else round(num, 2)

        elif d.field_type == "select":
            sval = str(val).strip()
            allowed_opts = [str(o) for o in (d.options or [])]
            if allowed_opts and sval not in allowed_opts:
                raise ValidationError(
                    {f"dynamic_attributes.{d.key}": f"Valor '{sval}' no permitido para '{d.label}'."}
                )
            cleaned[d.key] = sval

        elif d.field_type == "boolean":
            cleaned[d.key] = bool(val) if isinstance(val, bool) else str(val).lower() in ("true", "1", "si", "sí")

        else:
            sval = str(val).strip()[:160]
            if "<script" in sval.lower() or "javascript:" in sval.lower():
                raise ValidationError({f"dynamic_attributes.{d.key}": "Contenido no permitido."})
            cleaned[d.key] = sval

    # Ignorar claves arbitrarias no definidas en el esquema activo
    for k in raw_attrs:
        if k not in defs_by_key:
            continue

    return cleaned


def check_seller_listing_quota(owner) -> None:
    if owner.role_slug == "admin" or owner.is_superuser:
        return
    policy = get_published_section("users_permissions")
    limit_key = "max_active_listings_professional" if owner.seller_type == "professional" else "max_active_listings_seller"
    max_allowed = int(policy.get(limit_key, 12))
    active_count = VehicleListing.objects.filter(
        owner=owner,
        status__in=["pending_moderation", "published", "paused"],
    ).count()
    if active_count >= max_allowed:
        raise ValidationError(
            {"quota": f"Ha alcanzado el límite configurado de {max_allowed} anuncios simultáneos para su perfil."}
        )


def apply_listing_transition(*, listing: VehicleListing, action: str, actor, notes: str = "") -> VehicleListing:
    from apps.notifications.services import (
        dispatch_saved_search_matches_for_listing,
        emit_user_notification,
        render_safe_template,
    )

    is_moderator = actor.has_platform_perm("moderation.review_listings")
    is_owner = listing.owner_id == actor.pk

    if not is_owner and not is_moderator:
        raise ValidationError({"permission": "No tiene autorización sobre este anuncio."})

    modules_cfg = get_published_section("modules_features")
    prior_mod = bool(modules_cfg.get("prior_moderation", True))
    prev_status = listing.status

    if action in ("submit", "submit_review", "resume"):
        if not is_owner and not is_moderator:
            raise ValidationError({"action": "Solo el titular puede enviar el anuncio a publicación."})
        if listing.status == "pending_moderation" and not is_moderator:
            return listing
        if listing.status not in ("draft", "rejected", "paused", "pending_moderation"):
            raise ValidationError({"status": f"No se puede enviar un anuncio desde el estado '{listing.status}'."})
        if prior_mod and not is_moderator:
            listing.status = "pending_moderation"
        else:
            listing.status = "published"
            if not listing.published_at:
                listing.published_at = timezone.now()

    elif action == "pause":
        if listing.status != "published":
            raise ValidationError({"status": "Solo los anuncios publicados pueden pausarse."})
        listing.status = "paused"

    elif action == "mark_sold":
        if listing.status not in ("published", "paused"):
            raise ValidationError({"status": "Solo anuncios publicados o pausados pueden marcarse como vendidos."})
        listing.status = "sold"

    elif action == "withdraw":
        if listing.status == "sold":
            raise ValidationError({"status": "Un anuncio vendido ya está cerrado comercialmente."})
        listing.status = "withdrawn"

    elif action == "approve":
        if not is_moderator:
            raise ValidationError({"permission": "Solo moderadores o administradores pueden aprobar anuncios."})
        listing.status = "published"
        listing.moderation_notes = (notes or "").strip()[:400]
        if not listing.published_at:
            listing.published_at = timezone.now()

    elif action == "reject":
        if not is_moderator:
            raise ValidationError({"permission": "Solo administradores pueden rechazar solicitudes."})
        listing.status = "rejected"
        listing.moderation_notes = (notes or "Requiere revisión de datos o fotografías.").strip()[:400]

    elif action == "draft":
        if not is_moderator:
            raise ValidationError({"permission": "Solo administradores pueden pasar anuncios a estado borrador."})
        listing.status = "draft"

    else:
        raise ValidationError({"action": f"Transición desconocida: '{action}'."})

    listing.save()

    if prev_status != "published" and listing.status == "published":
        subj, body = render_safe_template(
            "listing_approved",
            {"user_name": listing.owner.full_name, "listing_title": listing.title},
            f"Tu anuncio '{listing.title}' ha sido publicado",
            f"Hola {listing.owner.full_name}, '{listing.title}' ya está visible en el catálogo.",
        )
        emit_user_notification(
            recipient=listing.owner,
            category="listing_approved",
            title=subj,
            body=body,
            action_url=f"/vehiculo/{listing.slug}",
            metadata={"listing_public_id": str(listing.public_id)},
        )
        dispatch_saved_search_matches_for_listing(listing)

    elif prev_status != "rejected" and listing.status == "rejected":
        subj, body = render_safe_template(
            "listing_rejected",
            {"user_name": listing.owner.full_name, "listing_title": listing.title},
            f"Revisión requerida en '{listing.title}'",
            f"Observaciones de moderación: {listing.moderation_notes}",
        )
        emit_user_notification(
            recipient=listing.owner,
            category="listing_rejected",
            title=subj,
            body=f"{body} ({listing.moderation_notes})"[:600],
            action_url="/mi-cuenta",
            metadata={"listing_public_id": str(listing.public_id)},
        )

    return listing


def get_allowed_listing_actions(listing: VehicleListing, actor) -> list[str]:
    """Calcula en servidor las acciones de ciclo de vida permitidas para el usuario y estado actuales."""
    if actor is None or not getattr(actor, "is_authenticated", False):
        return []
    is_moderator = actor.has_platform_perm("moderation.review_listings")
    is_owner = listing.owner_id == actor.pk
    if not is_owner and not is_moderator:
        return []
    if listing.status == "draft" and not is_moderator:
        return []

    actions: list[str] = []
    if listing.status == "rejected" or (listing.status == "draft" and is_moderator):
        actions.append("submit")
    elif listing.status == "paused":
        actions.extend(["resume", "mark_sold"])
    elif listing.status == "published":
        actions.extend(["pause", "mark_sold"])

    if listing.status not in ("sold", "withdrawn"):
        actions.append("withdraw")

    if is_moderator:
        if listing.status != "published":
            actions.append("approve")
        if listing.status != "rejected":
            actions.append("reject")
        if listing.status != "draft":
            actions.append("draft")

    return actions



def get_public_catalog_metadata() -> dict:
    """Proxy perezoso hacia el payload cacheado de metadatos del catálogo público.

    Permite que ``/api/v1/config/public/?include_catalog_metadata=1`` entregue configuración y
    metadatos en una sola petición sin duplicar la lógica de serialización.
    """
    from apps.catalog.views import build_public_catalog_metadata_payload

    return build_public_catalog_metadata_payload()
