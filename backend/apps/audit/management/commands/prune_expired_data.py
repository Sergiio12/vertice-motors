from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.audit.retention import prune_expired_records


class Command(BaseCommand):
    help = "Elimina registros operativos caducados (idempotencia, tokens de recuperación y sesiones antiguas)."

    def handle(self, *args, **options):
        counts = prune_expired_records()
        self.stdout.write(
            self.style.SUCCESS(
                "Limpieza completada: "
                f"idempotencia={counts['idempotency']}, "
                f"tokens={counts['password_reset_tokens']}, "
                f"sesiones={counts['sessions']}."
            )
        )
