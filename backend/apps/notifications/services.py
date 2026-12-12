"""Motor de notificaciones, coincidencia de búsquedas guardadas, alertas de precio y despacho Outbox."""
from __future__ import annotations

from datetime import timedelta
from typing import Any

from django.core.mail import send_mail
from django.db import transaction
from django.db.models import F, Q
from django.utils import timezone

from apps.notifications.models import InAppNotification, OutboxEvent, SavedSearchAlert
from apps.platform_config.services import get_published_section


def render_safe_template(template_key: str, context: dict[str, str], fallback_subject: str, fallback_body: str) -> tuple[str, str]:
    comms = get_published_section("communications")
    vis = get_published_section("visual_identity")
    templates = comms.get("templates", {})
    tpl = templates.get(template_key, {}) if isinstance(templates, dict) else {}

    subject = str(tpl.get("subject") or fallback_subject)
    body = str(tpl.get("body") or fallback_body)

    merged_ctx = {
        "platform_name": str(vis.get("brand_name", "VÉRTICE Motors")),
        **{k: str(v) for k, v in context.items()},
    }
    for key, val in merged_ctx.items():
        token = "{{" + key + "}}"
        subject = subject.replace(token, val)
        body = body.replace(token, val)

    return subject[:180], body[:600]


def emit_user_notification(
    *,
    recipient,
    category: str,
    title: str,
    body: str,
    action_url: str = "",
    metadata: dict[str, Any] | None = None,
    enqueue_email: bool = True,
) -> InAppNotification | None:
    if recipient is None or not getattr(recipient, "is_active", False) or getattr(recipient, "account_status", "") != "active":
        return None

    mods = get_published_section("modules_features")
    if not mods.get("notifications_center", True):
        return None

    notif = InAppNotification.objects.create(
        recipient=recipient,
        category=category,
        title=title[:180],
        body=body[:600],
        action_url=action_url[:240],
        metadata=metadata or {},
    )
    if enqueue_email and getattr(recipient, "email", ""):
        OutboxEvent.objects.create(
            event_type="email.notification",
            recipient=recipient.email,
            payload={
                "category": category,
                "subject": title[:180],
                "body": body[:600],
                "action_url": action_url[:240],
            },
        )
    return notif


def _listing_matches_alert(listing, alert: SavedSearchAlert, *, override_price_eur: int | None = None) -> bool:
    effective_price = int(listing.price_eur if override_price_eur is None else override_price_eur)
    if alert.category_slug and listing.category.slug != alert.category_slug:
        return False
    if alert.brand_slug and listing.brand.slug != alert.brand_slug:
        return False
    if alert.fuel_type and listing.fuel_type != alert.fuel_type:
        return False
    if alert.transmission and listing.transmission != alert.transmission:
        return False
    if alert.province:
        prov_norm = alert.province.strip().lower()
        if prov_norm not in listing.province.lower() and prov_norm not in listing.city.lower():
            return False
    if alert.min_price is not None and effective_price < alert.min_price:
        return False
    if alert.max_price is not None and effective_price > alert.max_price:
        return False
    if alert.min_year is not None and listing.year < alert.min_year:
        return False
    if alert.max_mileage is not None and listing.mileage_km > alert.max_mileage:
        return False
    if alert.query_text:
        q = alert.query_text.strip().lower()
        haystack = f"{listing.title} {listing.brand.name} {listing.model_name} {listing.city}".lower()
        if q not in haystack:
            return False

    dyn_filters = alert.dynamic_filters if isinstance(alert.dynamic_filters, dict) else {}
    listing_attrs = listing.dynamic_attributes if isinstance(listing.dynamic_attributes, dict) else {}
    for k, expected in dyn_filters.items():
        if expected in (None, ""):
            continue
        actual = listing_attrs.get(k)
        if str(actual).strip().lower() != str(expected).strip().lower():
            return False

    return True


