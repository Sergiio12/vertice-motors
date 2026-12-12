# Arquitectura y Controles de Seguridad — VÉRTICE Motors

## 1. Autenticación, Contraseñas y MFA

- **Hashing de contraseñas**: `Argon2PasswordHasher` (`argon2-cffi`) configurado como algoritmo principal en `PASSWORD_HASHERS`, acompañado de validadores de longitud mínima (10 caracteres), similitud de atributos, contraseñas comunes y exclusividad numérica.
- **Autenticación en dos pasos opcional (TOTP + códigos de respaldo Argon2id)**:
  - Cada titular puede activar o desactivar el segundo factor desde **Mi cuenta → Perfil y seguridad** (`POST /api/v1/auth/mfa/setup/`, `enable/`, `disable/`). Es compatible con **Microsoft Authenticator**, Google Authenticator y cualquier aplicación TOTP (`otpauth://`). No se envían códigos por correo electrónico.
  - La política `security_critical.require_admin_mfa` (desactivada por defecto) permite exigir el segundo factor a las cuentas administrativas. Si está activa, un administrador sin TOTP no puede iniciar sesión y no puede desactivar su propio segundo factor.
  - Se soportan **códigos de emergencia de un solo uso** (`POST /api/v1/auth/mfa/backup-codes/regenerate/`, sujetos a reautenticación reciente), almacenados únicamente mediante hash `Argon2id` e invalidados atómicamente tras su primer uso.
  - Si la cuenta tiene el segundo factor activo, `RequirePlatformPermission` bloquea los permisos protegidos mientras `session["vm_mfa_verified"]` no sea `True`.
  - **Herramienta de soporte TOTP (CLI)**: `python manage.py generate_totp --email cuenta@dominio.com --confirm` genera el código actual de una cuenta para soporte interno. Exige `--confirm`, queda registrada en la auditoría y está **bloqueada en producción** salvo `--allow-production` explícito. Nunca imprime el secreto. Para un secreto Base32 ya conocido: `python manage.py generate_totp --secret <BASE32>`.
- **Reautenticación reforzada (Step-up Authentication)**:
  - Las acciones sensibles (publicar o revertir configuración global, editar parámetros de seguridad autorizada o integraciones, asignar roles, suspender cuentas, actualizar el aviso interno o eliminar la propia cuenta) exigen haber confirmado contraseña y código MFA dentro de la ventana temporal configurada (`step_up_reauth_minutes`, por defecto 10 minutos; piso mínimo inquebrantable de 2 minutos).

## 2. Gestión de Sesiones y Protección CSRF/XSS

- **Cero secretos en almacenamiento Web**: el frontend no guarda tokens de acceso ni de refresco en `localStorage` ni `sessionStorage`.
- **Cookies endurecidas**:
  - `vertice_session`: `HttpOnly=True`, `SameSite=Lax`, `Secure=True` en producción HTTPS.
  - `vertice_csrf`: sincronizada con cabecera `X-CSRFToken` en toda operación mutadora (`POST`, `PUT`, `PATCH`, `DELETE`).
- **Inventario y revocación inmediata**: cada inicio de sesión registra un `UserSession` con `session_token` público, resumen de agente de usuario e IP truncada/auditada. El usuario puede revocar sesiones individuales o cerrar el resto de dispositivos (`POST /api/v1/auth/sessions/revoke-others/`), surtiendo efecto inmediato en la siguiente petición gracias a `ActiveSessionEnforcementMiddleware`.

### 2.1 Puerta global de autenticación de la API

