from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import make_permission_class
from apps.audit.models import AuditLog
from apps.audit.serializers import AuditLogSerializer
from apps.audit.services import verify_audit_chain_integrity


class AdminAuditLogListView(APIView):
    permission_classes = [make_permission_class("audit.view_logs")]

    def get(self, request):
        domain = str(request.query_params.get("domain", "")).strip()
        outcome = str(request.query_params.get("outcome", "")).strip()
        q = str(request.query_params.get("q", "")).strip()

        qs = AuditLog.objects.all()
        if domain:
            qs = qs.filter(domain=domain)
        if outcome:
            qs = qs.filter(outcome=outcome)
        if q:
            qs = qs.filter(summary__icontains=q)

        items = qs[:150]
        return Response({"results": AuditLogSerializer(items, many=True).data})


class AdminAuditChainVerifyView(APIView):
    """Endpoint interno de seguridad: vedado a la administración funcional ('admin')."""

    permission_classes = [make_permission_class("security.manage_critical")]

    def get(self, request):
        if getattr(request.user, "role_slug", "") != "superadmin":
            return Response(
                {
                    "error": {
                        "code": "technical_endpoint_restricted",
                        "message": "La verificación criptográfica interna no está accesible para administración funcional.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(verify_audit_chain_integrity())
