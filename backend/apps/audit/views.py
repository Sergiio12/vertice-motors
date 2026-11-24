from __future__ import annotations

import csv
import io

from django.http import HttpResponse
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import make_permission_class
from apps.audit.models import AuditLog
from apps.audit.serializers import AuditLogSerializer
from apps.audit.services import record_audit_event, verify_audit_chain_integrity
from vertice_config.throttles import AdminActionThrottle


def _escape_csv_formula_cell(value: object) -> str:
    text = str(value or "")
    stripped = text.lstrip(" ")
    if stripped.startswith(("=", "+", "-", "@", "\t", "\r")) or text.startswith(("\t", "\r")):
        return f"'{text}"
    return text


def _filtered_audit_queryset(request):
    domain = str(request.query_params.get("domain", "")).strip()
    outcome = str(request.query_params.get("outcome", "")).strip()
    q = str(request.query_params.get("q", "")).strip()

    qs = AuditLog.objects.defer("metadata")
    if domain:
        qs = qs.filter(domain=domain)
    if outcome:
        qs = qs.filter(outcome=outcome)
    if q:
        qs = qs.filter(summary__icontains=q)
    return qs, domain, outcome, q


class AdminAuditLogListView(APIView):
    permission_classes = [make_permission_class("audit.view_logs")]

    def get(self, request):
        qs, _, _, _ = _filtered_audit_queryset(request)
        items = qs[:150]
        return Response({"results": AuditLogSerializer(items, many=True).data})


class AdminAuditLogExportCsvView(APIView):
    """Exportación administrativa CSV auditada y protegida contra inyección de fórmulas (CWE-1236)."""

    permission_classes = [make_permission_class("audit.view_logs")]
    throttle_classes = [AdminActionThrottle]

    def get(self, request):
        qs, domain, outcome, q = _filtered_audit_queryset(request)
        serialized_rows = AuditLogSerializer(qs[:500], many=True).data

        record_audit_event(
            domain="audit",
            action="audit_logs_exported",
            summary=f"Exportación CSV de {len(serialized_rows)} registros de actividad administrativa.",
            actor=request.user,
            request=request,
            metadata={"domain": domain, "outcome": outcome, "q": q[:80], "rows": len(serialized_rows)},
        )

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "Fecha y hora",
                "Ámbito",
                "Operación",
                "Resultado",
                "Responsable",
                "Perfil",
                "Resumen funcional",
            ]
        )
        for row in serialized_rows:
            writer.writerow(
                [
                    _escape_csv_formula_cell(row.get("created_at", "")),
                    _escape_csv_formula_cell(row.get("domain_label", "")),
                    _escape_csv_formula_cell(row.get("action_label", "")),
                    _escape_csv_formula_cell(row.get("outcome_label", "")),
                    _escape_csv_formula_cell(row.get("actor_identifier", "")),
                    _escape_csv_formula_cell(row.get("actor_role_label", "")),
                    _escape_csv_formula_cell(row.get("summary", "")),
                ]
            )

        csv_text = buf.getvalue()
        filename = "auditoria_operativa_vertice_motors.csv"
        if str(request.query_params.get("enc_csv", "")).strip() == "1":
            resp = Response(
                {
                    "filename": filename,
                    "rows_count": len(serialized_rows),
                    "csv_content": csv_text,
                },
                status=status.HTTP_200_OK,
            )
            resp["Cache-Control"] = "no-store, private"
            resp["X-Robots-Tag"] = "noindex, nofollow, noarchive"
            return resp

        resp = HttpResponse(("\ufeff" + csv_text).encode("utf-8"), content_type="text/csv; charset=utf-8")
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        resp["Cache-Control"] = "no-store, private"
        resp["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        return resp


class AdminAuditChainVerifyView(APIView):
    """Endpoint administrativo de verificación criptográfica de la cadena de auditoría."""

    permission_classes = [make_permission_class("security.manage_critical")]

    def get(self, request):
        return Response(verify_audit_chain_integrity())
