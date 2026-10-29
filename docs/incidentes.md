# Plan de Respuesta ante Incidentes de Seguridad — VÉRTICE Motors

## 1. Clasificación de severidad

| Nivel | Criterio desencadenante | Tiempo máximo de contención |
| :--- | :--- | :---: |
| **SEV-1 (Crítica)** | Compromiso de credenciales `superadmin`/`admin`, exposición de base de datos, fuga de `DJANGO_SECRET_KEY` o alteración maliciosa masiva. | `< 30 min` |
| **SEV-2 (Alta)** | Toma de control de cuentas de vendedores, abuso automatizado eludiendo límites de tasa o publicación masiva fraudulenta. | `< 2 horas` |
| **SEV-3 (Media)** | Intentos sostenidos de fuerza bruta bloqueados, subida rechazada de cargas maliciosas o anomalías de configuración en borrador. | `< 24 horas` |

## 2. Fase 1 — Contención inmediata

### A. Activación de modo mantenimiento operativo
Un administrador autorizado puede activar `maintenance_mode: true` en `/panel-admin -> Configuración -> 11. Opciones operativas` y publicarlo inmediatamente, o por línea de comandos:
```bash
docker compose exec api python manage.py shell -c "
from apps.platform_config.services import update_draft_section, publish_draft_config
update_draft_config_res = update_draft_section(section_key='operational_public', incoming_section_values={'maintenance_mode': True})
publish_draft_config(change_summary='Contención preventiva de incidente')
"
```

### B. Suspensión de cuenta comprometida y revocación inmediata de todas sus sesiones
```bash
docker compose exec api python manage.py shell -c "
from django.utils import timezone
from apps.accounts.models import User, UserSession
from django.contrib.sessions.models import Session
u = User.objects.get(email='cuenta.afectada@ejemplo.es')
u.account_status = 'suspended'
u.save(update_fields=['account_status'])
keys = list(UserSession.objects.filter(user=u, revoked_at__isnull=True).values_list('django_session_key', flat=True))
UserSession.objects.filter(user=u, revoked_at__isnull=True).update(revoked_at=timezone.now())
Session.objects.filter(session_key__in=keys).delete()
"
```

### C. Rotación de emergencia de `DJANGO_SECRET_KEY` (cierre global de sesiones)
1. Generar nueva clave de 64 bytes aleatorios e inyectarla en `.env`.
2. Reiniciar `docker compose up -d api`. Todas las cookies de sesión previas quedan invalidadas criptográficamente al instante.

## 3. Fase 2 — Investigación forense sobre registros de auditoría

`AuditEvent` registra actor, rol, dirección IP, acción, recurso objetivo y cambios realizados sin exponer contraseñas:
```bash
docker compose exec api python manage.py shell -c "
from apps.audit.models import AuditEvent
for ev in AuditEvent.objects.order_by('-created_at')[:50]:
    print(ev.created_at.isoformat(), ev.actor_identifier, ev.domain, ev.action, ev.outcome, ev.summary)
"
```

## 4. Fase 3 — Reversión segura y notificación regulatoria

- Si el incidente implicó un cambio indebido de configuración publicada, revertir en un clic desde `/panel-admin -> Historial de versiones` o mediante `rollback_to_version()`.
- Si existiera afectación a datos personales bajo RGPD (UE 2016/679 / LOPDGDD española), el cliente operador deberá evaluar con su Delegado de Protección de Datos (DPO) la notificación a la **AEPD en el plazo legal de 72 horas** y a los interesados afectados cuando proceda.
