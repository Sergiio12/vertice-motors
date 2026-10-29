# Modelo de Amenazas — VÉRTICE Motors

El diseño de seguridad parte de un análisis sistemático STRIDE y OWASP Top 10:2021 / API Security Top 10:2023 adaptado a un marketplace automovilístico multi-actor con alta capacidad de configuración administrativa.

## 1. Activos críticos a proteger

1. Credenciales, secretos TOTP MFA y sesiones activas de compradores, vendedores, moderadores y administradores.
2. Integridad del inventario publicado (precios, estado comercial, titularidad de anuncios y fotografías).
3. Motor central de configurabilidad (identidad visual, seguridad autorizada, permisos, SEO e integraciones).
4. Confidencialidad e integridad del **Aviso Interno para Administradores** (Sección 5), que jamás debe filtrarse al público ni a roles no autorizados.
5. Secretos de infraestructura (`DJANGO_SECRET_KEY`, credenciales PostgreSQL, claves SMTP) y registros de auditoría.

## 2. Matriz de amenazas y mitigaciones verificadas

| ID | Categoría (STRIDE / OWASP) | Escenario de amenaza | Control implementado y verificado |
| :--- | :--- | :--- | :--- |
| **TM-01** | Elevación de privilegios (`API5` / `A01`) | Un comprador o vendedor intenta modificar su propio rol (`role`), aprobar su anuncio o editar anuncios de terceros mediante asignación masiva. | `ProfileUpdateSerializer` y `VehicleListingWriteSerializer` definen listas blancas estrictas de campos; las transiciones `approve`/`reject` exigen `moderation.review_listings`; `CanManageOwnOrModeratedListing` verifica titularidad a nivel de objeto. Cubierto en `tests/test_security_and_marketplace.py`. |
| **TM-02** | Robo de sesión vía XSS (`A07`) | Almacenamiento de JWT de larga duración en `localStorage` accesible a scripts en navegador. | Prohibido el uso de `localStorage` para autenticación. Sesiones gestionadas con cookie `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS y protección CSRF estricta. |
| **TM-03** | Compromiso de cuenta administrativa (`A07`) | Credenciales filtradas de un administrador permiten acceso directo al backoffice o alteración de parámetros sensibles. | Roles `admin` y `superadmin` exigen verificación MFA TOTP (`RequiresPermission` bloquea acceso administrativo si `mfa_verified` no está activo en sesión) + **reautenticación reciente (step-up)** para publicar configuración, cambiar roles, editar políticas de seguridad o actualizar el aviso interno. |
| **TM-04** | Persistencia de sesión sustraída (`A07`) | Un usuario revoca sesiones o es suspendido, pero su cookie anterior sigue operando hasta caducar. | `ActiveSessionEnforcementMiddleware` contrasta cada petición autenticada contra `UserSession.revoked_at` y `user.account_status == "active"`, invalidando el acceso en tiempo real. |
| **TM-05** | Fuga del aviso interno de responsabilidad (`A01` / `A04`) | Exposición accidental del texto interno a visitantes, compradores, vendedores, moderadores, buscadores o en el bundle JavaScript compilado. | Texto almacenado únicamente en base de datos (`apps.legal_internal`), ausente del código fuente frontend y de `dist/`, excluido de `/api/v1/config/public/`, `/sitemap.xml` y páginas CMS, y protegido en cada `GET` por `legal_internal.view_developer_liability_notice`. |
| **TM-06** | Inyección mediante configurabilidad (`A03` / `A05`) | Un administrador o cuenta comprometida introduce `<script>`, `javascript:` o colores ilegibles (texto blanco sobre fondo blanco) en el panel de configuración. | `apps/platform_config/validators.py` rechaza etiquetas HTML, manejadores `on*=`, esquemas `javascript:`/`data:text/html` y combinaciones cromáticas cuyo ratio de contraste sea inferior a `4.5:1` (`WCAG 2.2 AA`). |
| **TM-07** | Subida de archivos maliciosos (`A04` / `A08`) | Subida de ejecutables renombrados a `.jpg`, SVG con scripts o bombas de descompresión de imagen. | Límite de tamaño configurable (`<= 15 MB`), `Image.MAX_IMAGE_PIXELS = 25_000_000`, verificación binaria con `Pillow.verify()`, restricción a `JPEG/PNG/WEBP` y **recodificación completa** eliminando metadatos EXIF y cargas útiles incrustadas. |
| **TM-08** | Abuso automatizado y fuerza bruta (`API4`) | Ataques de diccionario sobre login/MFA o envío masivo de formularios de contacto a vendedores. | Límites de tasa dedicados por ámbito (`auth_login`, `auth_mfa`, `auth_recovery`, `contact_seller`, `upload_media`) que devuelven `HTTP 429` y bloqueo temporal de cuenta tras intentos fallidos consecutivos. |
| **TM-09** | Fuga de información interna en errores (`A05`) | Excepciones no controladas exponen rutas de servidor, SQL o variables de configuración. | `custom_exception_handler` captura errores inesperados, los registra internamente y devuelve al cliente un mensaje JSON genérico sanitizado. |
