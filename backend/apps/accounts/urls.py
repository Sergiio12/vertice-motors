from django.urls import path

from apps.accounts import views

urlpatterns = [
    path("auth/csrf/", views.CsrfTokenView.as_view(), name="auth-csrf"),
    path("auth/me/", views.CurrentUserView.as_view(), name="auth-me"),
    path("auth/register/", views.RegisterView.as_view(), name="auth-register"),
    path("auth/login/", views.LoginView.as_view(), name="auth-login"),
    path("auth/mfa/verify/", views.MfaVerifyView.as_view(), name="auth-mfa-verify"),
    path("auth/mfa/setup/", views.MfaSetupView.as_view(), name="auth-mfa-setup"),
    path("auth/mfa/enable/", views.MfaEnableViewView.as_view(), name="auth-mfa-enable"),
    path("auth/mfa/disable/", views.MfaDisableView.as_view(), name="auth-mfa-disable"),
    path("auth/mfa/backup-codes/", views.MfaBackupCodesStatusView.as_view(), name="auth-mfa-backup-status"),
    path(
        "auth/mfa/backup-codes/regenerate/",
        views.MfaBackupCodesRegenerateView.as_view(),
        name="auth-mfa-backup-regenerate",
    ),
    path("auth/reauthenticate/", views.ReauthenticateView.as_view(), name="auth-reauthenticate"),
    path("auth/logout/", views.LogoutView.as_view(), name="auth-logout"),
    path("auth/profile/", views.ProfileUpdateView.as_view(), name="auth-profile"),
    path("auth/sessions/", views.UserSessionListView.as_view(), name="auth-sessions"),
    path("auth/sessions/revoke-others/", views.UserSessionRevokeOthersView.as_view(), name="auth-sessions-revoke-others"),
    path("auth/sessions/<str:session_token>/revoke/", views.UserSessionRevokeView.as_view(), name="auth-session-revoke"),
    path("auth/password/change/", views.PasswordChangeView.as_view(), name="auth-pw-change"),
    path("auth/password-reset/request/", views.PasswordResetRequestView.as_view(), name="auth-pw-reset-request"),
    path("auth/password-reset/confirm/", views.PasswordResetConfirmView.as_view(), name="auth-pw-reset-confirm"),
    path("auth/account/delete/", views.AccountDeleteView.as_view(), name="auth-account-delete"),
    path("auth/gdpr/export/", views.GdprDataPortabilityExportView.as_view(), name="auth-gdpr-export"),
    path("admin/users/", views.AdminUserListView.as_view(), name="admin-users"),
    path("admin/users/<uuid:public_id>/", views.AdminUserDetailView.as_view(), name="admin-user-detail"),
    path(
        "admin/users/<uuid:public_id>/revoke-sessions/",
        views.AdminRevokeUserSessionsView.as_view(),
        name="admin-user-revoke-sessions",
    ),
    path("admin/roles/", views.AdminRoleListCreateView.as_view(), name="admin-roles"),
    path("admin/roles/<slug:slug>/", views.AdminRoleDetailView.as_view(), name="admin-role-detail"),
    path("admin/security/lock-session/", views.AdminLockSessionView.as_view(), name="admin-security-lock-session"),
    path("admin/security/posture/", views.AdminSecurityPostureView.as_view(), name="admin-security-posture"),
    path(
        "admin/security/sessions/<str:session_token>/revoke/",
        views.AdminRevokePrivilegeSessionView.as_view(),
        name="admin-security-revoke-privilege-session",
    ),
    path(
        "admin/security/emergency-revoke-sessions/",
        views.AdminEmergencyRevokeSessionsView.as_view(),
        name="admin-security-emergency-revoke-sessions",
    ),
    path(
        "admin/security/read-only-shield/",
        views.AdminReadOnlyShieldToggleView.as_view(),
        name="admin-security-read-only-shield",
    ),
]
