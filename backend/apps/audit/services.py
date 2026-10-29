"""Servicio centralizado de auditoría con saneado automático de secretos."""
from __future__ import annotations

import hashlib
from typing import Any

from django.conf import settings

from apps.audit.models import AuditLog

SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "secret",
    "token",
    "totp",
    "cookie",
    "authorization",
    "private_key",
    "api_key",
)


def sanitize_audit_payload(payload: Any) -> Any:
    if isinstance(payload, dict):
        cleaned: dict[str, Any] = {}
        for k, v in payload.items():
            key_lower = str(k).lower()
            if any(frag in key_lower for frag in SENSITIVE_KEY_FRAGMENTS):
                cleaned[str(k)] = "[REDACTED]"
            else:
                cleaned[str(k)] = sanitize_audit_payload(v)
        return cleaned
    if isinstance(payload, list):
        return [sanitize_audit_payload(item) for item in payload[:50]]
    if isinstance(payload, (str, int, float, bool)) or payload is None:
        return payload
    return str(payload)[:300]


def hash_request_ip(request: Any) -> str:
    if request is None:
        return ""
    meta = getattr(request, "META", {}) or {}
    raw_ip = meta.get("REMOTE_ADDR", "")
    if not raw_ip:
        return ""
    digest = hashlib.sha256(f"{settings.SECRET_KEY[:16]}:{raw_ip}".encode()).hexdigest()
    return digest[:24]


def record_audit_event(
    *,
    domain: str,
    action: str,
    summary: str,
    actor: Any = None,
    request: Any = None,
    target_type: str = "",
    target_id: str = "",
    outcome: str = "success",
    metadata: dict[str, Any] | None = None,
) -> AuditLog:
    resolved_actor = actor
    if resolved_actor is None and request is not None:
        req_user = getattr(request, "user", None)
        if req_user is not None and getattr(req_user, "is_authenticated", False):
            resolved_actor = req_user

    actor_identifier = "anónimo"
    actor_role = "anonymous"
    if resolved_actor is not None and getattr(resolved_actor, "is_authenticated", True):
        actor_identifier = getattr(resolved_actor, "email", str(resolved_actor.pk))
        actor_role = getattr(resolved_actor, "role_slug", "buyer")

    return AuditLog.objects.create(
        actor=resolved_actor if getattr(resolved_actor, "pk", None) else None,
        actor_identifier=actor_identifier[:180],
        actor_role=actor_role[:64],
        domain=domain[:64],
        action=action[:96],
        target_type=str(target_type)[:96],
        target_id=str(target_id)[:96],
        outcome=outcome,
        summary=summary[:400],
        metadata=sanitize_audit_payload(metadata or {}),
        ip_hash=hash_request_ip(request),
    )
