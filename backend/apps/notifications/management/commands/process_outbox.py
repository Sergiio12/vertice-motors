from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.notifications.services import process_pending_outbox_batch


class Command(BaseCommand):
    help = "Procesa de forma segura un lote de eventos pendientes de la cola Transactional Outbox."

    def add_arguments(self, parser):
        parser.add_argument("--batch-size", type=int, default=50, help="Tamaño máximo del lote a despachar.")

    def handle(self, *args, **options):
        batch_size = int(options.get("batch_size") or 50)
        stats = process_pending_outbox_batch(batch_size=batch_size)
        self.stdout.write(
            self.style.SUCCESS(
                f"Outbox procesado: entregados={stats['delivered']}, reintentos={stats['retried']}, dead_letter={stats['dead_letter']}"
            )
        )
