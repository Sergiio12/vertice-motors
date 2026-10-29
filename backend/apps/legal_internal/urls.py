from django.urls import path

from apps.legal_internal.views import AdminDeveloperLiabilityNoticeView

urlpatterns = [
    path(
        "admin/internal-legal-notice/",
        AdminDeveloperLiabilityNoticeView.as_view(),
        name="admin-internal-legal-notice",
    ),
]
