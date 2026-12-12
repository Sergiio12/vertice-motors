"""Crea o actualiza una cuenta de administrador sin verificación en dos pasos (uso local/soporte)."""
from __future__ import annotations

import secrets

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User
from apps.audit.services import record_audit_event
from apps.platform_config.services import get_published_section, publish_current_draft, save_draft_section


class Command(BaseCommand):
    help = (
        "Crea o actualiza una cuenta de administrador sin 2FA. Por defecto desactiva la política "
        "global local require_admin_mfa para que el acceso no exija configurar TOTP."
    )

    def add_arguments(self, parser):
        parser.add_argument("--email", required=True, help="Correo de la cuenta administrativa.")
        parser.add_argument("--full-name", default="Administrador local sin 2FA", help="Nombre visible.")
        parser.add_argument(
            "--password",
            default="",
            help="Contraseña. Si se omite, se genera una contraseña aleatoria segura.",
        )
        parser.add_argument(
            "--disable-admin-mfa-policy",
            action="store_true",
            help="Publica security_critical.require_admin_mfa=false para permitir el acceso sin 2FA.",
        )
        parser.add_argument(
            "--allow-production",
            action="store_true",
            help="Permite crear la cuenta en producción. Requiere confirmación explícita.",
        )

    def handle(self, *args, **options):
        email = str(options["email"]).strip().lower()
        full_name = str(options["full_name"]).strip() or "Administrador local sin 2FA"
        raw_password = str(options.get("password") or "")
        disable_policy = bool(options.get("disable_admin_mfa_policy"))
        allow_production = bool(options.get("allow_production"))

        if settings.IS_PRODUCTION and not allow_production:
            raise CommandError(
                "Crear administradores sin 2FA está bloqueado en producción. "
                "Usa --allow-production solo si es una decisión consciente del operador."
            )

        if raw_password:
            try:
                validate_password(raw_password)
            except ValidationError as exc:
                raise CommandError("Contraseña no válida: " + " ".join(exc.messages)) from exc
            password = raw_password
        else:
            password = "Vt!" + secrets.token_urlsafe(18)

        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "full_name": full_name,
                "role_slug": "admin",
                "is_staff": True,
                "is_superuser": True,
                "mfa_enabled": False,
                "mfa_secret": "",
                "email_verified": True,
            },
        )
        if not created and (not user.is_active or user.account_status != "active"):
            raise CommandError(
                "La cuenta existe pero está suspendida o inactiva. Reactívala desde administración antes de usarla."
            )

        user.full_name = full_name
        user.role_slug = "admin"
        user.is_staff = True
        user.is_superuser = True
        user.mfa_enabled = False
        user.mfa_secret = ""
        user.email_verified = True
        user.set_password(password)
        user.save()
        user.mfa_backup_codes.all().delete()

        record_audit_event(
            domain="accounts",
            action="admin_created_cli_no_mfa",
            summary="Cuenta de administrador creada o actualizada sin verificación en dos pasos.",
            target_type="User",
            target_id=str(user.public_id),
            metadata={
                "created": created,
                "mfa_enabled": False,
                "source": "management_command",
                "production": bool(settings.IS_PRODUCTION),
            },
        )

        policy_require_mfa = bool(get_published_section("security_critical").get("require_admin_mfa", False))
        if disable_policy and policy_require_mfa:
            save_draft_section(
                actor=user,
                section_key="security_critical",
                updates={"require_admin_mfa": False},
            )
            state = publish_current_draft(
                actor=user,
                change_summary="Acceso de administrador sin verificación en dos pasos",
            )
            policy_require_mfa = False
            record_audit_event(
                domain="config",
                action="security_policy_published_cli",
                summary="Política local de MFA administrativo desactivada para una cuenta sin segundo factor.",
                actor=user,
                metadata={
                    "section": "security_critical",
                    "require_admin_mfa": False,
                    "published_version": state.published_version,
                    "source": "management_command",
                },
            )
        elif disable_policy:
            self.stdout.write("La política global ya estaba desactivada; no se publica una versión nueva.")

        self.stdout.write(self.style.SUCCESS("Cuenta de administrador sin 2FA creada o actualizada."))
        self.stdout.write(f"EMAIL={user.email}")
        self.stdout.write(f"PASSWORD={password}")
        self.stdout.write(f"ROLE={user.role_slug}")
        self.stdout.write(f"MFA_ENABLED={user.mfa_enabled}")
        self.stdout.write(f"POLICY_REQUIRE_ADMIN_MFA={policy_require_mfa}")

        if policy_require_mfa:
            self.stdout.write(
                self.style.WARNING(
                    "La política global sigue exigiendo MFA a administradores: el login pedirá configurar TOTP. "
                    "Usa --disable-admin-mfa-policy para desactivarla."
                )
            )
