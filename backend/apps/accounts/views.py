"""Vistas de autenticación, segundo factor opcional, gestión de sesiones, recuperación y gobierno de roles."""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.contrib.sessions.models import Session
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.middleware.csrf import get_token
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import PasswordResetToken, RoleDefinition, User, UserSession
from apps.accounts.permissions import (
    is_reauthenticated_recently,
    is_session_mfa_satisfied,
    make_permission_class,
    reauth_remaining_seconds,
    reauth_valid_until_iso,
)
from apps.accounts.permissions_catalog import ALL_PERMISSIONS
from apps.accounts.serializers import (
    AdminUserUpdateSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    RoleDefinitionSerializer,
    UserProfileSerializer,
    UserSessionSerializer,
    actor_can_grant_permissions,
)
from apps.audit.services import hash_request_ip, record_audit_event, verify_audit_chain_integrity
from vertice_config.throttles import AdminActionThrottle, AuthSensitiveThrottle


def _complete_authenticated_session(request, user: User, *, mfa_verified: bool) -> UserSession:
    from apps.platform_config.services import get_published_section

    sec_cfg = get_published_section("security_critical")
    ttl_minutes = int(sec_cfg.get("session_timeout_minutes", 480))

    login(request, user)
    request.session.cycle_key()
    request.session["vm_mfa_verified"] = bool(mfa_verified)
    if not request.session.session_key:
        request.session.save()

    tracked = UserSession.create_for_request(
        user=user,
        django_session_key=request.session.session_key or "",
        user_agent=request.META.get("HTTP_USER_AGENT", ""),
        ip_hash=hash_request_ip(request),
        mfa_verified=mfa_verified,
        ttl_minutes=ttl_minutes,
    )
    request.session["vm_tracked_session_id"] = tracked.session_token
    request.session.set_expiry(ttl_minutes * 60)
    return tracked


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfTokenView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"csrfToken": get_token(request)})


