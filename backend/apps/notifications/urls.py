from django.urls import path

from apps.notifications import views

urlpatterns = [
    path("alerts/saved-searches/", views.SavedSearchAlertListCreateView.as_view(), name="saved-search-alerts"),
    path(
        "alerts/saved-searches/bulk-toggle/",
        views.SavedSearchAlertBulkToggleView.as_view(),
        name="saved-search-alerts-bulk-toggle",
    ),
    path(
        "alerts/saved-searches/<uuid:public_id>/",
        views.SavedSearchAlertDetailView.as_view(),
        name="saved-search-alert-detail",
    ),
    path("notifications/", views.NotificationListView.as_view(), name="notifications-list"),
    path("notifications/read-all/", views.NotificationMarkAllReadView.as_view(), name="notifications-read-all"),
    path(
        "notifications/<uuid:public_id>/read/",
        views.NotificationMarkReadView.as_view(),
        name="notification-mark-read",
    ),
]
