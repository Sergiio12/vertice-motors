from django.urls import path

from apps.catalog import views

urlpatterns = [
    path("catalog/metadata/", views.CatalogMetadataView.as_view(), name="catalog-metadata"),
    path("catalog/listings/", views.PublicListingCollectionView.as_view(), name="catalog-listings"),
    path("catalog/listings/<slug:slug>/", views.PublicListingDetailView.as_view(), name="catalog-listing-detail"),
    path("catalog/listings/<slug:slug>/contact/", views.PublicContactSellerView.as_view(), name="catalog-listing-contact"),
    path("favorites/", views.FavoriteListToggleView.as_view(), name="favorites-list-toggle"),
    path("seller/listings/", views.SellerListingListCreateView.as_view(), name="seller-listings"),
    path("seller/listings/import-csv/", views.SellerListingCsvImportView.as_view(), name="seller-listings-import-csv"),
    path("seller/listings/export-csv/", views.SellerListingCsvExportView.as_view(), name="seller-listings-export-csv"),
    path("seller/listings/<uuid:public_id>/", views.SellerListingDetailView.as_view(), name="seller-listing-detail"),
    path("seller/listings/<uuid:public_id>/transition/", views.SellerListingTransitionView.as_view(), name="seller-listing-transition"),
    path("seller/listings/<uuid:public_id>/images/", views.SellerListingImageUploadView.as_view(), name="seller-listing-images"),
    path("seller/listings/<uuid:public_id>/images/<int:image_id>/", views.SellerListingImageDeleteView.as_view(), name="seller-listing-image-delete"),
    path("seller/inquiries/", views.SellerInquiryListView.as_view(), name="seller-inquiries"),
    path("seller/inquiries/<int:pk>/", views.SellerInquiryDetailView.as_view(), name="seller-inquiry-detail"),
    path("admin/moderation/listings/", views.AdminModerationQueueView.as_view(), name="admin-moderation-listings"),
    path("admin/moderation/listings/<uuid:public_id>/feature/", views.AdminToggleFeaturedListingView.as_view(), name="admin-listing-feature"),
    path("admin/catalog/categories/", views.AdminCategoryManageView.as_view(), name="admin-catalog-categories"),
    path("admin/catalog/brands/", views.AdminBrandManageView.as_view(), name="admin-catalog-brands"),
    path("admin/catalog/attributes/", views.AdminDynamicAttributeManageView.as_view(), name="admin-catalog-attributes"),
    path("admin/catalog/attributes/<int:pk>/", views.AdminDynamicAttributeDetailView.as_view(), name="admin-catalog-attribute-detail"),
    path("admin/analytics/overview/", views.AdminAnalyticsOverviewView.as_view(), name="admin-analytics-overview"),
]
