"""Modelo de registro de auditoría inmutable con encadenamiento criptográfico SHA-256."""
from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone

from vertice_config.crypto import EncryptedJSONField, EncryptedTextField


class AuditLog(models.Model):
    OUTCOME_CHOICES = [
        ("success", "Éxito"),
        ("denied", "Denegado"),
        ("validation_failed", "Validación rechazada"),
    ]

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="audit_events",
    )
    actor_identifier = EncryptedTextField(blank=True, default="anónimo", crypto_context="audit_actor_identifier")
    actor_role = models.CharField(max_length=64, blank=True, default="anonymous")
    domain = models.CharField(max_length=64, db_index=True)
    action = models.CharField(max_length=96, db_index=True)
    target_type = models.CharField(max_length=96, blank=True, default="")
    target_id = models.CharField(max_length=96, blank=True, default="")
    outcome = models.CharField(max_length=32, choices=OUTCOME_CHOICES, default="success", db_index=True)
    summary = models.CharField(max_length=400)
    metadata = EncryptedJSONField(default=dict, blank=True, crypto_context="audit_metadata")
    ip_hash = models.CharField(max_length=64, blank=True, default="")

    prev_hash = models.CharField(max_length=64, blank=True, default="GENESIS")
    entry_hash = models.CharField(max_length=64, blank=True, default="", db_index=True)

    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["domain", "-created_at"]),
            models.Index(fields=["outcome", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"[{self.created_at:%Y-%m-%d %H:%M}] {self.domain}.{self.action} ({self.outcome})"


class IdempotencyRecord(models.Model):
    """Registro atómico de idempotencia HTTP para evitar ejecuciones duplicadas en reintentos."""

    actor_scope = models.CharField(max_length=128, db_index=True)
    endpoint_scope = models.CharField(max_length=160)
    idempotency_key = models.CharField(max_length=128)
    payload_hash = models.CharField(max_length=64)
    status_code = models.PositiveSmallIntegerField()
    response_body = EncryptedJSONField(default=dict, crypto_context="idempotency_response")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        unique_together = [("actor_scope", "endpoint_scope", "idempotency_key")]
        indexes = [
            models.Index(fields=["created_at"]),
        ]


from django.db.models.signals import post_delete, post_save  # noqa: E402
from django.dispatch import receiver  # noqa: E402


@receiver([post_save, post_delete], sender=AuditLog)
def _invalidate_analytics_on_audit_log(**_kwargs) -> None:
    from django.core.cache import cache

    cache.delete("vertice:admin_analytics_overview:v1")

