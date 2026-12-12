"""Endpoints públicos y administrativos del sistema centralizado de configuración."""
from __future__ import annotations

import hashlib
import json

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import HttpResponseNotModified
from django.utils import timezone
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
from vertice_config.throttles import AdminActionThrottle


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
        wants_metadata = str(request.query_params.get("include_catalog_metadata", "")).lower() in ("1", "true")
        if wants_metadata:
            # Configuración + metadatos del catálogo en una sola respuesta: el arranque de la SPA
            # resuelve marca, navegación y filtros con 1 única petición.
            from apps.catalog.services import get_public_catalog_metadata

            enriched = dict(payload)
            enriched["catalog_metadata"] = get_public_catalog_metadata()
            payload = enriched
        if not use_draft:
            etag_source = {k: v for k, v in payload.items() if k != "catalog_metadata"}
            canonical = json.dumps(etag_source, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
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
    throttle_classes = [AdminActionThrottle]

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


def _user_can_edit_any_config_section(user) -> bool:
    return any(user.has_platform_perm(meta["permission"]) for meta in SECTION_METADATA.values())


class AdminConfigPublishView(APIView):
    permission_classes = [make_permission_class("config.view_admin")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        if not _user_can_edit_any_config_section(request.user):
            record_audit_event(
                domain="config",
                action="config_publish_denied",
                summary="Intento denegado de publicar configuración desde cuenta de solo lectura.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "missing_publish_permission",
                        "message": "Su cuenta tiene acceso de solo lectura y no puede publicar cambios globales.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        summary = str(request.data.get("change_summary", "")).strip() or "Publicación administrativa de configuración."
        state_before = get_or_bootstrap_state()
        pub_before = deep_merge_with_defaults(state_before.published_config)
        draft_now = deep_merge_with_defaults(state_before.draft_config)

        # Verificar permisos de todas las secciones con cambios pendientes
        for sec_key, meta in SECTION_METADATA.items():
            if pub_before.get(sec_key) != draft_now.get(sec_key):
                if not request.user.has_platform_perm(meta["permission"]):
                    record_audit_event(
                        domain="config",
                        action="config_publish_denied",
                        summary=f"Intento denegado de publicar sección '{sec_key}' fuera de alcance.",
                        actor=request.user,
                        request=request,
                        outcome="denied",
                    )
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
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        if not _user_can_edit_any_config_section(request.user):
            record_audit_event(
                domain="config",
                action="config_discard_denied",
                summary="Intento denegado de descartar borrador desde cuenta de solo lectura.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "discard_forbidden",
                        "message": "No dispone de permisos de edición para descartar borradores de configuración.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        state_before = get_or_bootstrap_state()
        pub_before = deep_merge_with_defaults(state_before.published_config)
        draft_now = deep_merge_with_defaults(state_before.draft_config)
        changed_sections = [
            (sec_key, meta)
            for sec_key, meta in SECTION_METADATA.items()
            if pub_before.get(sec_key) != draft_now.get(sec_key)
        ]

        for sec_key, meta in changed_sections:
            if not request.user.has_platform_perm(meta["permission"]):
                record_audit_event(
                    domain="config",
                    action="config_discard_denied",
                    summary=f"Intento denegado de descartar borrador con cambios en '{sec_key}'.",
                    actor=request.user,
                    request=request,
                    target_type="PlatformConfigSection",
                    target_id=sec_key,
                    outcome="denied",
                )
                return Response(
                    {
                        "error": {
                            "code": "discard_forbidden",
                            "message": f"El borrador contiene cambios en '{meta['title']}' fuera de sus permisos.",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            if meta["requires_reauth"] and not is_reauthenticated_recently(request):
                return Response(
                    {
                        "error": {
                            "code": "reauth_required",
                            "message": "Confirme su identidad reciente para descartar cambios de seguridad crítica.",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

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
    throttle_classes = [AdminActionThrottle]

    def post(self, request, version_number: int):
        if not _user_can_edit_any_config_section(request.user):
            record_audit_event(
                domain="config",
                action="config_rollback_denied",
                summary=f"Intento denegado de revertir configuración a v{version_number} desde cuenta de solo lectura.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "missing_publish_permission",
                        "message": "Su cuenta tiene acceso de solo lectura y no puede restaurar versiones previas.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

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
                    record_audit_event(
                        domain="config",
                        action="config_rollback_denied",
                        summary=f"Intento denegado de revertir versión v{version_number} con cambios en '{sec_key}'.",
                        actor=request.user,
                        request=request,
                        outcome="denied",
                    )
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
    """Información estrictamente funcional para la barra superior negra exclusiva del rol Administrador."""

    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        from django.core.cache import cache
        from django.db import connection

        from apps.accounts.models import User
        from apps.catalog.models import (
            ListingAbuseReport,
            SellerContactRequest,
            ValuationReviewRequest,
            VehicleListing,
            ViewingAppointment,
        )
        from apps.notifications.models import InAppNotification
        from apps.platform_config.models import PlatformConfigState
        from apps.platform_config.services import get_published_section

        cache_key = "vertice:admin_ribbon_global:v1"
        global_metrics = cache.get(cache_key)
        unread_notifications: int | None = None

        if global_metrics is None:
            ops_cfg = get_published_section("operational")
            qn = connection.ops.quote_name
            listing_tbl = qn(VehicleListing._meta.db_table)
            user_tbl = qn(User._meta.db_table)
            val_tbl = qn(ValuationReviewRequest._meta.db_table)
            rep_tbl = qn(ListingAbuseReport._meta.db_table)
            inq_tbl = qn(SellerContactRequest._meta.db_table)
            appt_tbl = qn(ViewingAppointment._meta.db_table)
            cfg_tbl = qn(PlatformConfigState._meta.db_table)
            notif_tbl = qn(InAppNotification._meta.db_table)

            with connection.cursor() as cur:
                cur.execute(
                    "SELECT "  # nosec B608 - solo se interpolan nombres de tabla citados por el ORM
                    f"(SELECT COUNT(*) FROM {listing_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {listing_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {listing_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {user_tbl} WHERE account_status = %s), "
                    f"(SELECT COUNT(*) FROM {user_tbl} WHERE account_status = %s), "
                    f"(SELECT COUNT(*) FROM {val_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {rep_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {inq_tbl} WHERE status = %s), "
                    f"(SELECT COUNT(*) FROM {appt_tbl} WHERE status = %s), "
                    f"(SELECT has_unpublished_changes FROM {cfg_tbl} WHERE singleton_key = %s LIMIT 1), "
                    f"(SELECT COUNT(*) FROM {notif_tbl} WHERE recipient_id = %s AND NOT is_read), "
                    f"(SELECT COUNT(*) FROM {inq_tbl} WHERE status IN (%s, %s))",
                    [
                        "published",
                        "draft",
                        "pending_moderation",
                        "active",
                        "suspended",
                        "pending",
                        "open",
                        "new",
                        "pending",
                        "primary",
                        int(request.user.id),
                        "new",
                        "read",
                    ],
                )
                row = cur.fetchone()

            read_only = bool(ops_cfg.get("read_only_marketplace", False))
            maintenance = bool(ops_cfg.get("maintenance_banner_active", False))
            if maintenance:
                platform_mode = "Mantenimiento activo"
            elif read_only:
                platform_mode = "Modo solo lectura"
            else:
                platform_mode = "Operativa"

            global_metrics = {
                "platform_mode": platform_mode,
                "read_only": read_only,
                "maintenance_active": maintenance,
                "published_listings": int(row[0] or 0),
                "draft_listings": int(row[1] or 0),
                "pending_requests": int(row[2] or 0),
                "active_users": int(row[3] or 0),
                "sanctioned_users": int(row[4] or 0),
                "pending_valuations": int(row[5] or 0),
                "open_reports": int(row[6] or 0),
                "unread_inquiries": int(row[7] or 0),
                "pending_inquiries": int(row[11] or 0),
                "pending_appointments": int(row[8] or 0),
                "has_unpublished_draft": bool(row[9]),
            }
            unread_notifications = int(row[10] or 0)
            cache.set(cache_key, global_metrics, timeout=60)

        if unread_notifications is None:
            unread_notifications = InAppNotification.objects.filter(
                recipient=request.user,
                is_read=False,
            ).count()

        return Response(
            {
                "functional": {
                    **global_metrics,
                    "unread_notifications": unread_notifications,
                    "unread_total": int(global_metrics["unread_inquiries"]) + unread_notifications,
                },
            }
        )


class AdminConfigSnapshotExportView(APIView):
    """
    Exportación auditada de copia de respaldo de los ajustes publicados en la tienda,
    acotada estrictamente a las áreas permitidas para el operador autenticado.
    """

    permission_classes = [make_permission_class("config.view_admin")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        user = request.user
        state = get_or_bootstrap_state()
        published = deep_merge_with_defaults(state.published_config)

        scoped_sections: dict[str, dict] = {}
        for sec_key, meta in sorted(SECTION_METADATA.items(), key=lambda x: x[1]["order"]):
            if user.has_platform_perm(meta["permission"]):
                scoped_sections[sec_key] = published.get(sec_key, {})

        record_audit_event(
            domain="config",
            action="config_snapshot_exported",
            summary=f"Respaldo de ajustes publicados exportado (v{state.published_version}).",
            actor=user,
            request=request,
            target_type="PlatformConfigVersion",
            target_id=str(state.published_version),
            metadata={"sections_count": len(scoped_sections)},
        )

        resp = Response(
            {
                "publishedVersion": state.published_version,
                "exportedAt": timezone.now().isoformat(),
                "sectionsCount": len(scoped_sections),
                "sections": scoped_sections,
            }
        )
        resp["Cache-Control"] = "no-store, private"
        return resp

