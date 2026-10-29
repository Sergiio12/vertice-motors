"""Motor de idempotencia transaccional HTTP mediante cabecera X-Idempotency-Key."""
from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from apps.audit.models import IdempotencyRecord


def _compute_payload_hash(data: object) -> str:
    canonical = json.dumps(data, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _resolve_actor_scope(request) -> str:
    user = getattr(request, "user", None)
    if user is not None and user.is_authenticated:
        return f"user:{user.public_id}"
    session_key = getattr(getattr(request, "session", None), "session_key", None) or ""
    remote_addr = request.META.get("REMOTE_ADDR", "anon")
    raw = f"{session_key}:{remote_addr}"
    return f"anon:{hashlib.sha256(raw.encode('utf-8')).hexdigest()[:24]}"


def execute_with_idempotency(
    request,
    endpoint_scope: str,
    action_fn: Callable[[], Response],
    *,
    ttl_hours: int = 24,
) -> Response:
    raw_key = str(request.headers.get("X-Idempotency-Key", "")).strip()
    if not raw_key:
        return action_fn()

    if len(raw_key) > 128:
        return Response(
            {
                "error": {
                    "code": "invalid_idempotency_key",
                    "message": "La cabecera X-Idempotency-Key no puede superar 128 caracteres.",
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    actor_scope = _resolve_actor_scope(request)
    payload_hash = _compute_payload_hash(request.data)
    cutoff = timezone.now() - timedelta(hours=ttl_hours)

    existing = IdempotencyRecord.objects.filter(
        actor_scope=actor_scope,
        endpoint_scope=endpoint_scope,
        idempotency_key=raw_key,
        created_at__gte=cutoff,
    ).first()

    if existing is not None:
        if existing.payload_hash != payload_hash:
            return Response(
                {
                    "error": {
                        "code": "idempotency_payload_mismatch",
                        "message": "La clave X-Idempotency-Key ya fue empleada con una carga útil diferente.",
                    }
                },
                status=status.HTTP_409_CONFLICT,
            )
        replayed = Response(existing.response_body, status=existing.status_code)
        replayed["X-Idempotency-Replayed"] = "true"
        return replayed

    response = action_fn()
    if 200 <= response.status_code < 300 and isinstance(response.data, dict):
        with transaction.atomic():
            IdempotencyRecord.objects.update_or_create(
                actor_scope=actor_scope,
                endpoint_scope=endpoint_scope,
                idempotency_key=raw_key,
                defaults={
                    "payload_hash": payload_hash,
                    "status_code": response.status_code,
                    "response_body": response.data,
                    "created_at": timezone.now(),
                },
            )
        response["X-Idempotency-Replayed"] = "false"
    return response
