from django.urls import path

from apps.cms import views

urlpatterns = [
    path("cms/faqs/", views.PublicFaqListView.as_view(), name="cms-faqs"),
    path("cms/pages/<slug:slug>/", views.PublicPageDetailView.as_view(), name="cms-page-detail"),
    path("admin/cms/pages/", views.AdminPublicPageListCreateView.as_view(), name="admin-cms-pages"),
    path("admin/cms/pages/<slug:slug>/", views.AdminPublicPageDetailView.as_view(), name="admin-cms-page-detail"),
    path("admin/cms/faqs/", views.AdminFaqListCreateView.as_view(), name="admin-cms-faqs"),
    path("admin/cms/faqs/<int:pk>/", views.AdminFaqDetailView.as_view(), name="admin-cms-faq-detail"),
]
