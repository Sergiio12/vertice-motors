from django.urls import path

from apps.audit.views import (
    AdminAuditChainVerifyView,
    AdminAuditLogExportCsvView,
    AdminAuditLogListView,
)

urlpatterns = [
    path("admin/audit-logs/", AdminAuditLogListView.as_view(), name="admin-audit-logs"),
    path("admin/audit-logs/export-csv/", AdminAuditLogExportCsvView.as_view(), name="admin-audit-logs-export-csv"),
    path("admin/audit-logs/verify-integrity/", AdminAuditChainVerifyView.as_view(), name="admin-audit-verify"),
]