class CurrentUserView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        if not request.user or not request.user.is_authenticated:
            return Response(
                {
                    "authenticated": False,
                    "csrfToken": get_token(request),
                }
            )
        return Response(
            {
                "authenticated": True,
                "mfaSatisfied": is_session_mfa_satisfied(request),
                "reauthenticatedRecently": is_reauthenticated_recently(request),
                "reauthRemainingSeconds": reauth_remaining_seconds(request),
                "reauthValidUntil": reauth_valid_until_iso(request),
                "csrfToken": get_token(request),
                "user": UserProfileSerializer(request.user).data,
            }
        )


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        from apps.platform_config.services import get_published_section

        modules_cfg = get_published_section("modules_features")
        if not modules_cfg.get("user_registration", True):
            return Response(
                {
                    "error": {
                        "code": "registration_disabled",
                        "message": "El registro público de nuevas cuentas está desactivado temporalmente.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        forms_cfg = get_published_section("forms_workflows")
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if forms_cfg.get("registration_require_phone", False) and not data.get("phone", "").strip():
            return Response(
                {
                    "error": {
                        "code": "phone_required",
                        "message": "El teléfono de contacto es obligatorio según la configuración vigente.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user = User.objects.create_user(
                email=data["email"],
                password=data["password"],
                full_name=data["full_name"],
                phone=data.get("phone", ""),
                city=data.get("city", ""),
                seller_type=data.get("seller_type", "private"),
                company_name=data.get("company_name", ""),
                marketing_opt_in=data.get("marketing_opt_in", False),
                role_slug="user",
            )
            _complete_authenticated_session(request, user, mfa_verified=False)
            record_audit_event(
                domain="auth",
                action="user_registered",
                summary=f"Registro completado para cuenta con rol '{user.role_slug}'.",
                actor=user,
                request=request,
                target_type="User",
                target_id=str(user.public_id),
            )

        return Response(
            {
                "authenticated": True,
                "user": UserProfileSerializer(user).data,
                "csrfToken": get_token(request),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        password = str(request.data.get("password", ""))

        if not email or not password:
            return Response(
                {"error": {"code": "invalid_credentials", "message": "Credenciales inválidas."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(request, username=email, password=password)
        if user is None:
            candidate = User.objects.filter(email=email).first()
            if candidate is None:
                # Iguala el coste de hash con el camino de un correo existente para no filtrar cuentas por tiempo.
                User().set_password(password)
            if (
                candidate is not None
                and candidate.check_password(password)
                and (not candidate.is_active or candidate.account_status != "active")
            ):
                record_audit_event(
                    domain="auth",
                    action="login_blocked_status",
                    summary="Intento de acceso a cuenta sancionada o inactiva.",
                    actor=candidate,
                    request=request,
                    outcome="denied",
                )
                reason_suffix = f" Motivo: {candidate.sanction_reason}" if candidate.sanction_reason else ""
                return Response(
                    {
                        "error": {
                            "code": "account_inactive",
                            "message": f"Esta cuenta se encuentra suspendida por administración.{reason_suffix}",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            record_audit_event(
                domain="auth",
                action="login_failed",
                summary="Intento de inicio de sesión fallido.",
                request=request,
                outcome="denied",
                metadata={"email_hint": email[:3] + "***"},
            )
            return Response(
                {"error": {"code": "invalid_credentials", "message": "Correo electrónico o contraseña incorrectos."}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not user.is_active or user.account_status != "active":
            record_audit_event(
                domain="auth",
                action="login_blocked_status",
                summary="Intento de acceso a cuenta inactiva o suspendida.",
                actor=user,
                request=request,
                outcome="denied",
            )
            reason_suffix = f" Motivo: {user.sanction_reason}" if user.sanction_reason else ""
            return Response(
                {
                    "error": {
                        "code": "account_inactive",
                        "message": f"Esta cuenta se encuentra suspendida por administración.{reason_suffix}",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        # Segundo factor: se exige si la cuenta lo tiene activo o si la política lo impone a administración
        if user.mfa_enabled or user.requires_admin_mfa():
            secret = user.ensure_mfa_secret()
            request.session["vm_pending_mfa_uid"] = str(user.public_id)
            request.session["vm_pending_mfa_ts"] = timezone.now().timestamp()

            payload: dict[str, object] = {
                "authenticated": False,
                "mfaRequired": True,
                "mfaSetupRequired": not user.mfa_enabled,
            }
            if not user.mfa_enabled:
                payload["provisioningUri"] = user.mfa_provisioning_uri()
                payload["manualEntryKey"] = secret
            return Response(payload, status=status.HTTP_200_OK)

        _complete_authenticated_session(request, user, mfa_verified=False)
        record_audit_event(
            domain="auth",
            action="login_success",
            summary="Inicio de sesión completado.",
            actor=user,
            request=request,
        )
        return Response(
            {
                "authenticated": True,
                "mfaRequired": False,
                "csrfToken": get_token(request),
                "user": UserProfileSerializer(user).data,
            }
        )


class MfaVerifyView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        pending_uid = request.session.get("vm_pending_mfa_uid")
        pending_ts = request.session.get("vm_pending_mfa_ts")
        code = str(request.data.get("code", "")).strip()
        backup_code = str(request.data.get("backup_code", "")).strip()

        if not pending_uid or not pending_ts:
            return Response(
                {"error": {"code": "mfa_session_missing", "message": "Inicie sesión nuevamente para verificar MFA."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if timezone.now().timestamp() - float(pending_ts) > 300:
            request.session.pop("vm_pending_mfa_uid", None)
            request.session.pop("vm_pending_mfa_ts", None)
            return Response(
                {"error": {"code": "mfa_expired", "message": "El desafío MFA ha expirado. Vuelva a iniciar sesión."}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        user = User.objects.filter(public_id=pending_uid, is_active=True, account_status="active").first()
        used_backup = False
        if user is not None and backup_code:
            verified = user.consume_mfa_backup_code(backup_code)
            used_backup = verified
        elif user is not None:
            verified = user.verify_totp(code)
        else:
            verified = False

        if not verified:
            record_audit_event(
                domain="auth",
                action="mfa_failed",
                summary="Código de verificación en dos pasos inválido.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {"error": {"code": "invalid_mfa_code", "message": "Código de verificación MFA inválido."}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not user.mfa_enabled:
            user.mfa_enabled = True
            user.save(update_fields=["mfa_enabled", "updated_at"])

        request.session.pop("vm_pending_mfa_uid", None)
        request.session.pop("vm_pending_mfa_ts", None)

        _complete_authenticated_session(request, user, mfa_verified=True)
        record_audit_event(
            domain="auth",
            action="mfa_backup_code_consumed" if used_backup else "mfa_verified",
            summary="Acceso MFA completado mediante código de respaldo de un solo uso."
            if used_backup
            else "Autenticación multifactor administrativa verificada.",
            actor=user,
            request=request,
        )
        return Response(
            {
                "authenticated": True,
                "mfaSatisfied": True,
                "usedBackupCode": used_backup,
                "csrfToken": get_token(request),
                "user": UserProfileSerializer(user).data,
            }
        )


class MfaSetupView(APIView):
    """Inicia la inscripción TOTP (Microsoft Authenticator y compatibles) sin activar el segundo factor."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente para configurar la verificación en dos pasos.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        user: User = request.user
        if user.mfa_enabled:
            return Response(
                {"error": {"code": "mfa_already_enabled", "message": "La verificación en dos pasos ya está activada."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        secret = user.ensure_mfa_secret()
        return Response(
            {
                "manualEntryKey": secret,
                "provisioningUri": user.mfa_provisioning_uri(),
                "issuer": "VERTICE Motors",
                "account": user.email,
            }
        )


class MfaEnableViewView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente para activar la verificación en dos pasos.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        user: User = request.user
        if user.mfa_enabled:
            return Response(
                {"error": {"code": "mfa_already_enabled", "message": "La verificación en dos pasos ya está activada."}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.mfa_secret:
            return Response(
                {
                    "error": {
                        "code": "mfa_setup_required",
                        "message": "Inicie primero la configuración de la aplicación autenticadora.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not user.verify_totp(str(request.data.get("code", ""))):
            record_audit_event(
                domain="security",
                action="mfa_enable_failed",
                summary="Código inválido al intentar activar la verificación en dos pasos.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {"error": {"code": "invalid_mfa_code", "message": "El código de 6 dígitos no es válido."}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        user.mfa_enabled = True
        user.save(update_fields=["mfa_enabled", "updated_at"])
        codes = user.regenerate_mfa_backup_codes(count=8)
        request.session["vm_mfa_verified"] = True
        tracked_token = request.session.get("vm_tracked_session_id")
        if tracked_token:
            UserSession.objects.filter(session_token=tracked_token, user=user, is_revoked=False).update(
                mfa_verified=True,
                last_seen_at=timezone.now(),
            )
        record_audit_event(
            domain="security",
            action="mfa_enabled",
            summary="Verificación en dos pasos TOTP activada por el titular de la cuenta.",
            actor=user,
            request=request,
        )
        return Response(
            {
                "enabled": True,
                "mfaSatisfied": True,
                "backup_codes": codes,
                "remaining_count": len(codes),
            }
        )


class MfaDisableView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente para desactivar la verificación en dos pasos.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        user: User = request.user
        if not user.mfa_enabled:
            return Response({"enabled": False, "mfaSatisfied": True})
        if user.requires_admin_mfa():
            return Response(
                {
                    "error": {
                        "code": "mfa_required_by_policy",
                        "message": "La política de seguridad exige mantener la verificación en dos pasos en cuentas administrativas.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        with transaction.atomic():
            user.mfa_enabled = False
            user.mfa_secret = ""
            user.save(update_fields=["mfa_enabled", "mfa_secret", "updated_at"])
            user.mfa_backup_codes.all().delete()
        request.session["vm_mfa_verified"] = False
        tracked_token = request.session.get("vm_tracked_session_id")
        if tracked_token:
            UserSession.objects.filter(session_token=tracked_token, user=user, is_revoked=False).update(
                mfa_verified=False,
                last_seen_at=timezone.now(),
            )
        record_audit_event(
            domain="security",
            action="mfa_disabled",
            summary="Verificación en dos pasos desactivada por el titular de la cuenta.",
            actor=user,
            request=request,
        )
        return Response({"enabled": False, "mfaSatisfied": True})


class MfaBackupCodesStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        remaining = request.user.mfa_backup_codes.filter(used_at__isnull=True).count()
        return Response({"remaining_count": remaining})


class MfaBackupCodesRegenerateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente para regenerar códigos MFA de respaldo.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        user: User = request.user
        if not user.mfa_enabled:
            return Response(
                {
                    "error": {
                        "code": "mfa_not_enabled",
                        "message": "Active la verificación en dos pasos antes de generar códigos de respaldo.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        codes = user.regenerate_mfa_backup_codes(count=8)
        record_audit_event(
            domain="security",
            action="mfa_backup_codes_regenerated",
            summary="Lote de 8 códigos MFA de respaldo de un solo uso regenerado (Argon2id).",
            actor=user,
            request=request,
        )
        return Response({"backup_codes": codes, "remaining_count": len(codes)})


class ReauthenticateView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        password = str(request.data.get("password", ""))
        mfa_code = str(request.data.get("code", "")).strip()
        user: User = request.user

        if not user.check_password(password):
            record_audit_event(
                domain="security",
                action="reauth_failed",
                summary="Reautenticación fallida por contraseña incorrecta.",
                actor=user,
                request=request,
                outcome="denied",
            )
            return Response(
                {"error": {"code": "invalid_password", "message": "Contraseña de confirmación incorrecta."}},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        used_backup_code = False
        if user.mfa_enabled:
            if not user.verify_totp(mfa_code):
                if user.consume_mfa_backup_code(mfa_code):
                    used_backup_code = True
                else:
                    record_audit_event(
                        domain="security",
                        action="reauth_mfa_failed",
                        summary="Reautenticación fallida por código MFA o de respaldo incorrecto.",
                        actor=user,
                        request=request,
                        outcome="denied",
                    )
                    return Response(
                        {
                            "error": {
                                "code": "invalid_mfa_code",
                                "message": "Debe introducir un código MFA o de respaldo válido para confirmar esta operación crítica.",
                            }
                        },
                        status=status.HTTP_401_UNAUTHORIZED,
                    )

        from apps.platform_config.services import get_published_section

        sec_cfg = get_published_section("security_critical")
        window_min = int(sec_cfg.get("reauth_window_minutes", 10))
        now = timezone.now()
        until = now + timedelta(minutes=max(2, min(15, window_min)))

        # OWASP ASVS V3.2: rotar clave de sesión al elevar/desbloquear privilegios administrativos
        request.session.cycle_key()
        request.session["vm_sudo_until_ts"] = until.timestamp()
        request.session["vm_mfa_verified"] = True
        if not request.session.session_key:
            request.session.save()

        tracked_token = request.session.get("vm_tracked_session_id")
        if tracked_token:
            UserSession.objects.filter(session_token=tracked_token, user=user, is_revoked=False).update(
                django_session_key=request.session.session_key or "",
                mfa_verified=bool(request.session.get("vm_mfa_verified", False)),
                last_seen_at=now,
            )

        record_audit_event(
            domain="security",
            action="reauth_verified_backup_code" if used_backup_code else "reauth_verified",
            summary=(
                "Ventana temporal de reautenticación administrativa abierta mediante código MFA de respaldo de un solo uso."
                if used_backup_code
                else "Ventana temporal de reautenticación administrativa abierta y sesión regenerada."
            ),
            actor=user,
            request=request,
        )
        return Response(
            {
                "reauthenticated": True,
                "usedBackupCode": used_backup_code,
                "mfaSatisfied": is_session_mfa_satisfied(request),
                "validUntil": until.isoformat(),
                "reauthRemainingSeconds": reauth_remaining_seconds(request),
                "csrfToken": get_token(request),
            }
        )


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        user = request.user
        tracked_token = request.session.get("vm_tracked_session_id")
        if tracked_token:
            UserSession.objects.filter(session_token=tracked_token, user=user).update(is_revoked=True)
        record_audit_event(
            domain="auth",
            action="logout",
            summary="Cierre de sesión realizado por el usuario.",
            actor=user,
            request=request,
        )
        logout(request)
        return Response({"authenticated": False})


class ProfileUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request):
        serializer = ProfileUpdateSerializer(instance=request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        record_audit_event(
            domain="accounts",
            action="profile_updated",
            summary="Datos de perfil actualizados por el titular.",
            actor=request.user,
            request=request,
            target_type="User",
            target_id=str(request.user.public_id),
        )
        return Response({"user": UserProfileSerializer(request.user).data})


class UserSessionListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = UserSession.objects.filter(user=request.user, is_revoked=False, expires_at__gt=timezone.now())
        return Response({"sessions": UserSessionSerializer(qs, many=True, context={"request": request}).data})


class UserSessionRevokeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, session_token: str):
        session_obj = get_object_or_404(UserSession, session_token=session_token, user=request.user)
        session_obj.is_revoked = True
        session_obj.save(update_fields=["is_revoked"])

        record_audit_event(
            domain="auth",
            action="session_revoked",
            summary="Sesión activa revocada por el titular.",
            actor=request.user,
            request=request,
            target_type="UserSession",
            target_id=session_token[:12],
        )

        if request.session.get("vm_tracked_session_id") == session_token:
            logout(request)
            return Response({"revoked": True, "loggedOutCurrent": True})
        if session_obj.django_session_key:
            Session.objects.filter(session_key=session_obj.django_session_key).delete()
        return Response({"revoked": True, "loggedOutCurrent": False})


class UserSessionRevokeOthersView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        current_token = request.session.get("vm_tracked_session_id", "")
        other_qs = UserSession.objects.filter(user=request.user, is_revoked=False).exclude(
            session_token=current_token
        )
        peer_keys = [k for k in other_qs.values_list("django_session_key", flat=True) if k]
        revoked_count = other_qs.update(is_revoked=True)
        if peer_keys:
            Session.objects.filter(session_key__in=peer_keys).delete()
        record_audit_event(
            domain="auth",
            action="other_sessions_revoked",
            summary=f"Revocadas {revoked_count} sesiones adicionales.",
            actor=request.user,
            request=request,
        )
        return Response({"revokedCount": revoked_count})


class PasswordChangeView(APIView):
    """Rotación autenticada de contraseña con renovación de sesión actual y revocación inmediata de otros puestos."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        user: User = request.user
        data = request.data if isinstance(request.data, dict) else {}
        current_password = str(data.get("current_password") or "")
        new_password = str(data.get("new_password") or "")

        if not current_password or not user.check_password(current_password):
            record_audit_event(
                domain="auth",
                action="password_change_denied",
                outcome="denied",
                summary="Intento fallido de cambio de contraseña por contraseña actual incorrecta.",
                actor=user,
                request=request,
            )
            return Response(
                {
                    "error": {
                        "code": "invalid_current_password",
                        "message": "La contraseña actual indicada no es correcta.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if len(new_password) < 10:
            return Response(
                {
                    "error": {
                        "code": "weak_password",
                        "message": "La nueva contraseña debe tener al menos 10 caracteres.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.check_password(new_password):
            return Response(
                {
                    "error": {
                        "code": "password_unchanged",
                        "message": "La nueva contraseña debe ser distinta de la contraseña actual.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {
                    "error": {
                        "code": "weak_password",
                        "message": " ".join(exc.messages) or "La nueva contraseña no supera los requisitos de seguridad.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        current_token = str(request.session.get("vm_tracked_session_id") or "")
        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password", "updated_at"])
            update_session_auth_hash(request, user)
            request.session.cycle_key()
            new_django_key = request.session.session_key or ""

            if current_token and new_django_key:
                UserSession.objects.filter(user=user, session_token=current_token).update(
                    django_session_key=new_django_key,
                    last_seen_at=timezone.now(),
                )

            other_qs = UserSession.objects.filter(user=user, is_revoked=False)
            if current_token:
                other_qs = other_qs.exclude(session_token=current_token)
            peer_django_keys = [
                k for k in other_qs.values_list("django_session_key", flat=True) if k and k != new_django_key
            ]
            revoked_count = other_qs.update(is_revoked=True)
            if peer_django_keys:
                Session.objects.filter(session_key__in=peer_django_keys).delete()

            record_audit_event(
                domain="auth",
                action="password_changed",
                outcome="success",
                summary=f"Contraseña actualizada por el titular ({revoked_count} sesiones adicionales revocadas).",
                actor=user,
                request=request,
                target_type="User",
                target_id=str(user.public_id),
            )

        return Response(
            {
                "updated": True,
                "revoked_other_sessions": revoked_count,
                "csrfToken": get_token(request),
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetRequestView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        user = User.objects.filter(email=email, is_active=True, account_status="active").first()
        if user is not None:
            PasswordResetToken.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
            raw_token = secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
            PasswordResetToken.objects.create(
                user=user,
                token_hash=token_hash,
                expires_at=timezone.now() + timedelta(minutes=30),
            )
            send_mail(
                subject="Recuperación de acceso — VÉRTICE Motors",
                message=(
                    "Has solicitado recuperar el acceso a tu cuenta.\n\n"
                    f"Código de recuperación: {raw_token}\n\n"
                    "Caduca en 30 minutos y solo puede usarse una vez. "
                    "Si no lo solicitaste, ignora este mensaje."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
            record_audit_event(
                domain="auth",
                action="password_reset_requested",
                summary="Solicitud de recuperación de contraseña generada y enviada.",
                actor=user,
                request=request,
            )
        # Respuesta idéntica para evitar enumeración de correos registrados
        return Response(
            {
                "message": "Si existe una cuenta activa asociada a ese correo, recibirá instrucciones de recuperación."
            }
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        raw_token = str(request.data.get("token", "")).strip()
        new_password = str(request.data.get("new_password", ""))
        if not raw_token or not new_password:
            return Response(
                {"error": {"code": "missing_fields", "message": "Token y nueva contraseña obligatorios."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        reset_obj = PasswordResetToken.objects.select_related("user").filter(
            token_hash=token_hash,
            used_at__isnull=True,
            expires_at__gt=timezone.now(),
        ).first()
        if reset_obj is None:
            return Response(
                {"error": {"code": "invalid_token", "message": "El enlace de recuperación no es válido o ha caducado."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        validate_password(new_password, user=reset_obj.user)
        with transaction.atomic():
            reset_obj.user.set_password(new_password)
            reset_obj.user.save(update_fields=["password", "updated_at"])
            reset_obj.used_at = timezone.now()
            reset_obj.save(update_fields=["used_at"])
            UserSession.objects.filter(user=reset_obj.user, is_revoked=False).update(is_revoked=True)
            record_audit_event(
                domain="auth",
                action="password_reset_completed",
                summary="Contraseña restablecida y sesiones previas revocadas.",
                actor=reset_obj.user,
                request=request,
            )
        return Response({"message": "Contraseña actualizada correctamente."})


class AccountDeleteView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def post(self, request):
        password = str(request.data.get("password", ""))
        user: User = request.user
        if not user.check_password(password):
            return Response(
                {"error": {"code": "invalid_password", "message": "Confirme su contraseña actual para eliminar la cuenta."}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if user.role_slug == "admin" and User.objects.filter(role_slug="admin", is_active=True).count() <= 1:
            return Response(
                {
                    "error": {
                        "code": "last_admin",
                        "message": "No puede eliminar la única cuenta de administración activa de la plataforma.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            from apps.accounts.privacy import anonymize_user_account

            anonymize_user_account(user)
            record_audit_event(
                domain="accounts",
                action="account_deleted",
                summary="Eliminación y anonimización de cuenta solicitada por su titular.",
                request=request,
                target_type="User",
                target_id=str(user.public_id),
            )
            logout(request)

        return Response({"deleted": True})


# --- Gobernanza administrativa de Usuarios y Roles ---


class AdminUserListView(APIView):
    permission_classes = [make_permission_class("users.view_directory")]

    def get(self, request):
        from django.db import connection
        from django.db.models import Count

        from apps.catalog.models import VehicleListing

        search = str(request.query_params.get("q", "")).strip()
        role_filter = str(request.query_params.get("role", "")).strip()
        base_qs = User.objects.exclude(account_status="deleted")
        now = timezone.now()

        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    (SELECT COUNT(*) FROM accounts_user WHERE account_status != %s),
                    (SELECT COUNT(*) FROM accounts_user WHERE account_status != %s AND role_slug = %s),
                    (SELECT COUNT(*) FROM accounts_user WHERE account_status != %s AND account_status = %s),
                    (SELECT COUNT(*) FROM accounts_user WHERE account_status != %s AND mfa_enabled = %s),
                    (SELECT COUNT(*) FROM accounts_usersession WHERE is_revoked = %s AND expires_at > %s)
                """,
                [
                    "deleted",
                    "deleted",
                    "admin",
                    "deleted",
                    "suspended",
                    "deleted",
                    True,
                    False,
                    now,
                ],
            )
            row = cursor.fetchone()

        total_accounts = int(row[0] or 0)
        admin_count = int(row[1] or 0)
        user_count = max(0, total_accounts - admin_count)
        suspended_count = int(row[2] or 0)
        mfa_enabled_count = int(row[3] or 0)
        total_active_sessions = int(row[4] or 0)
        mfa_adoption_pct = (
            int(round((mfa_enabled_count * 100) / total_accounts)) if total_accounts > 0 else 0
        )

        qs = base_qs.order_by("full_name", "id")
        if search:
            qs = qs.filter(models_q_user_search(search))
        if role_filter:
            qs = qs.filter(role_slug=role_filter)

        from django.core.paginator import Paginator

        paginator = Paginator(qs.defer("mfa_secret", "password"), 100)
        try:
            requested_page = int(request.query_params.get("page", "1"))
        except (TypeError, ValueError):
            requested_page = 1
        page = paginator.get_page(max(1, requested_page))
        users = list(page.object_list)
        user_ids = [u.id for u in users]

        sessions_by_user: dict[int, int] = {}
        published_by_owner: dict[int, int] = {}
        if user_ids:
            sessions_by_user = dict(
                UserSession.objects.filter(user_id__in=user_ids, is_revoked=False, expires_at__gt=now)
                .values_list("user_id")
                .annotate(cnt=Count("id"))
            )
            published_by_owner = dict(
                VehicleListing.objects.filter(owner_id__in=user_ids, status="published")
                .values_list("owner_id")
                .annotate(cnt=Count("id"))
            )

        serialized = UserProfileSerializer(users, many=True).data
        for raw_u, row_data in zip(users, serialized, strict=False):
            row_data["active_sessions_count"] = int(sessions_by_user.get(raw_u.id, 0))
            row_data["published_listings_count"] = int(published_by_owner.get(raw_u.id, 0))

        return Response(
            {
                "summary": {
                    "total_accounts": total_accounts,
                    "admin_count": admin_count,
                    "user_count": user_count,
                    "suspended_count": suspended_count,
                    "mfa_enabled_count": mfa_enabled_count,
                    "mfa_adoption_pct": mfa_adoption_pct,
                    "active_sessions_count": total_active_sessions,
                },
                "results": serialized,
                "page": page.number,
                "pages": paginator.num_pages,
                "page_size": paginator.per_page,
                "count": paginator.count,
                "next": page.has_next(),
                "previous": page.has_previous(),
                "availablePermissions": [
                    {"code": code, **meta} for code, meta in ALL_PERMISSIONS.items()
                ],
            }
        )


def models_q_user_search(term: str):
    from django.db.models import Q

    return Q(email__icontains=term) | Q(full_name__icontains=term) | Q(company_name__icontains=term)


class AdminUserDetailView(APIView):
    permission_classes = [make_permission_class("users.manage_accounts")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, public_id: str):
        actor: User = request.user
        target = get_object_or_404(User, public_id=public_id)

        if target.pk == actor.pk:
            return Response(
                {
                    "error": {
                        "code": "self_modification_blocked",
                        "message": "No puede modificar su propio rol o estado administrativo desde esta vista.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if actor.role_slug != "admin" and not actor.is_superuser:
            return Response(
                {
                    "error": {
                        "code": "hierarchy_violation",
                        "message": "Solo cuentas de administración tienen autorización para gestionar cuentas.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = AdminUserUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        changes = serializer.validated_data

        modifying_privileges = "role_slug" in changes or "custom_permissions" in changes
        if modifying_privileges:
            if not actor.has_platform_perm("users.manage_roles"):
                record_audit_event(
                    domain="security",
                    action="unauthorized_role_change_attempt",
                    summary="Intento bloqueado de modificar roles sin permiso 'users.manage_roles'.",
                    actor=actor,
                    request=request,
                    target_type="User",
                    target_id=str(target.public_id),
                    outcome="denied",
                )
                return Response(
                    {
                        "error": {
                            "code": "missing_role_permission",
                            "message": "La modificación de roles y permisos exige privilegios de gestión de roles.",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )
            if not is_reauthenticated_recently(request):
                record_audit_event(
                    domain="security",
                    action="privilege_change_reauth_denied",
                    summary="Intento bloqueado de modificar roles o privilegios sin reautenticación reciente.",
                    actor=actor,
                    request=request,
                    target_type="User",
                    target_id=str(target.public_id),
                    outcome="denied",
                )
                return Response(
                    {
                        "error": {
                            "code": "reauth_required",
                            "message": "Confirme su identidad (reautenticación) antes de modificar roles o privilegios.",
                        }
                    },
                    status=status.HTTP_403_FORBIDDEN,
                )

        prev_role_slug = target.role_slug
        prev_custom_perms = list(target.custom_permissions or [])

        with transaction.atomic():
            for profile_field in ("full_name", "phone", "city", "seller_type", "company_name"):
                if profile_field in changes:
                    setattr(target, profile_field, changes[profile_field])

            if "role_slug" in changes:
                new_role_slug = changes["role_slug"]
                role_obj = RoleDefinition.objects.filter(slug=new_role_slug).first()
                if role_obj is None:
                    return Response(
                        {"error": {"code": "unknown_role", "message": "El rol indicado no existe."}},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if (
                    target.role_slug == "admin"
                    and new_role_slug != "admin"
                    and User.objects.filter(role_slug="admin", is_active=True).count() <= 1
                ):
                    return Response(
                        {
                            "error": {
                                "code": "last_admin",
                                "message": "Debe mantenerse al menos una cuenta de administración activa.",
                            }
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                target.role_slug = new_role_slug
                target.is_staff = new_role_slug == "admin"

            if "custom_permissions" in changes:
                req_perms = set(changes["custom_permissions"])
                if not actor_can_grant_permissions(actor, req_perms):
                    return Response(
                        {
                            "error": {
                                "code": "permission_subset_violation",
                                "message": "No puede conceder permisos superiores a los que posee.",
                            }
                        },
                        status=status.HTTP_403_FORBIDDEN,
                    )
                target.custom_permissions = sorted(req_perms)

            if "sanction_reason" in changes:
                target.sanction_reason = str(changes["sanction_reason"] or "").strip()[:280]

            if "account_status" in changes:
                if target.role_slug == "admin":
                    if (
                        changes["account_status"] != "active"
                        and User.objects.filter(role_slug="admin", is_active=True).count() <= 1
                    ):
                        return Response(
                            {
                                "error": {
                                    "code": "last_admin",
                                    "message": "Debe mantenerse al menos una cuenta de administración activa.",
                                }
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )
                    if not is_reauthenticated_recently(request):
                        record_audit_event(
                            domain="security",
                            action="admin_status_change_reauth_denied",
                            summary="Intento bloqueado de cambiar el estado de otro administrador sin reautenticación reciente.",
                            actor=actor,
                            request=request,
                            target_type="User",
                            target_id=str(target.public_id),
                            outcome="denied",
                        )
                        return Response(
                            {
                                "error": {
                                    "code": "reauth_required",
                                    "message": "Confirme su identidad reciente antes de suspender o reactivar otra cuenta de administración.",
                                }
                            },
                            status=status.HTTP_403_FORBIDDEN,
                        )

                target.account_status = changes["account_status"]
                target.is_active = changes["account_status"] == "active"
                if not target.is_active:
                    target.sanctioned_at = timezone.now()
                    if not target.sanction_reason:
                        target.sanction_reason = "Cuenta suspendida por administración."
                    UserSession.objects.filter(user=target, is_revoked=False).update(is_revoked=True)
                    from apps.catalog.models import VehicleListing
                    from apps.catalog.views import invalidate_catalog_metadata_cache

                    quarantined = VehicleListing.objects.filter(
                        owner=target,
                        status__in=["published", "pending_moderation"],
                    ).update(status="paused")
                    if quarantined:
                        invalidate_catalog_metadata_cache()
                else:
                    target.sanctioned_at = None
                    if "sanction_reason" not in changes:
                        target.sanction_reason = ""

            target.save()
            privilege_changed = (
                prev_role_slug != target.role_slug
                or prev_custom_perms != list(target.custom_permissions or [])
            )
            revoked_sessions_count = 0
            if privilege_changed:
                from django.contrib.sessions.models import Session

                active_qs = UserSession.objects.filter(user=target, is_revoked=False)
                dj_keys = [k for k in active_qs.values_list("django_session_key", flat=True) if k]
                if dj_keys:
                    Session.objects.filter(session_key__in=dj_keys).delete()
                revoked_sessions_count = active_qs.update(is_revoked=True)

            record_audit_event(
                domain="accounts",
                action="admin_user_updated",
                summary=f"Cuenta '{target.email}' actualizada administrativamente.",
                actor=actor,
                request=request,
                target_type="User",
                target_id=str(target.public_id),
                metadata={
                    "changes": changes,
                    "revoked_sessions_on_privilege_change": revoked_sessions_count,
                },
            )

        serialized = UserProfileSerializer(target).data
        return Response({**serialized, "user": serialized})

    def delete(self, request, public_id: str):
        actor: User = request.user
        target = get_object_or_404(User, public_id=public_id)

        if target.pk == actor.pk:
            return Response(
                {
                    "error": {
                        "code": "self_deletion_blocked",
                        "message": "No puede eliminar su propia cuenta administrativa en uso.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de dar de baja una cuenta.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if target.role_slug == "admin" and User.objects.filter(role_slug="admin", is_active=True).count() <= 1:
            return Response(
                {
                    "error": {
                        "code": "last_admin",
                        "message": "No puede eliminar la única cuenta de administración activa.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_email = target.email
        target_pub_id = str(target.public_id)
        with transaction.atomic():
            from apps.accounts.privacy import anonymize_user_account
            from apps.catalog.views import invalidate_catalog_metadata_cache

            anonymize_user_account(target)
            invalidate_catalog_metadata_cache()
            record_audit_event(
                domain="accounts",
                action="admin_user_deleted",
                summary=f"Cuenta '{target_email}' anonimizada por administración.",
                actor=actor,
                request=request,
                target_type="User",
                target_id=target_pub_id,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminRoleListCreateView(APIView):
    throttle_classes = [AdminActionThrottle]

    def get_permissions(self):
        if self.request.method == "GET":
            return [make_permission_class("users.view_directory")()]
        return [make_permission_class("users.manage_roles")()]

    def get(self, request):
        roles = RoleDefinition.objects.filter(slug__in=["admin", "user"])
        return Response(
            {
                "roles": RoleDefinitionSerializer(roles, many=True).data,
                "permissionsCatalog": [
                    {"code": code, **meta} for code, meta in ALL_PERMISSIONS.items()
                ],
            }
        )

    def post(self, request):
        return Response(
            {
                "error": {
                    "code": "two_roles_enforced",
                    "message": "La aplicación mantiene exclusivamente dos roles: 'admin' (Administrador) y 'user' (Usuario).",
                }
            },
            status=status.HTTP_400_BAD_REQUEST,
        )


class AdminRoleDetailView(APIView):
    permission_classes = [make_permission_class("users.manage_roles")]
    throttle_classes = [AdminActionThrottle]

    def patch(self, request, slug: str):
        if not is_reauthenticated_recently(request):
            record_audit_event(
                domain="security",
                action="role_update_reauth_denied",
                summary="Intento bloqueado de actualizar definición de rol sin reautenticación reciente.",
                actor=request.user,
                request=request,
                target_type="RoleDefinition",
                target_id=slug,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de modificar permisos de rol.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )
        role = get_object_or_404(RoleDefinition, slug=slug)
        if role.slug in ("admin", "superadmin"):
            return Response(
                {
                    "error": {
                        "code": "immutable_admin_role",
                        "message": "El rol del sistema 'admin' posee acceso íntegro y no puede degradarse.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = RoleDefinitionSerializer(instance=role, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        if "permissions" in serializer.validated_data:
            if not actor_can_grant_permissions(request.user, set(serializer.validated_data["permissions"])):
                return Response(
                    {"error": {"code": "permission_subset_violation", "message": "Permisos fuera de alcance."}},
                    status=status.HTTP_403_FORBIDDEN,
                )
        role = serializer.save()
        record_audit_event(
            domain="accounts",
            action="role_updated",
            summary=f"Definición del rol '{role.slug}' actualizada.",
            actor=request.user,
            request=request,
            target_type="RoleDefinition",
            target_id=role.slug,
        )
        return Response({"role": RoleDefinitionSerializer(role).data})


class GdprDataPortabilityExportView(APIView):
    """Exportación estructurada de datos personales (Art. 15 y Art. 20 RGPD / LOPDGDD)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [AuthSensitiveThrottle]

    def get(self, request):
        if not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de exportar el archivo completo de portabilidad RGPD.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        from apps.catalog.models import Favorite, SellerContactRequest, VehicleListing, ViewingAppointment
        from apps.notifications.models import SavedSearchAlert

        user: User = request.user
        sessions_data = UserSessionSerializer(
            UserSession.objects.filter(user=user).order_by("-created_at")[:50],
            many=True,
            context={"request": request},
        ).data

        own_listings = [
            {
                "public_id": str(item.public_id),
                "slug": item.slug,
                "title": item.title,
                "status": item.status,
                "price_eur": item.price_eur,
                "province": item.province,
                "city": item.city,
                "created_at": item.created_at.isoformat(),
            }
            for item in VehicleListing.objects.filter(owner=user).order_by("-created_at")
        ]

        favorites = [
            {
                "listing_slug": fav.listing.slug,
                "listing_title": fav.listing.title,
                "saved_at": fav.created_at.isoformat(),
            }
            for fav in Favorite.objects.filter(user=user).select_related("listing").order_by("-created_at")
        ]

        sent_inquiries = [
            {
                "listing_slug": inq.listing.slug,
                "topic": inq.topic,
                "message": inq.message,
                "reply_message": inq.reply_message,
                "status": inq.status,
                "created_at": inq.created_at.isoformat(),
            }
            for inq in SellerContactRequest.all_objects.filter(sender_user=user).select_related("listing")
        ]

        appointments = [
            {
                "public_id": str(ap.public_id),
                "listing_slug": ap.listing.slug,
                "appointment_kind": ap.appointment_kind,
                "scheduled_for": ap.scheduled_for.isoformat(),
                "status": ap.status,
                "notes": ap.notes,
                "seller_response": ap.seller_response,
            }
            for ap in ViewingAppointment.objects.filter(requester_user=user).select_related("listing")
        ]

        alerts = [
            {
                "public_id": str(al.public_id),
                "name": al.name,
                "category_slug": al.category_slug,
                "brand_slug": al.brand_slug,
                "province": al.province,
                "max_price": al.max_price,
                "frequency": al.frequency,
                "created_at": al.created_at.isoformat(),
            }
            for al in SavedSearchAlert.objects.filter(user=user)
        ]

        record_audit_event(
            domain="privacy",
            action="gdpr_data_exported",
            summary="Exportación de portabilidad de datos personales (RGPD Art. 15/20) completada.",
            actor=user,
            request=request,
            target_type="User",
            target_id=str(user.public_id),
        )

        return Response(
            {
                "exportedAt": timezone.now().isoformat(),
                "regulation": "RGPD (UE) 2016/679 Art. 15 y Art. 20 / LOPDGDD",
                "profile": UserProfileSerializer(user).data,
                "sessions": sessions_data,
                "listings": own_listings,
                "favorites": favorites,
                "inquiries_sent": sent_inquiries,
                "appointments": appointments,
                "saved_search_alerts": alerts,
            }
        )


class AdminRevokeUserSessionsView(APIView):
    """Permite al administrador invalidar de inmediato todas las sesiones activas de una cuenta."""

    permission_classes = [make_permission_class("users.manage_accounts")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request, public_id: str):
        actor: User = request.user
        target = get_object_or_404(User, public_id=public_id)

        if target.pk == actor.pk:
            return Response(
                {
                    "error": {
                        "code": "self_revocation_blocked",
                        "message": "Utilice el apartado de sesiones propias para gestionar sus dispositivos activos.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target.role_slug == "admin" and not is_reauthenticated_recently(request):
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente para cerrar las sesiones de otro administrador.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        revoked_count = UserSession.objects.filter(user=target, is_revoked=False).update(is_revoked=True)
        record_audit_event(
            domain="security",
            action="admin_user_sessions_revoked",
            summary=f"Sesiones activas cerradas administrativamente para '{target.email}' ({revoked_count}).",
            actor=actor,
            request=request,
            target_type="User",
            target_id=str(target.public_id),
            metadata={"revoked_count": revoked_count},
        )
        return Response({"revoked": True, "revoked_count": revoked_count})


class AdminLockSessionView(APIView):
    """Bloqueo preventivo en 1 clic de la consola administrativa (revoca estado MFA y ventana reforzada)."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        user: User = request.user
        request.session["vm_mfa_verified"] = False
        request.session.pop("vm_sudo_until_ts", None)
        request.session.modified = True

        tracked_token = request.session.get("vm_tracked_session_id")
        if tracked_token:
            UserSession.objects.filter(session_token=tracked_token, user=user, is_revoked=False).update(
                mfa_verified=False,
                last_seen_at=timezone.now(),
            )

        record_audit_event(
            domain="security",
            action="admin_session_locked_manually",
            summary="Consola administrativa bloqueada preventivamente por el operador.",
            actor=user,
            request=request,
        )
        return Response({"locked": True, "mfaSatisfied": False})


class AdminSecurityPostureView(APIView):
    """Resumen ejecutivo y estrictamente funcional del estado de seguridad del panel (cero secretos expuestos)."""

    permission_classes = [make_permission_class("config.view_admin")]

    def get(self, request):
        from django.db import connection

        from apps.audit.models import AuditLog
        from apps.audit.serializers import DOMAIN_LABELS_ES
        from apps.audit.services import get_audit_chain_checkpoint
        from apps.platform_config.services import get_published_section

        user: User = request.user
        now = timezone.now()
        sec_cfg = get_published_section("security_critical")
        ops_cfg = get_published_section("operational")

        cp = get_audit_chain_checkpoint()
        cp_last_id = int(cp["last_id"]) if (cp and isinstance(cp.get("last_id"), int)) else 0

        with connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT
                    (SELECT COUNT(*) FROM accounts_usersession WHERE is_revoked = %s AND expires_at > %s),
                    (
                        SELECT COUNT(*)
                        FROM accounts_usersession s
                        INNER JOIN accounts_user u ON s.user_id = u.id
                        WHERE s.is_revoked = %s AND s.expires_at > %s AND u.role_slug = %s
                    ),
                    (SELECT COUNT(*) FROM accounts_mfabackupcode WHERE user_id = %s AND used_at IS NULL),
                    (SELECT COUNT(*) FROM accounts_user WHERE role_slug = %s AND is_active = %s AND mfa_enabled = %s),
                    (SELECT COUNT(*) FROM audit_auditlog),
                    (SELECT MAX(id) FROM audit_auditlog),
                    (SELECT entry_hash FROM audit_auditlog WHERE id = %s)
                """,
                [
                    False,
                    now,
                    False,
                    now,
                    "admin",
                    user.id,
                    "admin",
                    True,
                    False,
                    cp_last_id,
                ],
            )
            stats_row = cursor.fetchone()

        active_platform_sessions = int(stats_row[0] or 0)
        active_admin_sessions = int(stats_row[1] or 0)
        remaining_backup_codes = int(stats_row[2] or 0)
        admins_without_mfa = int(stats_row[3] or 0)
        preloaded_audit_stats = (
            int(stats_row[4] or 0),
            int(stats_row[5]) if stats_row[5] is not None else None,
            str(stats_row[6]) if stats_row[6] is not None else None,
        )

        current_token = str(request.session.get("vm_tracked_session_id", "")).strip()
        peer_list = list(
            UserSession.objects.select_related("user")
            .defer(
                "user__mfa_secret",
                "user__phone",
                "user__custom_permissions",
                "user__password",
                "user__sanction_reason",
            )
            .filter(user__role_slug="admin", is_revoked=False, expires_at__gt=now)
            .order_by("-last_seen_at")[:25]
        )
        if user.role_slug == "admin" and len(peer_list) < 25:
            own_list = [s for s in peer_list if s.user_id == user.id][:15]
        else:
            own_list = list(
                UserSession.objects.filter(user=user, is_revoked=False, expires_at__gt=now).order_by(
                    "-last_seen_at"
                )[:15]
            )
        own_sessions = UserSessionSerializer(own_list, many=True, context={"request": request}).data

        peer_admin_sessions = [
            {
                "session_token": sess.session_token,
                "operator_name": sess.user.full_name or sess.user.email,
                "operator_email": sess.user.email,
                "user_agent": sess.user_agent or "",
                "mfa_verified": bool(sess.mfa_verified),
                "last_seen_at": sess.last_seen_at.isoformat(),
                "expires_at": sess.expires_at.isoformat(),
                "is_current": bool(
                    (current_token and sess.session_token == current_token)
                    or (request.session.session_key and sess.django_session_key == request.session.session_key)
                ),
            }
            for sess in peer_list
        ]

        chain_check = verify_audit_chain_integrity(
            incremental=True,
            preloaded_stats=preloaded_audit_stats,
        )
        mfa_ok = is_session_mfa_satisfied(request)
        chain_ok = bool(chain_check.get("valid", False))
        security_score_pct = (
            (30 if mfa_ok else 0)
            + (25 if chain_ok else 0)
            + (20 if admins_without_mfa == 0 else 5)
            + (15 if remaining_backup_codes >= 3 else (8 if remaining_backup_codes >= 1 else 0))
            + 10  # Vinculación de dispositivo y caducidad activa
        )
        denied_qs = AuditLog.objects.defer("metadata").filter(outcome="denied").order_by("-created_at")[:12]
        recent_alerts = [
            {
                "id": item.id,
                "summary": item.summary,
                "domain_label": DOMAIN_LABELS_ES.get(item.domain, "Seguridad"),
                "actor_label": item.actor_identifier or "Visitante no autenticado",
                "created_at": item.created_at.isoformat(),
            }
            for item in denied_qs
        ]

        return Response(
            {
                "protectionSummary": {
                    "mfaSatisfied": mfa_ok,
                    "mfaEnabled": bool(user.mfa_enabled),
                    "reauthenticatedRecently": is_reauthenticated_recently(request),
                    "reauthRemainingSeconds": reauth_remaining_seconds(request),
                    "reauthWindowMinutes": int(sec_cfg.get("reauth_window_minutes", 10)),
                    "adminIdleTimeoutMinutes": int(sec_cfg.get("admin_idle_timeout_minutes", 30)),
                    "sessionTimeoutMinutes": int(sec_cfg.get("session_timeout_minutes", 480)),
                    "remainingBackupCodes": remaining_backup_codes,
                    "activeAdminSessions": active_admin_sessions,
                    "activePlatformSessions": active_platform_sessions,
                    "deviceBindingActive": True,
                    "adminsWithoutMfa": admins_without_mfa,
                    "readOnlyMarketplace": bool(ops_cfg.get("read_only_marketplace", False)),
                    "securityScorePct": security_score_pct,
                },
                "auditHealth": {
                    "valid": bool(chain_check.get("valid", False)),
                    "checkedCount": int(chain_check.get("checked_count", 0)),
                    "statusLabel": (
                        "Registro íntegro y verificado"
                        if chain_check.get("valid", False)
                        else "Incidencia detectada en el registro de actividad"
                    ),
                },
                "activeAdminSessions": own_sessions,
                "activePeerAdminSessions": peer_admin_sessions,
                "securityRecommendationsEs": (
                    [
                        *(
                            [
                                "Active la doble verificación obligatoria en todas las cuentas con perfil Administrador."
                            ]
                            if admins_without_mfa > 0
                            else []
                        ),
                        *(
                            [
                                f"Regenere códigos de respaldo MFA (quedan {remaining_backup_codes} disponibles)."
                            ]
                            if remaining_backup_codes < 3
                            else []
                        ),
                        *(
                            ["Revise de inmediato la integridad del registro de actividad administrativa."]
                            if not chain_ok
                            else []
                        ),
                        *(
                            [
                                f"Se han registrado {len(recent_alerts)} intentos denegados recientes; verifique su origen."
                            ]
                            if len(recent_alerts) > 0
                            else []
                        ),
                    ]
                    or ["Todos los controles preventivos recomendados se encuentran activos."]
                ),
                "recentAlerts": recent_alerts,
            }
        )


class AdminRevokePrivilegeSessionView(APIView):
    """
    Revoca de forma individual una sesión administrativa activa de otro puesto u operador,
    exigiendo confirmación reforzada reciente (step-up MFA) y dejando rastro en la cadena SHA-256.
    """

    permission_classes = [make_permission_class("security.manage_critical")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request, session_token: str):
        from django.contrib.sessions.models import Session

        if not is_reauthenticated_recently(request):
            record_audit_event(
                domain="security",
                action="admin_session_revoke_reauth_denied",
                summary="Intento bloqueado de revocar una sesión administrativa sin reautenticación reciente.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de desconectar un puesto administrativo.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        clean_token = str(session_token or "").strip()
        target = (
            UserSession.objects.select_related("user")
            .filter(session_token=clean_token, is_revoked=False)
            .first()
        )
        if not target:
            return Response(
                {
                    "error": {
                        "code": "session_not_found",
                        "message": "La sesión indicada ya no se encuentra activa.",
                    }
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        current_token = str(request.session.get("vm_tracked_session_id", "")).strip()
        is_current = bool(
            (current_token and target.session_token == current_token)
            or (request.session.session_key and target.django_session_key == request.session.session_key)
        )
        if is_current:
            return Response(
                {
                    "error": {
                        "code": "cannot_revoke_current_here",
                        "message": "Para cerrar su propio puesto actual utilice «Bloquear consola» o «Cerrar sesión».",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        target.is_revoked = True
        target.save(update_fields=["is_revoked"])
        if target.django_session_key:
            Session.objects.filter(session_key=target.django_session_key).delete()

        record_audit_event(
            domain="security",
            action="admin_session_revoked",
            summary=f"Sesión administrativa revocada individualmente para {target.user.email}.",
            actor=request.user,
            request=request,
            outcome="success",
            metadata={"revoked_operator_email": target.user.email},
        )
        return Response({"revoked": True})


class AdminEmergencyRevokeSessionsView(APIView):
    """
    Respuesta rápida ante incidentes: invalida de inmediato sesiones activas de la plataforma
    preservando únicamente la sesión actual verificada del operador que ejecuta el protocolo.
    """

    permission_classes = [make_permission_class("security.manage_critical")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            record_audit_event(
                domain="security",
                action="emergency_revoke_reauth_denied",
                summary="Intento bloqueado de ejecutar cierre global de sesiones sin reautenticación reciente.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de desconectar las sesiones activas de la plataforma.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        scope = str(request.data.get("scope", "everyone_except_current")).strip()
        if scope not in ("everyone_except_current", "other_admins", "all_users"):
            return Response(
                {
                    "error": {
                        "code": "invalid_scope",
                        "message": "Alcance inválido para el cierre de sesiones de emergencia.",
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        current_token = str(request.session.get("vm_tracked_session_id", "")).strip()
        qs = UserSession.objects.filter(is_revoked=False)
        if current_token:
            qs = qs.exclude(session_token=current_token)
        else:
            qs = qs.exclude(user=request.user)

        if scope == "other_admins":
            qs = qs.filter(user__role_slug="admin")
        elif scope == "all_users":
            qs = qs.exclude(user__role_slug="admin")

        revoked_count = qs.update(is_revoked=True)
        scope_labels = {
            "everyone_except_current": "todas las demás sesiones de la plataforma",
            "other_admins": "las demás sesiones administrativas",
            "all_users": "las sesiones de usuarios particulares",
        }
        record_audit_event(
            domain="security",
            action="emergency_sessions_revoked",
            summary=f"Protocolo de emergencia ejecutado: desconectadas {revoked_count} sesiones ({scope_labels[scope]}).",
            actor=request.user,
            request=request,
            metadata={"scope": scope, "revoked_count": revoked_count},
        )
        return Response({"revoked": True, "revokedCount": revoked_count, "scope": scope})


class AdminReadOnlyShieldToggleView(APIView):
    """
    Conmutador ejecutivo de respuesta rápida ante incidentes: activa o desactiva el modo solo lectura
    de la tienda exigiendo reautenticación reciente y trazabilidad inmutable.
    """

    permission_classes = [make_permission_class("config.edit_operational")]
    throttle_classes = [AdminActionThrottle]

    def post(self, request):
        if not is_reauthenticated_recently(request):
            record_audit_event(
                domain="security",
                action="read_only_shield_reauth_denied",
                summary="Intento bloqueado de conmutar el escudo de modo solo lectura sin reautenticación reciente.",
                actor=request.user,
                request=request,
                outcome="denied",
            )
            return Response(
                {
                    "error": {
                        "code": "reauth_required",
                        "message": "Confirme su identidad reciente antes de activar o desactivar el modo solo lectura.",
                    }
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        from apps.platform_config.services import toggle_emergency_read_only_shield

        enabled = bool(request.data.get("enabled", True))
        state = toggle_emergency_read_only_shield(actor=request.user, enabled=enabled)
        record_audit_event(
            domain="security",
            action="read_only_shield_toggled",
            summary=(
                "Escudo de modo solo lectura activado inmediatamente en toda la tienda."
                if enabled
                else "Escudo de modo solo lectura desactivado; operativa habitual restablecida."
            ),
            actor=request.user,
            request=request,
            target_type="PlatformConfigVersion",
            target_id=str(state.published_version),
            metadata={"read_only_marketplace": enabled, "published_version": state.published_version},
        )
        return Response(
            {
                "readOnlyMarketplace": enabled,
                "publishedVersion": state.published_version,
                "hasUnpublishedChanges": state.has_unpublished_changes,
            }
        )


