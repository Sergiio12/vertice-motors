"""Genera un código TOTP de una cuenta o de un secreto para soporte interno controlado."""
from __future__ import annotations

import re
import time

import pyotp
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from apps.accounts.models import User
from apps.audit.services import record_audit_event


class Command(BaseCommand):
    help = (
        "Genera el código TOTP actual de una cuenta (--email) o de un secreto Base32 (--secret). "
        "Herramienta de soporte: permite saltarse el segundo factor, por lo que exige confirmación "
        "y queda auditada."
    )

    def add_arguments(self, parser):
        parser.add_argument("--email", help="Correo de la cuenta cuyo código TOTP se quiere generar.")
        parser.add_argument("--secret", help="Secreto TOTP Base32 (para pruebas o soporte con el secreto ya conocido).")
        parser.add_argument(
            "--confirm",
            action="store_true",
            help="Confirma que se va a generar un código de acceso para una cuenta real.",
        )
        parser.add_argument(
            "--allow-production",
            action="store_true",
            help="Permite generar el código de una cuenta en producción. Requiere además --confirm.",
        )

    def handle(self, *args, **options):
        email = (options.get("email") or "").strip().lower()
        secret = (options.get("secret") or "").strip().upper().replace(" ", "")
        confirm = bool(options.get("confirm"))
        allow_production = bool(options.get("allow_production"))

        if bool(email) == bool(secret):
            raise CommandError("Indica exactamente una opción: --email o --secret.")

        if secret:
            self._generate_from_secret(secret)
            return

        if settings.IS_PRODUCTION and not allow_production:
            raise CommandError(
                "La generación de códigos de una cuenta está bloqueada en producción. "
                "Usa la aplicación autenticadora del titular o restablece su MFA."
            )
        if not confirm:
            raise CommandError(
                "Esta operación permite entrar en una cuenta y exige --confirm. "
                "Añade --confirm para continuar."
            )

        user = User.objects.filter(email__iexact=email).first()
        if user is None:
            raise CommandError("No existe ninguna cuenta con ese correo.")
        if not user.is_active or user.account_status != "active":
            raise CommandError("La cuenta está suspendida o inactiva; no se genera ningún código.")
        if not user.mfa_enabled:
            raise CommandError("La cuenta no tiene la verificación en dos pasos activa.")
        if not user.mfa_secret:
            raise CommandError("La cuenta no tiene un secreto TOTP configurado.")

        totp = pyotp.TOTP(user.mfa_secret)
        code = totp.now()
        remaining = int(totp.interval - (time.time() % totp.interval))

        record_audit_event(
            domain="security",
            action="totp_code_generated_cli",
            summary="Código TOTP generado mediante comando interno de soporte.",
            target_type="User",
            target_id=str(user.public_id),
            metadata={
                "source": "management_command",
                "production": bool(settings.IS_PRODUCTION),
                "mfa_enabled": True,
            },
        )

        self.stdout.write(self.style.WARNING("Código TOTP generado para una cuenta real. Herramienta de soporte."))
        self.stdout.write(f"Cuenta: {user.email}")
        self.stdout.write(f"Código: {code}")
        self.stdout.write(f"Caduca en: {remaining} s")

    def _generate_from_secret(self, secret: str) -> None:
        if len(secret) < 16 or not re.fullmatch(r"[A-Z2-7]+=*", secret):
            raise CommandError("El secreto no parece un valor Base32 TOTP válido.")

        try:
            totp = pyotp.TOTP(secret)
            code = totp.now()
        except Exception as exc:  # noqa: BLE001
            raise CommandError("No se pudo generar el código TOTP a partir del secreto.") from exc

        remaining = int(totp.interval - (time.time() % totp.interval))
        self.stdout.write(self.style.WARNING("Código TOTP generado a partir de un secreto Base32."))
        self.stdout.write(f"Código: {code}")
        self.stdout.write(f"Caduca en: {remaining} s")
