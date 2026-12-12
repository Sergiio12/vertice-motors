"""Modelos escalables de alertas de búsqueda guardadas, centro de notificaciones y Transactional Outbox."""
from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from vertice_config.crypto import EncryptedJSONField, EncryptedTextField


class SavedSearchAlert(models.Model):
    FREQUENCY_CHOICES = [
        ("instant", "Inmediata"),
        ("daily", "Resumen diario"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="saved_search_alerts",
    )
    name = models.CharField(max_length=120)
    category_slug = models.SlugField(max_length=48, blank=True, default="", db_index=True)
    brand_slug = models.SlugField(max_length=64, blank=True, default="", db_index=True)
    query_text = EncryptedTextField(blank=True, default="", crypto_context="saved_alert_query")
    fuel_type = models.CharField(max_length=32, blank=True, default="")
    transmission = models.CharField(max_length=32, blank=True, default="")
    province = models.CharField(max_length=64, blank=True, default="")

    min_price = models.PositiveIntegerField(null=True, blank=True)
    max_price = models.PositiveIntegerField(null=True, blank=True)
    min_year = models.PositiveSmallIntegerField(null=True, blank=True)
    max_mileage = models.PositiveIntegerField(null=True, blank=True)

    dynamic_filters = EncryptedJSONField(
        default=dict,
        blank=True,
        crypto_context="saved_alert_dynamic_filters",
    )
    frequency = models.CharField(max_length=16, choices=FREQUENCY_CHOICES, default="instant")
    is_active = models.BooleanField(default=True, db_index=True)

    matches_count = models.PositiveIntegerField(default=0)
    last_triggered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["is_active", "category_slug", "brand_slug"]),
            models.Index(fields=["user", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.user_id})"


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver([post_save, post_delete], sender=SavedSearchAlert)
def _invalidate_analytics_on_saved_alert(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete("vertice:admin_analytics_overview:v1")


class InAppNotification(models.Model):
    CATEGORY_CHOICES = [
        ("listing_approved", "Anuncio publicado"),
        ("listing_rejected", "Anuncio requiere cambios"),
        ("seller_inquiry", "Nueva consulta recibida"),
        ("inquiry_reply", "Respuesta del vendedor"),
        ("saved_search_match", "Nuevo vehículo coincidente"),
        ("price_drop", "Bajada de precio en favorito"),
        ("security_alert", "Aviso de seguridad"),
        ("system", "Aviso operativo"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    category = models.CharField(max_length=32, choices=CATEGORY_CHOICES, default="system", db_index=True)
    title = models.CharField(max_length=180)
    body = EncryptedTextField(crypto_context="notification_body")
    action_url = models.CharField(max_length=240, blank=True, default="")
    metadata = EncryptedJSONField(default=dict, blank=True, crypto_context="notification_metadata")

    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["recipient", "is_read", "-created_at"]),
        ]


class OutboxEvent(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pendiente"),
        ("processing", "En proceso"),
        ("delivered", "Entregado"),
        ("dead_letter", "Fallido definitivo"),
    ]

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    event_type = models.CharField(max_length=64, db_index=True)
    recipient = EncryptedTextField(crypto_context="outbox_recipient")
    payload = EncryptedJSONField(default=dict, crypto_context="outbox_payload")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True)
    locked_at = models.DateTimeField(null=True, blank=True, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    max_attempts = models.PositiveSmallIntegerField(default=5)
    next_retry_at = models.DateTimeField(default=timezone.now, db_index=True)
    last_error = EncryptedTextField(blank=True, default="", crypto_context="outbox_last_error")
    processed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["next_retry_at", "id"]
        indexes = [
            models.Index(fields=["status", "next_retry_at"]),
        ]
