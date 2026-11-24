from django.urls import path

from apps.platform_config import views

urlpatterns = [
    path("config/public/", views.PublicPlatformConfigView.as_view(), name="config-public"),
    path("admin/config/", views.AdminConfigHubView.as_view(), name="admin-config-hub"),
    path(
        "admin/config/export-snapshot/",
        views.AdminConfigSnapshotExportView.as_view(),
        name="admin-config-export-snapshot",
    ),
    path("admin/config/diff/", views.AdminConfigDiffView.as_view(), name="admin-config-diff"),
    path("admin/config/publish/", views.AdminConfigPublishView.as_view(), name="admin-config-publish"),
    path("admin/config/discard/", views.AdminConfigDiscardDraftView.as_view(), name="admin-config-discard"),
    path("admin/config/rollback/<int:version_number>/", views.AdminConfigRollbackView.as_view(), name="admin-config-rollback"),
    path("admin/config/sections/<str:section_key>/", views.AdminConfigSectionDraftView.as_view(), name="admin-config-section"),
    path("admin/status-ribbon/", views.AdminStatusRibbonView.as_view(), name="admin-status-ribbon"),
]
