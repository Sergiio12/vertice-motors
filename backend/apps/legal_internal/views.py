"""Endpoints estrictamente restringidos para el aviso interno del desarrollador."""
from __future__ import annotations

from django.db import transaction
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import is_reauthenticated_recently, is_session_mfa_satisfied
from apps.audit.services import record_audit_event
from apps.legal_internal.models import DeveloperLiabilityNotice, DeveloperLiabilityNoticeVersion
from apps.legal_internal.serializers import (
    DeveloperLiabilityNoticeSerializer,
    DeveloperLiabilityNoticeUpdateSerializer,
)
from vertice_config.throttles import AdminActionThrottle


class AdminDeveloperLiabilityNoticeView(APIView):
    """
    Protección multicapa en servidor:
    1. Autenticación obligatoria.
    2. Permiso explícito `legal_internal.view_developer_liability_notice` (o `edit_...` para PUT).
    3. Sesión MFA administrativa verificada.
    4. Reautenticación reciente para modificaciones.
    5. Auditoría de accesos autorizados, intentos denegados y nuevas versiones.
    """

    permission_classes = [IsAuthenticated]
    throttle_classes = [AdminActionThrottle]

    def _authorize_view(self, request) -> Response | None:
        user = request.user
        if not user.has_platform_perm("legal_internal.view_developer_liability_notice"):
            record_audit_event(
                domain="legal_internal",
                action="internal_notice_access_denied",
                summary="Intento denegado de lectura del aviso interno por falta de permiso explícito.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "forbidden_internal_notice",
                        "message": "Acceso restringido exclusivamente a administradores expresamente autorizados.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if not is_session_mfa_satisfied(request):
            record_audit_event(
                domain="legal_internal",
                action="internal_notice_mfa_missing",
                summary="Lectura del aviso interno rechazada por sesión sin MFA verificado.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "mfa_required",
                        "message": "Se requiere sesión administrativa con MFA verificado.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return None

    def get(self, request):
        denial = self._authorize_view(request)
        if denial is not None:
            return denial

        notice = DeveloperLiabilityNotice.get_or_bootstrap()
        record_audit_event(
            domain="legal_internal",
            action="internal_notice_viewed",
            summary=f"Consulta autorizada del aviso interno (v{notice.current_version}).",
            actor=request.user,
            request=request,
            target_type="DeveloperLiabilityNotice",
            target_id=str(notice.current_version),
        )
        resp = Response(DeveloperLiabilityNoticeSerializer(notice, context={"request": request}).data)
        resp["Cache-Control"] = "no-store, private"
        resp["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        return resp

    def put(self, request):
        denial = self._authorize_view(request)
        if denial is not None:
            return denial

        user = request.user
        if not user.has_platform_perm("legal_internal.edit_developer_liability_notice"):
            record_audit_event(
                domain="legal_internal",
                action="internal_notice_edit_denied",
                summary="Intento denegado de modificar el aviso interno sin permiso de edición.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "forbidden_internal_notice_edit",
                        "message": "Solo cuentas expresamente autorizadas pueden actualizar el aviso interno.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if not is_reauthenticated_recently(request):
            record_audit_event(
                domain="legal_internal",
                action="internal_notice_reauth_denied",
                summary="Intento bloqueado de actualizar el aviso interno sin reautenticación reciente.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad (reautenticación) antes de publicar una nueva versión del aviso interno.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = DeveloperLiabilityNoticeUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        with transaction.atomic():
            notice = DeveloperLiabilityNotice.get_or_bootstrap()
            next_version = notice.current_version + 1
            notice.title = data["title"]
            notice.body = data["body"]
            if "legal_review_advisory" in data:
                notice.legal_review_advisory = data["legal_review_advisory"]
            notice.current_version = next_version
            notice.updated_by = user
            notice.save()

            DeveloperLiabilityNoticeVersion.objects.create(
                notice=notice,
                version_number=next_version,
                title=notice.title,
                body=notice.body,
                legal_review_advisory=notice.legal_review_advisory,
                change_reason=data["change_reason"],
                changed_by=user,
                changed_by_identifier=user.email,
            )

            record_audit_event(
                domain="legal_internal",
                action="internal_notice_updated",
                summary=f"Aviso interno actualizado a versión v{next_version}.",
                actor=user,
                request=request,
                target_type="DeveloperLiabilityNotice",
                target_id=str(next_version),
                metadata={"change_reason": data["change_reason"]},
            )

        resp = Response(DeveloperLiabilityNoticeSerializer(notice, context={"request": request}).data)
        resp["Cache-Control"] = "no-store, private"
        resp["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        return resp
