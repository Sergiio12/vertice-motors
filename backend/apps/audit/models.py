"""Modelo de registro de auditoría inmutable con encadenamiento criptográfico SHA-256."""
from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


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
    actor_identifier = models.CharField(max_length=180, blank=True, default="anónimo")
    actor_role = models.CharField(max_length=64, blank=True, default="anonymous")
    domain = models.CharField(max_length=64, db_index=True)
    action = models.CharField(max_length=96, db_index=True)
    target_type = models.CharField(max_length=96, blank=True, default="")
    target_id = models.CharField(max_length=96, blank=True, default="")
    outcome = models.CharField(max_length=32, choices=OUTCOME_CHOICES, default="success", db_index=True)
    summary = models.CharField(max_length=400)
    metadata = models.JSONField(default=dict, blank=True)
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