- `ApiAccessPolicyMiddleware` se ejecuta después de la autenticación y de las cabeceras de seguridad: cualquier ruta `/api/` fuera de la lista pública (acceso, registro, MFA, recuperación, configuración publicada, salud, canal cifrado y páginas legales) exige sesión autenticada cuando `modules_features.require_login` está activo (valor por defecto).
- Sin sesión devuelve `401 authentication_required`; con la cuenta suspendida o desactivada, `401 account_inactive`. La denegación incluye `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` y `X-Robots-Tag: noindex`.
- El catálogo, las fichas, el comparador, las calculadoras y todas las acciones dejan de ser legibles o ejecutables por anónimos, aunque se conozca la URL directa.
- `API_REQUIRE_JSON_CONTENT_TYPE` (activo por defecto) rechaza con `415 unsupported_media_type` cualquier `POST`, `PUT` o `PATCH` que no sea `application/json` o `multipart/form-data` en las rutas de subida autorizadas (imágenes de anuncio e importación CSV).
- Los limitadores `AuthSensitiveThrottle` y `ContactInquiryThrottle` aplican la misma cuota a anónimos (IP) y autenticados (cuenta), de modo que iniciar sesión no desactiva el límite.
- En producción se exige una `DJANGO_FIELD_ENCRYPTION_KEY` distinta de `SECRET_KEY`; un fallo de descifrado no devuelve campos vacíos: eleva un error controlado.
- La cadena de auditoría serializa las escrituras concurrentes con un advisory lock de PostgreSQL. La limpieza periódica elimina idempotencia, tokens de recuperación y sesiones caducadas; el registro de auditoría se conserva por su cadena SHA-256.
- En producción con más de un proceso API se exige `REDIS_URL`; LocMemCache solo es válido con un único proceso. Las claves de canal cifrado, los nonces anti-replay y los contadores de tasa deben ser compartidos.
- La prueba de regresión `backend/tests/test_tier86_api_auth_gate.py` verifica la denegación anónima, el acceso autenticado y el rechazo de tipos de contenido no permitidos.

## 3. Cabeceras HTTP y Transporte

Tanto `SecurityHeadersMiddleware` (Django) como `frontend/nginx.conf` aplican:
- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
- En producción (`DJANGO_ENV=production`): `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload` y redirección HTTPS.

## 4. Validación y Procesamiento Seguro de Archivos

Toda imagen subida a `/api/v1/seller/listings/<public_id>/images/` atraviesa `apps/catalog/image_security.py`:
1. Comprobación de tamaño máximo configurable por anuncio (acotado por servidor a `<= 15 MB`) y cupo máximo de fotografías por vehículo.
2. Apertura y verificación estructural mediante `Pillow` (`Image.verify()`), rechazando archivos corruptos, ejecutables renombrados o SVG con código activo.
3. Restricción estricta a formatos `JPEG`, `PNG` y `WEBP`, dimensiones mínimas (`320x240`) y límite anti-bomba de píxeles (`25 MP`).
4. **Recodificación limpia en memoria** y escritura con nombre aleatorio UUID (`uuid4().hex`), eliminando por completo metadatos EXIF de geolocalización o cabeceras maliciosas.

## 5. Salvaguardas sobre la Configurabilidad Administrativa

El panel administrativo ofrece control amplio sin permitir autoboicot de seguridad:
- **Controles críticos**: la exigencia de doble factor para administración es configurable, pero el bloqueo por inactividad administrativa, las comprobaciones CSRF y el registro de auditoría no pueden desactivarse desde la interfaz.
- **Secretos fuera de la base de datos y de la UI**: claves criptográficas, cadenas de conexión PostgreSQL y contraseñas SMTP residen exclusivamente en variables de entorno del servidor; la sección 14 (*Integraciones externas*) solo admite conmutadores funcionales e identificadores públicos no secretos.
- **Auditoría inmutable con cadena criptográfica SHA-256**: `record_audit_event()` enmascara recursivamente cualquier clave sensible (`[REDACTED]`) y enlaza cada evento con el resumen SHA-256 del evento anterior (`previous_hash -> integrity_hash`). El endpoint `/api/v1/admin/audit-logs/verify-integrity/` permite comprobar criptográficamente que ninguna fila histórica ha sido alterada o suprimida directamente en base de datos.
- **Protección contra inyección CSV en integraciones**:
  - La importación/exportación CSV de inventario profesional neutraliza prefijos ejecutables de hojas de cálculo (`=`, `+`, `-`, `@`, tabulador y retorno de carro) y respeta estrictamente el cupo de anuncios activos del vendedor.
- **Portabilidad RGPD (Art. 15 y 20) e Idempotencia Transaccional**:
  - La descarga completa de datos personales (`GET /api/v1/auth/gdpr/export/`) exige sesión autenticada y **reautenticación reciente (step-up)**, queda registrada en la cadena de auditoría SHA-256 y excluye cualquier secreto criptográfico o nota administrativa interna.
  - Los endpoints mutadores sensibles aceptan la cabecera `X-Idempotency-Key`, garantizando ejecución exacta una sola vez ante reintentos de red y rechazando con `HTTP 409 Conflict` cualquier intento de reutilizar una clave con un cuerpo distinto.
