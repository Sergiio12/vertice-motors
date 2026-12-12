"""Limpieza periódica de datos operativos caducados."""
from __future__ import annotations

from datetime import timedelta

from django.utils import timezone


def prune_expired_records(*, now=None) -> dict[str, int]:
    """Borra solo datos caducados; el AuditLog se conserva por su cadena SHA-256 append-only."""
    from apps.accounts.models import PasswordResetToken, UserSession
    from apps.audit.models import IdempotencyRecord

    current = now or timezone.now()
    counts: dict[str, int] = {}

    counts["idempotency"] = int(
        IdempotencyRecord.objects.filter(created_at__lt=current - timedelta(hours=48)).delete()[0]
    )
    counts["password_reset_tokens"] = int(
        PasswordResetToken.objects.filter(
            expires_at__lt=current - timedelta(days=7)
        ).delete()[0]
    )
    counts["sessions"] = int(
        UserSession.objects.filter(expires_at__lt=current - timedelta(days=30)).delete()[0]
    )
    return counts
