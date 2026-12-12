"""Servicio centralizado de auditoría con saneado automático de secretos y cadena SHA-256 anti-manipulación."""
from __future__ import annotations

import hashlib
import json
import time
from datetime import UTC
from typing import Any

from django.conf import settings
from django.db import OperationalError, connection, transaction
from django.utils import timezone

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
    "backup_code",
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


def compute_audit_entry_hash(
    *,
    prev_hash: str,
    created_at,
    actor_identifier: str,
    actor_role: str,
    domain: str,
    action: str,
    target_type: str,
    target_id: str,
    outcome: str,
    summary: str,
    metadata: dict[str, Any],
) -> str:
    ts_utc = created_at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    canonical_meta = json.dumps(metadata or {}, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    material = "|".join(
        [
            prev_hash or "GENESIS",
            ts_utc,
            actor_identifier,
            actor_role,
            domain,
            action,
            target_type,
            target_id,
            outcome,
            summary,
            canonical_meta,
        ]
    )
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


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
        actor_identifier = getattr(resolved_actor, "email", str(resolved_actor.pk))[:180]
        actor_role = getattr(resolved_actor, "role_slug", "user")[:64]

    cleaned_domain = domain[:64]
    cleaned_action = action[:96]
    cleaned_target_type = str(target_type)[:96]
    cleaned_target_id = str(target_id)[:96]
    cleaned_summary = summary[:400]
    cleaned_meta = sanitize_audit_payload(metadata or {})
    now = timezone.now()

    for attempt in range(4):
        try:
            with transaction.atomic():
                # El bloqueo de la última fila no protege una tabla vacía y puede producir dos raíces.
                # Un advisory lock por transacción serializa la cadena también en PostgreSQL.
                if connection.vendor == "postgresql":
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT pg_advisory_xact_lock(%s)", [20261209])
                last_hash = (
                    AuditLog.objects.select_for_update()
                    .order_by("-id")
                    .values_list("entry_hash", flat=True)
                    .first()
                )
                prev_hash = last_hash or "GENESIS"
                entry_hash = compute_audit_entry_hash(
                    prev_hash=prev_hash,
                    created_at=now,
                    actor_identifier=actor_identifier,
                    actor_role=actor_role,
                    domain=cleaned_domain,
                    action=cleaned_action,
                    target_type=cleaned_target_type,
                    target_id=cleaned_target_id,
                    outcome=outcome,
                    summary=cleaned_summary,
                    metadata=cleaned_meta,
                )
                return AuditLog.objects.create(
                    actor=resolved_actor if getattr(resolved_actor, "pk", None) else None,
                    actor_identifier=actor_identifier,
                    actor_role=actor_role,
                    domain=cleaned_domain,
                    action=cleaned_action,
                    target_type=cleaned_target_type,
                    target_id=cleaned_target_id,
                    outcome=outcome,
                    summary=cleaned_summary,
                    metadata=cleaned_meta,
                    ip_hash=hash_request_ip(request),
                    prev_hash=prev_hash,
                    entry_hash=entry_hash,
                    created_at=now,
                )
        except OperationalError:
            if attempt == 3:
                raise
            time.sleep(0.05 * (attempt + 1))
    raise RuntimeError("No se pudo registrar el evento de auditoría.")


AUDIT_CHAIN_CHECKPOINT_KEY = "vertice:audit_chain_checkpoint:v1"


def get_audit_chain_checkpoint() -> dict[str, Any] | None:
    from django.core.cache import cache

    cp = cache.get(AUDIT_CHAIN_CHECKPOINT_KEY)
    return cp if isinstance(cp, dict) else None


def verify_audit_chain_integrity(
    *,
    incremental: bool = False,
    preloaded_stats: tuple[int, int | None, str | None] | None = None,
) -> dict[str, Any]:
    """Verifica matemáticamente la cadena criptográfica SHA-256 de auditoría (completa o incremental O(Δ))."""
    from django.core.cache import cache
    from django.db import connection

    if incremental:
        cp = get_audit_chain_checkpoint()
        if cp is not None and isinstance(cp.get("last_id"), int) and isinstance(cp.get("checked_count"), int):
            cp_last_id: int = cp["last_id"]
            cp_checked: int = cp["checked_count"]
            cp_head: str = str(cp.get("head_hash") or "GENESIS")

            if preloaded_stats is not None:
                total_cnt, max_id, cp_db_hash = preloaded_stats
            else:
                with connection.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT
                            COUNT(id),
                            MAX(id),
                            (SELECT entry_hash FROM audit_auditlog WHERE id = %s)
                        FROM audit_auditlog
                        """,
                        [cp_last_id],
                    )
                    row = cursor.fetchone()
                total_cnt = int(row[0] or 0)
                max_id = int(row[1]) if row[1] is not None else None
                cp_db_hash = str(row[2]) if row[2] is not None else None

            if cp_last_id == 0 and cp_checked == 0 and total_cnt == 0:
                return {
                    "valid": True,
                    "checked_count": 0,
                    "broken_at_id": None,
                    "head_hash": "GENESIS",
                }

            if (
                cp_last_id > 0
                and cp_db_hash == cp_head
                and total_cnt >= cp_checked
                and (max_id or 0) >= cp_last_id
            ):
                if total_cnt == cp_checked and max_id == cp_last_id:
                    return {
                        "valid": True,
                        "checked_count": cp_checked,
                        "broken_at_id": None,
                        "head_hash": cp_head,
                    }

                delta_entries = list(AuditLog.objects.filter(id__gt=cp_last_id).order_by("id"))
                if len(delta_entries) == total_cnt - cp_checked:
                    expected_prev = cp_head
                    checked = cp_checked
                    head_hash = cp_head
                    last_seen_id = cp_last_id
                    for entry in delta_entries:
                        checked += 1
                        recomputed = compute_audit_entry_hash(
                            prev_hash=entry.prev_hash,
                            created_at=entry.created_at,
                            actor_identifier=entry.actor_identifier,
                            actor_role=entry.actor_role,
                            domain=entry.domain,
                            action=entry.action,
                            target_type=entry.target_type,
                            target_id=entry.target_id,
                            outcome=entry.outcome,
                            summary=entry.summary,
                            metadata=entry.metadata if isinstance(entry.metadata, dict) else {},
                        )
                        if entry.prev_hash != expected_prev or entry.entry_hash != recomputed:
                            cache.delete(AUDIT_CHAIN_CHECKPOINT_KEY)
                            return {
                                "valid": False,
                                "checked_count": checked,
                                "broken_at_id": entry.pk,
                                "head_hash": head_hash,
                            }
                        expected_prev = entry.entry_hash
                        head_hash = entry.entry_hash
                        last_seen_id = entry.pk

                    cache.set(
                        AUDIT_CHAIN_CHECKPOINT_KEY,
                        {"last_id": last_seen_id, "checked_count": checked, "head_hash": head_hash},
                        timeout=3600,
                    )
                    return {
                        "valid": True,
                        "checked_count": checked,
                        "broken_at_id": None,
                        "head_hash": head_hash,
                    }

    expected_prev = "GENESIS"
    checked = 0
    head_hash = "GENESIS"
    last_id = 0

    for entry in AuditLog.objects.order_by("id").iterator(chunk_size=500):
        checked += 1
        recomputed = compute_audit_entry_hash(
            prev_hash=entry.prev_hash,
            created_at=entry.created_at,
            actor_identifier=entry.actor_identifier,
            actor_role=entry.actor_role,
            domain=entry.domain,
            action=entry.action,
            target_type=entry.target_type,
            target_id=entry.target_id,
            outcome=entry.outcome,
            summary=entry.summary,
            metadata=entry.metadata if isinstance(entry.metadata, dict) else {},
        )
        if entry.prev_hash != expected_prev or entry.entry_hash != recomputed:
            cache.delete(AUDIT_CHAIN_CHECKPOINT_KEY)
            return {
                "valid": False,
                "checked_count": checked,
                "broken_at_id": entry.pk,
                "head_hash": head_hash,
            }
        expected_prev = entry.entry_hash
        head_hash = entry.entry_hash
        last_id = entry.pk

    cache.set(
        AUDIT_CHAIN_CHECKPOINT_KEY,
        {"last_id": last_id, "checked_count": checked, "head_hash": head_hash},
        timeout=3600,
    )
    return {
        "valid": True,
        "checked_count": checked,
        "broken_at_id": None,
        "head_hash": head_hash,
    }
