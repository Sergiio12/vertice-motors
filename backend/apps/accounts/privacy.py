"""Anonimización compartida de cuentas dadas de baja (usuario o administración)."""
from __future__ import annotations

from django.contrib.sessions.models import Session

from apps.accounts.models import MfaBackupCode, PasswordResetToken, User, UserSession
from apps.catalog.models import (
    Favorite,
    ListingAbuseReport,
    SellerContactRequest,
    ValuationReviewRequest,
    VehicleListing,
    ViewingAppointment,
)
from apps.notifications.models import InAppNotification, SavedSearchAlert


def anonymize_user_account(user: User) -> User:
    """Retira el negocio activo y elimina o anonimiza los datos personales relacionados."""
    anon_email = f"deleted-{user.public_id}@anon.verticemotors.invalid"

    VehicleListing.objects.filter(owner=user).exclude(status="sold").update(
        status="withdrawn", is_featured=False
    )
    SellerContactRequest.all_objects.filter(sender_user=user).update(
        sender_name="Cuenta eliminada",
        sender_email=anon_email,
        sender_phone="",
        message="[Mensaje eliminado por baja de cuenta]",
    )
    ViewingAppointment.objects.filter(requester_user=user).update(
        requester_name="Cuenta eliminada",
        requester_email=anon_email,
        requester_phone="",
        notes="",
        seller_response="[Cita cancelada por baja de cuenta]",
        status="cancelled",
    )
    ValuationReviewRequest.objects.filter(requester_user=user).update(
        requester_name="Cuenta eliminada",
        requester_email=anon_email,
        requester_phone="",
        notes="",
        status="archived",
    )
    ListingAbuseReport.objects.filter(reporter_user=user).update(
        details="[Datos eliminados por baja de cuenta]"
    )
    Favorite.objects.filter(user=user).delete()
    SavedSearchAlert.objects.filter(user=user).delete()
    InAppNotification.objects.filter(recipient=user).delete()
    MfaBackupCode.objects.filter(user=user).delete()
    PasswordResetToken.objects.filter(user=user).delete()
    django_session_keys = list(
        UserSession.objects.filter(user=user).values_list("django_session_key", flat=True)
    )
    UserSession.objects.filter(user=user).delete()
    if django_session_keys:
        Session.objects.filter(session_key__in=django_session_keys).delete()

    user.email = anon_email
    user.full_name = "Cuenta eliminada"
    user.phone = ""
    user.city = ""
    user.company_name = ""
    user.mfa_secret = ""
    user.mfa_enabled = False
    user.custom_permissions = []
    user.seller_type = "private"
    user.sanction_reason = ""
    user.sanctioned_at = None
    user.marketing_opt_in = False
    user.email_verified = False
    user.role_slug = "user"
    user.is_staff = False
    user.is_superuser = False
    user.account_status = "deleted"
    user.is_active = False
    user.set_unusable_password()
    user.save()
    return user