def dispatch_saved_search_matches_for_listing(listing) -> int:
    """Evalúa de forma indexada las alertas activas cuando un vehículo pasa a estado publicado."""
    if listing.status != "published":
        return 0

    mods = get_published_section("modules_features")
    if not mods.get("saved_search_alerts", True) or not mods.get("notifications_center", True):
        return 0

    candidates = (
        SavedSearchAlert.objects.filter(
            is_active=True,
            user__is_active=True,
            user__account_status="active",
        )
        .filter(Q(category_slug="") | Q(category_slug=listing.category.slug))
        .filter(Q(brand_slug="") | Q(brand_slug=listing.brand.slug))
        .exclude(user_id=listing.owner_id)
        .select_related("user")
    )

    matched = 0
    now = timezone.now()
    notified_users: set[int] = set()

    for alert in candidates:
        if alert.user_id in notified_users:
            continue
        if _listing_matches_alert(listing, alert):
            emit_user_notification(
                recipient=alert.user,
                category="saved_search_match",
                title=f"Nueva unidad coincidente: {listing.title}",
                body=f"Tu alerta '{alert.name}' coincide con {listing.title} ({listing.year}) por {listing.price_eur:,} € en {listing.city}.".replace(",", "."),
                action_url=f"/vehiculo/{listing.slug}",
                metadata={"listing_public_id": str(listing.public_id), "alert_public_id": str(alert.public_id)},
                enqueue_email=(alert.frequency == "instant"),
            )
            SavedSearchAlert.objects.filter(pk=alert.pk).update(
                matches_count=F("matches_count") + 1,
                last_triggered_at=now,
            )
            notified_users.add(alert.user_id)
            matched += 1

    return matched


def count_price_drop_watchers(*, listing, previous_price_eur: int, new_price_eur: int) -> int:
    """Cuenta compradores únicos (favoritos + alertas de bajada activas) que recibirán aviso con la rebaja."""
    if listing.status != "published" or new_price_eur >= previous_price_eur:
        return 0

    from apps.catalog.models import Favorite

    watcher_ids: set[int] = set(
        Favorite.objects.filter(
            listing=listing,
            user__is_active=True,
            user__account_status="active",
        )
        .exclude(user_id=listing.owner_id)
        .values_list("user_id", flat=True)
    )

    alert_candidates = (
        SavedSearchAlert.objects.filter(
            is_active=True,
            user__is_active=True,
            user__account_status="active",
            max_price__isnull=False,
            max_price__lt=previous_price_eur,
            max_price__gte=new_price_eur,
        )
        .filter(Q(category_slug="") | Q(category_slug=listing.category.slug))
        .filter(Q(brand_slug="") | Q(brand_slug=listing.brand.slug))
        .exclude(user_id=listing.owner_id)
    )
    for alert in alert_candidates:
        if alert.user_id in watcher_ids:
            continue
        if _listing_matches_alert(listing, alert, override_price_eur=new_price_eur):
            watcher_ids.add(alert.user_id)

    return len(watcher_ids)