- **Confianza y Seguridad (Trust & Safety)**:
  - El canal antifraude (`POST /api/v1/catalog/listings/<slug>/report/`) bloquea reportes duplicados del mismo usuario y retira automáticamente del catálogo público cualquier vehículo que alcance `auto_quarantine_reports_threshold` reportes abiertos, devolviéndolo a `pending_moderation` hasta revisión humana.

## 6. Cifrado Criptográfico en Reposo, Canal E2E de API y Cero Lógica en Frontend

- **Cifrado autenticado en base de datos (`AES-256-GCM` + `HKDF-SHA256`)**:
  - `vertice_config/crypto.py` implementa `EncryptedTextField` y `EncryptedJSONField` con claves derivadas por contexto criptográfico (`HKDF-SHA256`) a partir de `DJANGO_FIELD_ENCRYPTION_KEY`, soporte nativo de **rotación de claves sin caída** mediante `DJANGO_FIELD_ENCRYPTION_PREVIOUS_KEYS`, comando atómico de re-cifrado `python manage.py rotate_encrypted_fields [--dry-run]` y cifrado autenticado `AES-256-GCM` (`enc:v1:...` con IV aleatorio de 96 bits y AAD vinculada al campo).
  - Secretos TOTP (`User.mfa_secret`), matrices de privilegios RBAC (`RoleDefinition.permissions` y `User.custom_permissions` con `require_aead=True`, de modo que incluso una modificación SQL directa en texto plano sin `DJANGO_FIELD_ENCRYPTION_KEY` es rechazada criptográficamente impidiendo escaladas de privilegios), huella de dispositivo de sesión (`UserSession.user_agent`), identificadores y metadatos de auditoría (`AuditLog.actor_identifier`/`metadata`, manteniendo intacta la verificación criptográfica SHA-256 de la cadena), estado publicado/borrador e instantáneas históricas de configuración administrativa (`PlatformConfigState.published_config`/`draft_config` y `PlatformConfigVersion.snapshot`/`published_by_identifier`), contenidos editoriales CMS (`PublicPage.body_markdown` y `FaqItem.answer`), teléfonos (`User.phone`, `sender_phone`, `requester_phone`), comunicaciones privadas (`SellerContactRequest.message`/`reply_message`, `ViewingAppointment.notes`/`seller_response`), notas internas de moderación (`VehicleListing.moderation_notes`), expedientes antifraude (`ListingAbuseReport.details`/`resolution_notes`), búsquedas y filtros privados de alertas (`SavedSearchAlert.query_text`/`dynamic_filters`), notificaciones internas (`InAppNotification.body`/`metadata`), colas transaccionales (`OutboxEvent.recipient`/`payload`/`last_error`), respuestas idempotentes (`IdempotencyRecord.response_body`) y el **aviso interno exclusivo para administradores** (`DeveloperLiabilityNotice` y sus versiones históricas completas incluyendo `change_reason` y `changed_by_identifier`) jamás se almacenan en texto plano en SQLite o PostgreSQL (`38` columnas AEAD rotables con `manage.py rotate_encrypted_fields`).
