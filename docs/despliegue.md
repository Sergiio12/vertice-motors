# Guía de Despliegue en Producción y Entrega a Cliente — VÉRTICE Motors

## 1. Requisitos de infraestructura recomendada

- Servidor Linux endurecido (Debian 12 / Ubuntu 24.04 LTS) o clúster de contenedores con Docker Engine `>= 26` y Docker Compose `v2`.
- Balanceador o proxy inverso perimetral con terminación **TLS 1.2 / 1.3** (Caddy, Traefik, Cloudflare empresarial o AWS ALB) delante del puerto expuesto por el contenedor `web`.
- Base de datos **PostgreSQL 16** (en contenedor con volumen dedicado cifrado en disco o servicio gestionado RDS/Cloud SQL con backups automáticos).
- Cuenta SMTP transaccional dedicada con registros SPF, DKIM y DMARC configurados sobre el dominio del cliente.

## 2. Pasos de despliegue con Docker Compose

1. **Preparar variables de entorno fuera de Git**:
   ```bash
   cp .env.production.example .env
   chmod 600 .env
   ```
2. **Generar y asignar secretos únicos del cliente**:
   ```bash
   python3 -c "import secrets; print(secrets.token_urlsafe(64))"
   ```
   Rellenar en `.env`:
   - `DJANGO_SECRET_KEY`
   - `DJANGO_FIELD_ENCRYPTION_KEY` (distinta de la anterior y conservada entre despliegues).
   - `POSTGRES_PASSWORD`
   - `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` y `CSRF_TRUSTED_ORIGINS` con el dominio corporativo definitivo.
   - Credenciales SMTP (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`).
   - `REDIS_URL=redis://cache:6379/1` para compartir caché entre procesos API.
3. **Construir y levantar servicios**:
   ```bash
   docker compose up -d --build
   docker compose ps
   ```
   El volumen `media_uploads` se monta en `api` y en `web`: las fotos subidas por usuarios se sirven directamente desde Nginx y sobreviven a reinicios. El contenedor `api` ejecuta automáticamente `migrate --noinput`, `seed_vertice` (sin `--with-demo-data`, por lo que crea únicamente la taxonomía limpia, configuración v1 y el aviso interno inicial, **sin cuentas de demostración**) y queda monitorizado mediante la sonda `/api/v1/health/ready/`. El seed no sobrescribe categorías ni atributos; los dos roles de sistema se sincronizan con el catálogo de código. El servicio `worker` ejecuta en paralelo `python manage.py process_outbox --loop --sleep 3` y puede escalarse horizontalmente (`docker compose up -d --scale worker=3`) gracias al bloqueo transaccional `select_for_update(skip_locked=True)` y a la recuperación de bloqueos caducados. La caché compartida `cache` (Redis) es obligatoria si se escala `api`; sin ella se usa LocMem y el despliegue debe mantener un solo proceso API.
4. **Crear la cuenta titular inicial del cliente (`admin`)**:
   ```bash
   docker compose exec api python manage.py shell -c "
   from apps.accounts.models import User
   u = User.objects.create_user(
       email='direccion@cliente.es',
       password='CAMBIAR_CONTRASENA_ROBUSTA_AQUI',
       full_name='Dirección Plataforma',
       role_slug='admin',
       is_staff=True,
       is_superuser=True,
       email_verified=True,
   )
   print('Cuenta administrativa creada. Active la verificación en dos pasos desde Mi cuenta si lo desea.')
   "
   ```

### 2.1 Variables de compilación del frontend (precargas críticas)

La API comprime gzip en el propio proceso de Django (ver `docs/arquitectura.md` §2.1). Por eso:

- **No es necesario** activar `gzip`/`brotli` para `/api/` en el proxy inverso; si se activa, el middleware no recomprime nada porque respeta `Content-Encoding`.
- Conviene **mantener** la compresión del proxy para los ficheros estáticos de `frontend/dist` (JS, CSS, fuentes, HTML), que Django no sirve.
- Los ETag de las lecturas públicas anónimas se emiten como validadores débiles (`W/"…"`) cuando la respuesta va comprimida. Cualquier CDN del cliente debe respetar `Vary: Accept-Encoding` (lo emite el backend en ambas variantes).

Política de caché que aplica ya `frontend/nginx.conf`:

| Ruta | Cabecera | Motivo |
| :--- | :--- | :--- |
| `/assets/` | `public, max-age=31536000, immutable` | Ficheros con hash en el nombre: cambian de nombre al cambiar de contenido. |
| `/media/` | `public, max-age=604800` | Fotografías del escaparate servidas por la web (cabecera del héroe y miniaturas). |
| `/media/uploads/` | sin caché de proxy (volumen compartido) | Fotografías de anuncios: pueden retirarse en cualquier momento. |
| `/index.html` | `no-cache, must-revalidate` | Es quien apunta a los ficheros con hash vigentes. |

### 2.2 Compresión de respuestas y validadores HTTP

La compilación inserta en `dist/index.html` la precarga de la fotografía de cabecera y de las dos
tipografías del tema (Sora 700 y Manrope 400). Esto evita que la imagen LCP y las fuentes se
descubran solo después de ejecutar el JavaScript.

| Variable | Por defecto | Cuándo cambiarla |
| :--- | :--- | :--- |
| `VITE_HERO_IMAGE_BASE` | `/media/vehicles/porsche-911-gt` | Si se publica en el centro de configuración una fotografía de cabecera distinta **y** se sirve como ficheros propios con variantes `-160/-560/-760/-1100.webp`: indicar su ruta sin sufijo ni extensión. |
| `VITE_CRITICAL_PRELOADS` | activo | `off` desactiva todas las precargas (por ejemplo, si se prefiere no descargar la imagen por defecto cuando la cabecera es personalizada). |

Ambas se leen en tiempo de compilación (`docker compose build web`), no en ejecución.

### 2.3 Proxy inverso y sobre cifrado binario

El canal cifrado admite dos representaciones de respuesta: el sobre JSON clásico (compatible con cualquier cliente) y el sobre binario `bin-v1`, que el navegador pide con `X-Vertice-Accept-Binary: 1`. Requisitos para el proxy del cliente:

- **No reescribir** `Content-Type` ni el cuerpo de las respuestas con `X-Vertice-Encrypted: 1` (son `application/octet-stream` cuando usan `bin-v1`). Cualquier WAF que inspeccione y recodifique cuerpos binarios rompería la etiqueta `AES-256-GCM`; si el cliente tiene uno de ese tipo, basta con no anunciar la capacidad (el cliente degrada solo o se puede servir el sobre JSON).
- **Exponer** las cabeceras `X-Vertice-Sealed-Format`, `X-Vertice-Sealed-IV`, `X-Vertice-Sealed-Ts` y `X-Vertice-Sealed-Encoding` (ya están en `CORS_EXPOSE_HEADERS`).
- **Nunca cachear** respuestas con `X-Vertice-Encrypted: 1` (llevan `Cache-Control: no-store, private`).

## 3. Lista de verificación para transferencia de propiedad al cliente

Antes de dar por cerrada la puesta en producción definitiva por parte del cliente receptor:

- [ ] Confirmar que `DJANGO_ENV=production` y `DJANGO_DEBUG=False`.
- [ ] Verificar que no existe ninguna cuenta `*.demo@verticemotors.local` en la base de datos productiva.
- [ ] Enrolar el dispositivo TOTP corporativo del cliente y revocar cualquier credencial provisional usada durante la implantación.
- [ ] Sustituir en `/panel-admin -> Páginas públicas` los datos identificativos definitivos del operador mercantil (denominación social, NIF, domicilio registral, correo DPO) validados por la asesoría jurídica del cliente.
- [ ] Revisar en `/panel-admin -> Aviso interno exclusivo` la versión inicial de la nota interna con asesoría legal antes de operar comercialmente.
- [ ] Programar ejecución diaria de `scripts/backup_vertice.sh` hacia almacenamiento externo aislado y ejecutar un simulacro real con `scripts/restore_vertice.sh`.

## 4. Procedimiento operativo de rotación periódica de claves AEAD (`AES-256-GCM`)

1. Generar una nueva clave primaria criptográfica independiente (`64` bytes CSPRNG).
2. En `.env`, mover el valor anterior de `DJANGO_FIELD_ENCRYPTION_KEY` a `DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS` y asignar la nueva clave en `DJANGO_FIELD_ENCRYPTION_KEY`.
3. Auditar en seco cuántos registros permanecen bajo la clave anterior y ejecutar el re-cifrado transaccional:
   ```bash
   docker compose exec api python manage.py rotate_encrypted_fields --dry-run
   docker compose exec api python manage.py rotate_encrypted_fields
   ```
4. Una vez completado el comando (que registra evento firmado en la cadena `AuditLog`), vaciar `DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS=` y reiniciar los contenedores `api` y `worker`.

