"""Endpoints públicos y administrativos del sistema centralizado de configuración."""
from __future__ import annotations

import hashlib
import json

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpResponseNotModified
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import (
    is_reauthenticated_recently,
    is_session_mfa_satisfied,
    make_permission_class,
)
from apps.audit.services import record_audit_event
from apps.platform_config.defaults import (
    SECTION_METADATA,
)
from apps.platform_config.services import (
    build_public_payload,
    compute_config_diff,
    deep_merge_with_defaults,
    discard_draft,
    get_or_bootstrap_state,
    publish_current_draft,
    resolve_config_target,
    rollback_published_version,
    save_draft_section,
)


class PublicPlatformConfigView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        want_preview = str(request.query_params.get("preview", "")).lower() in ("1", "true")
        use_draft = False
        if want_preview:
            user = getattr(request, "user", None)
            if (
                user
                and user.is_authenticated
                and user.has_platform_perm("config.view_admin")
                and is_session_mfa_satisfied(request)
            ):
                use_draft = True
            else:
                return Response(
                    {
                        "error": {
                            "code": "preview_unauthorized",
                            "message": "La previsualización de borradores requiere sesión administrativa autorizada.",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        payload = build_public_payload(use_draft=use_draft)
        if not use_draft:
            canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
            etag = f'"vm-cfg-{hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:24]}"'
            if request.META.get("HTTP_IF_NONE_MATCH") == etag:
                not_mod = HttpResponseNotModified()
                not_mod["ETag"] = etag
                return not_mod
            resp = Response(payload)
            resp["ETag"] = etag
            return resp

        return Response(payload)


class AdminConfigHubView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        user = request.user
        state = get_or_bootstrap_state()
        published = deep_merge_with_defaults(state.published_config)
        draft = deep_merge_with_defaults(state.draft_config)

        visible_sections = []
        filtered_published = {}
        filtered_draft = {}

        functional_order = 0
        for sec_key, meta in sorted(SECTION_METADATA.items(), key=lambda x: x[1]["order"]):
            req_perm = meta["permission"]
            if user.has_platform_perm(req_perm):
                functional_order += 1
                visible_sections.append(
                    {
                        "key": sec_key,
                        "order": functional_order,
                        "title": meta["title"],
                        "public": meta["public"],
                        "requiresReauth": meta["requires_reauth"],
                    }
                )
                filtered_published[sec_key] = published.get(sec_key, {})
                filtered_draft[sec_key] = draft.get(sec_key, {})

        versions = [
            {
                "versionNumber": v.version_number,
                "changeSummary": v.change_summary,
                "publishedBy": v.published_by_identifier,
                "createdAt": v.created_at.isoformat(),
            }
            for v in state.versions.all()[:25]
        ]

        return Response(
            {
                "publishedVersion": state.published_version,
                "hasUnpublishedChanges": state.has_unpublished_changes,
                "updatedAt": state.updated_at.isoformat(),
                "sectionsMeta": visible_sections,
                "published": filtered_published,
                "draft": filtered_draft,
                "versions": versions,
            }
        )


class AdminConfigSectionDraftView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def patch(self, request, section_key: str):
        meta = SECTION_METADATA.get(section_key)
        if meta is None:
            return Response(
                {"error": {"code": "unknown_section", "message": "Sección de configuración inexistente."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        user = request.user
        req_perm = meta["permission"]
        if not user.has_platform_perm(req_perm):
            record_audit_event(
                domain="config",
                action="config_section_denied",
                summary=f"Intento denegado de modificar la sección '{section_key}'.",
                actor=user,
                request=request,
                target_type="PlatformConfigSection",
                target_id=section_key,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "section_forbidden",
                        "message": f"Su rol no posee el permiso '{req_perm}' para modificar esta sección.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        updates = request.data.get("values") if isinstance(request.data, dict) and "values" in request.data else request.data
        if not isinstance(updates, dict):
            return Response(
                {"error": {"code": "invalid_payload", "message": "Formato de configuración inválido."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if meta["requires_reauth"] and not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Las opciones críticas de seguridad requieren reautenticación reciente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        try:
            state = save_draft_section(actor=user, section_key=section_key, updates=updates)
        except DjangoValidationError as exc:
            record_audit_event(
                domain="config",
                action="config_validation_rejected",
                summary=f"Configuración inválida rechazada en '{section_key}'.",
                actor=user,
                request=request,
                target_type="PlatformConfigSection",
                target_id=section_key,
                outcome="validation_failed",
            )
            raise exc

        record_audit_event(
            domain="config",
            action="config_draft_saved",
            summary=f"Borrador actualizado en sección '{meta['title']}'.",
            actor=user,
            request=request,
            target_type="PlatformConfigSection",
            target_id=section_key,
            metadata={"keys": list(updates.keys())},
        )
        return Response(
            {
                "saved": True,
                "hasUnpublishedChanges": state.has_unpublished_changes,
                "draftSection": deep_merge_with_defaults(state.draft_config).get(section_key, {}),
            }
        )


class AdminConfigPublishView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def post(self, request):
        summary = str(request.data.get("change_summary", "")).strip() or "Publicación administrativa de configuración."
        state_before = get_or_bootstrap_state()
        pub_before = deep_merge_with_defaults(state_before.published_config)
        draft_now = deep_merge_with_defaults(state_before.draft_config)

        # Verificar permisos de todas las secciones con cambios pendientes
        for sec_key, meta in SECTION_METADATA.items():
            if pub_before.get(sec_key) != draft_now.get(sec_key):
                if not request.user.has_platform_perm(meta["permission"]):
                    return Response(
                        {
                            "error": {
                                "code": "publish_permission_mismatch",
                                "message": f"El borrador incluye cambios en '{meta['title']}' que exceden sus permisos.",
                            }
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if meta["requires_reauth"] and not is_reauthenticated_recently(request):
                    return Response(
                        {
                            "error": {
                                "code": "reauth_required",
                                "message": "Confirme su identidad antes de publicar cambios de seguridad crítica.",
                            }
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )

        state = publish_current_draft(actor=request.user, change_summary=summary)
        record_audit_event(
            domain="config",
            action="config_published",
            summary=f"Configuración publicada (v{state.published_version}): {summary}",
            actor=request.user,
            request=request,
            target_type="PlatformConfigVersion",
            target_id=str(state.published_version),
        )
        return Response(
            {
                "published": True,
                "publishedVersion": state.published_version,
                "hasUnpublishedChanges": state.has_unpublished_changes,
            }
        )


class AdminConfigDiscardDraftView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def post(self, request):
        state = discard_draft(actor=request.user)
        record_audit_event(
            domain="config",
            action="config_draft_discarded",
            summary="Cambios en borrador descartados.",
            actor=request.user,
            request=request,
        )
        return Response({"discarded": True, "hasUnpublishedChanges": state.has_unpublished_changes})


class AdminConfigRollbackView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def post(self, request, version_number: int):
        state_now = get_or_bootstrap_state()
        target_ver = state_now.versions.filter(version_number=version_number).first()
        if target_ver is None:
            return Response(
                {"error": {"code": "version_not_found", "message": "La versión solicitada no existe."}},
                status=status.HTTP_404_NOT_FOUND,
            )

        current_pub = deep_merge_with_defaults(state_now.published_config)
        target_snap = deep_merge_with_defaults(target_ver.snapshot)
        for sec_key, meta in SECTION_METADATA.items():
            if current_pub.get(sec_key) != target_snap.get(sec_key):
                if not request.user.has_platform_perm(meta["permission"]):
                    return Response(
                        {
                            "error": {
                                "code": "rollback_forbidden",
                                "message": f"Revertir esta versión afectaría a '{meta['title']}', fuera de sus permisos.",
                            }
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )
                if meta["requires_reauth"] and not is_reauthenticated_recently(request):
                    return Response(
                        {
                            "error": {
                                "code": "reauth_required",
                                "message": "Se requiere reautenticación reciente para revertir opciones de seguridad crítica.",
                            }
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )

        state = rollback_published_version(actor=request.user, target_version_number=version_number)
        record_audit_event(
            domain="config",
            action="config_rolled_back",
            summary=f"Configuración revertida a snapshot v{version_number} (nueva versión v{state.published_version}).",
            actor=request.user,
            request=request,
            target_type="PlatformConfigVersion",
            target_id=str(state.published_version),
        )
        return Response(
            {
                "rolledBack": True,
                "publishedVersion": state.published_version,
            }
        )


class AdminConfigDiffView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        from_spec = str(request.query_params.get("from", "published")).strip()
        to_spec = str(request.query_params.get("to", "draft")).strip()
        state = get_or_bootstrap_state()

        try:
            source_a = resolve_config_target(state, from_spec)
            source_b = resolve_config_target(state, to_spec)
        except ValueError as exc:
            return Response(
                {"error": {"code": "invalid_diff_target", "message": str(exc)}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        allowed_sections = {
            sec_key
            for sec_key, meta in SECTION_METADATA.items()
            if request.user.has_platform_perm(meta["permission"])
        }
        raw_changes = compute_config_diff(source_a, source_b, allowed_sections=allowed_sections)
        changes = [
            {
                **ch,
                "section_title": SECTION_METADATA.get(ch.get("section", ""), {}).get("title", ch.get("section", "")),
            }
            for ch in raw_changes
        ]
        return Response(
            {
                "from": from_spec,
                "to": to_spec,
                "totalChanges": len(changes),
                "changes": changes,
            }
        )


class AdminStatusRibbonView(APIView):
    """Telemetría técnica y funcional exclusivamente informativa para la cinta superior de administración."""

    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        import platform
        import time

        import django
        import rest_framework
        from django.core.cache import cache
        from django.db import connection
        from django.db.models import Count

        from apps.accounts.models import User, UserSession
        from apps.audit.services import verify_audit_chain_integrity
        from apps.catalog.models import ListingAbuseReport, VehicleListing

        t0 = time.perf_counter()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
        db_latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        state = get_or_bootstrap_state()
        published_cfg = deep_merge_with_defaults(state.published_config)
        ops_cfg = published_cfg.get("operational", {})

        status_map = dict(
            VehicleListing.objects.values_list("status").annotate(total=Count("id"))
        )
        user_status_map = dict(
            User.objects.values_list("account_status").annotate(total=Count("id"))
        )
        active_sessions = UserSession.objects.filter(
            is_revoked=False,
            expires_at__gt=django.utils.timezone.now(),
        ).count()
        open_reports = ListingAbuseReport.objects.filter(status="open").count()

        # Cachear verificación pesada de cadena SHA-256 durante 30s para mantener respuesta instantánea (<5ms)
        audit_summary = cache.get("vertice:admin_ribbon_audit:v1")
        if not isinstance(audit_summary, dict):
            audit_summary = verify_audit_chain_integrity()
            cache.set("vertice:admin_ribbon_audit:v1", audit_summary, timeout=30)

        read_only = bool(ops_cfg.get("read_only_marketplace", False))
        maintenance = bool(ops_cfg.get("maintenance_banner_active", False))
        if maintenance:
            platform_mode = "Mantenimiento activo"
        elif read_only:
            platform_mode = "Modo solo lectura"
        else:
            platform_mode = "Operativa"

        db_vendor = connection.vendor.upper()
        return Response(
            {
                "technical": {
                    "django_version": django.get_version(),
                    "drf_version": getattr(rest_framework, "__version__", "3.x"),
                    "python_version": platform.python_version(),
                    "db_engine": db_vendor,
                    "db_latency_ms": db_latency_ms,
                    "cache_status": "Activa (RAM)",
                    "crypto_channel": "ECDH P-256 · AES-256-GCM",
                    "audit_chain_valid": bool(audit_summary.get("valid", True)),
                    "audit_events_count": int(audit_summary.get("checked_count", 0)),
                    "config_version": state.published_version,
                    "has_unpublished_draft": state.has_unpublished_changes,
                },
                "functional": {
                    "platform_mode": platform_mode,
                    "read_only": read_only,
                    "maintenance_active": maintenance,
                    "published_listings": int(status_map.get("published", 0)),
                    "draft_listings": int(status_map.get("draft", 0)),
                    "pending_requests": int(status_map.get("pending_moderation", 0)),
                    "active_users": int(user_status_map.get("active", 0)),
                    "sanctioned_users": int(user_status_map.get("suspended", 0)),
                    "active_sessions": active_sessions,
                    "open_reports": open_reports,
                },
            }
        )
