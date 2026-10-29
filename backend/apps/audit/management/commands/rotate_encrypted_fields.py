"""
Comando operativo SecOps para rotación criptográfica atómica en reposo (`AES-256-GCM`):
Re-cifra bajo `DJANGO_FIELD_ENCRYPTION_KEY` todos los campos `EncryptedTextField` y `EncryptedJSONField`
que permanezcan cifrados con claves retiradas de `DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS` o heredados.
"""
from __future__ import annotations

from django.apps import apps
from django.core.management.base import BaseCommand
from django.db import transaction
from django.db.models import CharField, F, Value
from django.db.models.functions import Coalesce

from apps.audit.services import record_audit_event
from vertice_config.crypto import (
    EncryptedTextField,
    needs_primary_key_reencryption,
    reencrypt_with_primary_key,
)


class Command(BaseCommand):
    help = "Re-cifra bajo la clave primaria activa todos los campos AEAD cifrados con claves anteriores."

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Audita cuántos valores requieren re-cifrado sin modificar la base de datos.",
        )

    def handle(self, *args, **options):
        dry_run: bool = bool(options.get("dry_run", False))
        scanned_fields = 0
        rotated_values = 0
        models_touched: list[str] = []

        with transaction.atomic():
            for model in apps.get_models():
                if model._meta.proxy or not model._meta.managed:
                    continue
                enc_fields = [
                    f for f in model._meta.local_fields if isinstance(f, EncryptedTextField)
                ]
                if not enc_fields:
                    continue

                model_rotated = 0
                for field in enc_fields:
                    scanned_fields += 1
                    rows = (
                        model._default_manager.annotate(
                            _raw_stored=Coalesce(F(field.name), Value(""), output_field=CharField())
                        )
                        .values_list("pk", "_raw_stored")
                        .iterator(chunk_size=250)
                    )
                    for pk, raw_stored in rows:
                        raw_str = str(raw_stored or "")
                        if not raw_str:
                            continue
                        if needs_primary_key_reencryption(raw_str, context=field.crypto_context):
                            rotated_values += 1
                            model_rotated += 1
                            if not dry_run:
                                fresh_cipher = reencrypt_with_primary_key(
                                    raw_str, context=field.crypto_context
                                )
                                model._default_manager.filter(pk=pk).update(
                                    **{field.name: fresh_cipher}
                                )

                if model_rotated > 0:
                    models_touched.append(f"{model._meta.label} ({model_rotated})")

            if not dry_run:
                record_audit_event(
                    domain="security",
                    action="crypto.keyring_reencrypt",
                    target_type="DatabaseKeyring",
                    target_id="primary",
                    summary=f"Rotación AEAD completada sobre {rotated_values} valores en {len(models_touched)} modelos.",
                    metadata={
                        "operator": "cli:rotate_encrypted_fields",
                        "scanned_fields": scanned_fields,
                        "rotated_values": rotated_values,
                        "models_touched": models_touched,
                    },
                )

        if dry_run:
            self.stdout.write(
                self.style.WARNING(
                    f"[DRY-RUN] {rotated_values} valores pendientes de re-cifrado en {scanned_fields} campos inspeccionados."
                )
            )
        else:
            self.stdout.write(
                self.style.SUCCESS(
                    f"Rotación completada: {rotated_values} valores re-cifrados bajo la clave primaria activa ({scanned_fields} campos)."
                )
            )