def dispatch_price_drop_alerts(*, listing, previous_price_eur: int, new_price_eur: int) -> int:
    """Notifica sin duplicados a compradores con favorito o alerta «Avísame si baja de precio» al rebajar importe."""
    if listing.status != "published" or new_price_eur >= previous_price_eur:
        return 0

    from apps.catalog.models import Favorite

    favs = (
        Favorite.objects.filter(
            listing=listing,
            user__is_active=True,
            user__account_status="active",
        )
        .exclude(user_id=listing.owner_id)
        .select_related("user")
    )
    diff = previous_price_eur - new_price_eur
    notified_users: set[int] = set()
    sent = 0
    for fav in favs:
        if fav.user_id in notified_users:
            continue
        emit_user_notification(
            recipient=fav.user,
            category="price_drop",
            title=f"Bajada de precio en tu favorito: {listing.title}",
            body=f"{listing.title} ha reducido su precio en {diff:,} € (ahora {new_price_eur:,} €).".replace(",", "."),
            action_url=f"/vehiculo/{listing.slug}",
            metadata={
                "listing_public_id": str(listing.public_id),
                "previous_price_eur": previous_price_eur,
                "new_price_eur": new_price_eur,
            },
        )
        notified_users.add(fav.user_id)
        sent += 1

    mods = get_published_section("modules_features")
    if mods.get("saved_search_alerts", True) and mods.get("notifications_center", True):
        now = timezone.now()
        alert_candidates = (
            SavedSearchAlert.objects.filter(
                is_active=True,
                user__is_active=True,
                user__account_status="active",
                max_price__isnull=False,
                max_price__lt=previous_price_eur,
                max_price__gte=new_price_eur,
            )
            .filter(Q(category_slug="") | Q(category_slug=listing.category.slug))
            .filter(Q(brand_slug="") | Q(brand_slug=listing.brand.slug))
            .exclude(user_id=listing.owner_id)
            .select_related("user")
        )
        for alert in alert_candidates:
            if not _listing_matches_alert(listing, alert, override_price_eur=new_price_eur):
                continue
            SavedSearchAlert.objects.filter(pk=alert.pk).update(
                matches_count=F("matches_count") + 1,
                last_triggered_at=now,
            )
            if alert.user_id in notified_users:
                continue
            emit_user_notification(
                recipient=alert.user,
                category="price_drop",
                title=f"¡Bajada de precio!: {listing.title}",
                body=f"{listing.title} ha bajado {diff:,} € y ahora está disponible por {new_price_eur:,} €.".replace(
                    ",", "."
                ),
                action_url=f"/vehiculo/{listing.slug}",
                metadata={
                    "listing_public_id": str(listing.public_id),
                    "alert_public_id": str(alert.public_id),
                    "previous_price_eur": previous_price_eur,
                    "new_price_eur": new_price_eur,
                },
                enqueue_email=(alert.frequency == "instant"),
            )
            notified_users.add(alert.user_id)
            sent += 1

    return sent


def process_pending_outbox_batch(*, batch_size: int = 50) -> dict[str, int]:
    """
    Procesa en lote eventos pendientes del Outbox usando bloqueo optimista/SKIP LOCKED
    para permitir múltiples workers concurrentes sin duplicar envíos.
    """
    now = timezone.now()
    delivered = 0
    retried = 0
    dead = 0

    stale_before = now - timedelta(minutes=5)
    with transaction.atomic():
        batch_ids = list(
            OutboxEvent.objects.select_for_update(skip_locked=True)
            .filter(
                Q(status="pending", next_retry_at__lte=now)
                | Q(status="processing", locked_at__lt=stale_before)
                | Q(status="processing", locked_at__isnull=True)
            )
            .order_by("next_retry_at", "id")
            .values_list("id", flat=True)[: max(1, min(500, batch_size))]
        )
        if batch_ids:
            OutboxEvent.objects.filter(id__in=batch_ids).update(status="processing", locked_at=now)

    for ev_id in batch_ids:
        ev = OutboxEvent.objects.filter(pk=ev_id).first()
        if ev is None:
            continue
        try:
            if ev.event_type == "email.notification":
                from django.conf import settings as dj_settings

                send_mail(
                    subject=str(ev.payload.get("subject", "Notificación VÉRTICE Motors")),
                    message=str(ev.payload.get("body", "")),
                    from_email=getattr(dj_settings, "DEFAULT_FROM_EMAIL", "notificaciones@verticemotors.es"),
                    recipient_list=[ev.recipient],
                    fail_silently=False,
                )
            ev.status = "delivered"
            ev.processed_at = timezone.now()
            ev.locked_at = None
            ev.attempts += 1
            ev.last_error = ""
            ev.save(update_fields=["status", "processed_at", "locked_at", "attempts", "last_error"])
            delivered += 1
        except Exception as exc:  # noqa: BLE001
            ev.attempts += 1
            ev.last_error = str(exc)[:300]
            if ev.attempts >= ev.max_attempts:
                ev.status = "dead_letter"
                dead += 1
            else:
                ev.status = "pending"
                backoff_seconds = min(3600, 30 * (2 ** ev.attempts))
                ev.next_retry_at = timezone.now() + timedelta(seconds=backoff_seconds)
                retried += 1
            ev.locked_at = None
            ev.save(update_fields=["status", "locked_at", "attempts", "last_error", "next_retry_at"])

    return {"delivered": delivered, "retried": retried, "dead_letter": dead}
