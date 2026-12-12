from __future__ import annotations

import time

from django.core.management.base import BaseCommand

from apps.audit.retention import prune_expired_records
from apps.notifications.services import process_pending_outbox_batch


class Command(BaseCommand):
    help = "Procesa la cola Transactional Outbox; con --loop mantiene un worker permanente."

    def add_arguments(self, parser):
        parser.add_argument("--batch-size", type=int, default=50, help="Tamaño máximo del lote a despachar.")
        parser.add_argument("--loop", action="store_true", help="Ejecuta el worker de forma continua.")
        parser.add_argument("--sleep", type=float, default=3.0, help="Segundos entre lotes en modo --loop.")
        parser.add_argument(
            "--max-iterations",
            type=int,
            default=0,
            help="Número máximo de lotes (0 = sin límite); útil para pruebas y apagado controlado.",
        )
        parser.add_argument(
            "--prune-interval",
            type=int,
            default=3600,
            help="Segundos entre limpiezas de datos caducados en modo --loop (0 = desactivado).",
        )

    def handle(self, *args, **options):
        batch_size = int(options.get("batch_size") or 50)
        loop = bool(options.get("loop"))
        sleep_seconds = max(0.0, float(options.get("sleep") or 0))
        max_iterations = max(0, int(options.get("max_iterations") or 0))
        prune_interval = max(0, int(options.get("prune_interval") or 0))

        iterations = 0
        last_prune = time.monotonic()
        try:
            while True:
                stats = process_pending_outbox_batch(batch_size=batch_size)
                self.stdout.write(
                    self.style.SUCCESS(
                        f"Outbox procesado: entregados={stats['delivered']}, reintentos={stats['retried']}, dead_letter={stats['dead_letter']}"
                    )
                )
                iterations += 1

                if prune_interval and time.monotonic() - last_prune >= prune_interval:
                    prune_expired_records()
                    last_prune = time.monotonic()

                if not loop or (max_iterations and iterations >= max_iterations):
                    break
                time.sleep(sleep_seconds)
        except KeyboardInterrupt:
            self.stdout.write(self.style.WARNING("Worker detenido por el operador."))
