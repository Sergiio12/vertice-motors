"""Comando interno de seguridad para verificar integridad SHA-256 de auditoría fuera de la interfaz funcional."""
from __future__ import annotations

import json

from django.core.management.base import BaseCommand, CommandError

from apps.audit.services import verify_audit_chain_integrity


class Command(BaseCommand):
    help = "Verifica internamente la cadena criptográfica SHA-256 del registro de auditoría (uso técnico/SecOps)."

    def handle(self, *args, **options):
        result = verify_audit_chain_integrity()
        self.stdout.write(json.dumps(result, ensure_ascii=False))
        if not result.get("valid", False):
            raise CommandError(f"Integridad de auditoría comprometida en registro #{result.get('broken_at_id')}.")