- **Canal cifrado extremo a extremo en capa de aplicación (`ECDH P-256 + HKDF-SHA256 + AES-256-GCM`), Prueba de Posesión por Petición (`X-Vertice-Request-MAC`), Correlación 1-a-1 Petición-Respuesta (`X-Vertice-Request-Id` AAD), Revocación Explícita (`/revoke/`), Rotación Automática Forward Secrecy (`channel_ratchet_required`), Vinculación de Contexto (`channel_binding_mismatch`), Blindaje Anti-Degradación (`plaintext_body_forbidden`), Túnel Cifrado de Query Strings (`X-Vertice-Encrypted-Query`) y Anti-Replay Bidireccional (`response_replay_expired` + `SHA-256`)**:
  - El endpoint de negociación `/api/v1/security/channel/handshake/` está protegido por limitador de tasa deslizante por huella criptográfica de IP (`API_HANDSHAKE_RATE_LIMIT_PER_MIN`, `HTTP 429 handshake_rate_limited`), vincula cada `channelId` a una huella HMAC-SHA256 del contexto del cliente (`HTTP 401 channel_binding_mismatch`), deriva una clave independiente `macKey` (`HKDF-SHA256`, `info="vertice-api-request-mac-v1"`) para verificar `X-Vertice-Request-MAC` incluso en peticiones `GET` y `multipart/form-data` (`401 invalid_request_mac` / `401 replay_detected` / `401 proof_of_possession_required`), limita el presupuesto de operaciones criptográficas por clave efímera (`API_CHANNEL_MAX_OPS`, devolviendo `HTTP 401 channel_ratchet_required` tras agotarse) y dispone de revocación inmediata en servidor (`POST /api/v1/security/channel/revoke/`) invocada automáticamente al cerrar sesión junto con el borrado de clave en RAM del navegador.
  - Cada petición protegida adjunta un identificador criptográfico único `X-Vertice-Request-Id` (`vreq-...`) que el servidor incorpora a los datos autenticados adicionales del sobre de respuesta (`AAD = RESP:{status}:{path}:{ts}:{req_id}`). Además de verificar `X-Vertice-Content-SHA256` y la frescura temporal (`<= 120 s`, `response_replay_expired`), el cliente bloquea con `response_correlation_mismatch` cualquier intento de reinyectar o cruzar una respuesta cifrada perteneciente a otra petición del mismo canal.
  - Con `API_REQUIRE_ENCRYPTED_CHANNEL=True` (modo estricto de producción), además de exigir canal negociado (`426 encrypted_channel_required`) y query strings cifradas (`426 plaintext_query_forbidden`), el middleware bloquea cualquier cuerpo JSON en claro con **`HTTP 426 plaintext_body_forbidden`** y sella obligatoriamente todas las respuestas JSON `2xx` con `AES-256-GCM` aunque el cliente omita `X-Vertice-Accept-Encrypted: 1` (protección total frente a degradación a texto plano).
  - El cliente Web Crypto (`frontend/src/api/client.ts`) negocia claves efímeras con `/api/v1/security/channel/handshake/`, deriva en memoria volátil una clave simétrica `AES-256-GCM`, sella las cargas JSON salientes (`POST`, `PUT`, `PATCH`, `DELETE` con `X-Vertice-Encrypted: 1`, `X-Vertice-Channel`) y **tuneliza cifradas todas las cadenas de consulta (`?q=...`) dentro de `X-Vertice-Encrypted-Query`** (`AAD = QUERY:{METHOD}:{path}:{ts}:{nonce}`), eliminando los filtros de búsqueda de las URLs en tránsito e impidiendo su fuga en logs de proxies intermedios.
  - El servidor verifica la ventana temporal (`<= 120 s`), bloquea cualquier repetición de paquete o cabecera de consulta (`401 replay_detected`), cifra las respuestas JSON cuando el cliente envía `X-Vertice-Accept-Encrypted: 1` y firma la integridad con `X-Vertice-Content-SHA256` (verificada en el navegador con `crypto.subtle.digest("SHA-256", ...)` antes de confiar en la carga, bloqueando manipulaciones en tránsito con `integrity_mismatch`). Con `API_REQUIRE_ENCRYPTED_CHANNEL=True` (predeterminado en `.env.production.example`), toda petición sin canal negociado o con query string en texto plano se rechaza con `HTTP 426 Upgrade Required` (`encrypted_channel_required` / `plaintext_query_forbidden`).
- **Cortafuegos perimetral de API y 100 % de operaciones en Backend**:
  - `ApiPerimeterAndCryptoMiddleware` inspecciona cada petición `/api/` bloqueando bytes nulos (`\x00` / `%00`), claves de contaminación de prototipos o introspección (`__proto__`, `constructor`, `__globals__`, `__subclasses__`), anidamiento JSON abusivo (`> 12` niveles) y cuerpos desmesurados (`> 512 KB`).
  - Ningún cálculo financiero, tributario, comparativo ni de autorización se ejecuta en el navegador: el backend calcula con precisión `Decimal` y solver exacto Newton-Raphson el ITP autonómico, la tasa DGT, la cuota mensual y la TAE oficial (`POST /api/v1/catalog/listings/<slug>/quote/`), la matriz comparativa (`POST /api/v1/catalog/compare/`) y la máquina de estados `allowed_actions` por anuncio.

