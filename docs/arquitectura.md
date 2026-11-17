# Arquitectura del Sistema — VÉRTICE Motors

## 1. Principios rectores

1. **Separación estricta de responsabilidades**: la interfaz pública, el portal de cuenta de compradores/vendedores y la consola administrativa (`/panel-admin`) consumen contratos REST explícitos donde toda regla de autorización, transición de estado y validación ocurre en el servidor.
2. **Configurabilidad persistente sin tocar código**: las 14 áreas administrativas se almacenan en base de datos con soporte de borrador, vista previa autenticada, publicación versionada, caché invalidada por señal de versión y reversión controlada.
3. **Aislamiento jurídico y de permisos**: los contenidos legales públicos (`apps.cms`) están físicamente separados en modelos, serializadores, permisos y endpoints respecto al aviso interno para administradores (`apps.legal_internal`).

## 2. Estructura modular del Backend (`backend/`)

- `vertice_config/`: configuración central Django, cabeceras de seguridad HTTP (`SecurityHeadersMiddleware`), manejador unificado de excepciones sin trazas internas (`exceptions.py`), sondas operativas (`/api/v1/health/` y `/api/v1/health/ready/` con comprobación en vivo de base de datos y caché) y endpoints dinámicos `/robots.txt` y `/sitemap.xml` sincronizados con la configuración SEO publicada.
- `apps/audit/`: bitácora inmutable `AuditLog` con sanitización recursiva de campos sensibles, **cadena criptográfica SHA-256 a prueba de manipulaciones** (`prev_hash` + `entry_hash`, verificable bajo demanda mediante `verify_audit_chain_integrity()`) y motor de **idempotencia transaccional HTTP** (`IdempotencyRecord` + `X-Idempotency-Key` con rechazo `409 Conflict` ante colisión de payload).
- `apps/accounts/`:
  - Modelo `User` con identificador público UUID (`public_id`), Argon2id como algoritmo primario de contraseñas, estado de cuenta (`active`, `suspended`, `deleted`), modalidad de vendedor (`private` o `professional`), MFA TOTP (`pyotp`), **códigos MFA de respaldo de un solo uso** (`MfaBackupCode` Argon2id) y endpoint de **portabilidad RGPD Art. 15/20** (`/api/v1/auth/gdpr/export/` con reautenticación obligatoria).
  - Modelo `RoleDefinition` con jerarquía numérica y matriz de permisos granulares, permitiendo tanto los 5 roles base como la creación de roles personalizados acotados.
  - Modelo `UserSession` vinculado a la sesión HTTP para listar dispositivos activos y revocar sesiones de inmediato (`ActiveSessionEnforcementMiddleware`).
- `apps/platform_config/`:
  - `PlatformConfigState` mantiene simultáneamente `published_config`, `draft_config` y `published_version`, exponiendo un motor de comparación estructural (`compute_config_diff`) y negociación HTTP condicional `ETag` / `304 Not Modified`.
  - `PlatformConfigVersion` conserva instantáneas completas inmutables por cada publicación o reversión.
  - `validators.py` ejecuta validaciones de esquema, cálculo matemático de luminancia relativa WCAG 2.2 AA para colores personalizados, bloqueo de HTML/JavaScript/URLs `javascript:`, tipos autonómicos de ITP y coherencia de dependencias entre módulos (`feature_flags`).
- `apps/catalog/`:
  - `VehicleCategory`, `Brand`, `VehicleModel` y `DynamicAttributeDefinition` permiten incorporar categorías (p. ej., furgonetas, clásicos, quads), marcas y campos técnicos específicos (`number`, `text`, `boolean`, `select`) sin migraciones de base de datos.
  - `VehicleListing` implementa máquina de estados explícita, índices compuestos de lectura, agregaciones de facetas en una única consulta SQL (`?include_facets=1`), trazabilidad histórica de precios (`ListingPriceHistory`), citas previas y pruebas dinámicas con bloqueo anti-solapamiento (`ViewingAppointment`), reportes antifraude con **cuarentena preventiva automática** al alcanzar el umbral configurado (`ListingAbuseReport`), importación/exportación masiva CSV para profesionales con neutralización de fórmulas (`=`, `+`, `-`, `@`) y consultas bidireccionales (`SellerContactRequest`).
- `apps/notifications/`:
  - `SavedSearchAlert` (alertas de búsqueda guardadas por compradores con evaluación automática al aprobar anuncios o bajar precios), `InAppNotification` (centro de notificaciones en aplicación) y `OutboxEvent` (patrón **Transactional Outbox** procesado por el comando `python manage.py process_outbox` con reintentos exponenciales, dead-letter queue y entrega opcional de webhooks firmados `HMAC-SHA256` con validación anti-SSRF).
- `apps/cms/`: páginas informativas y legales públicas del operador (`PublicPage`) y preguntas frecuentes (`FaqItem`).
- `apps/legal_internal/`: entidad independiente `DeveloperLiabilityNotice` e historial `DeveloperLiabilityNoticeVersion`, protegidos en servidor mediante `legal_internal.view_developer_liability_notice` y `legal_internal.edit_developer_liability_notice`.

### 3.1 Compilación y entrega crítica (`frontend/vite-plugins/`)

- `vite-plugins/criticalPreloads.ts`: plugin de compilación que inyecta en `dist/index.html` la precarga de la fotografía de cabecera (con `imagesrcset`/`imagesizes`, `type="image/webp"` y `fetchpriority="high"`) y de las dos tipografías del primer pintado (Sora 700 y Manrope 400, siempre con `crossorigin`). Los nombres con hash de las fuentes se toman del paquete emitido, de modo que coinciden exactamente con los que referencia la hoja de estilos y no se descarga ningún fichero dos veces; si una fuente no se emitió, simplemente no se precarga. Se limita a una imagen y dos fuentes (sin competir por ancho de banda) e ignora `importance` y `fetchpriority="auto"`. Configurable con `VITE_HERO_IMAGE_BASE` y `VITE_CRITICAL_PRELOADS=off` (ver `docs/despliegue.md`).

## 3. Estructura modular del Frontend (`frontend/src/`)

- `api/client.ts`: cliente HTTP con credenciales `same-origin` y cabecera `X-CSRFToken`; cero persistencia de tokens en `localStorage` o `sessionStorage`.
- `context/`:
  - `PlatformContext.tsx`: hidratación de tokens CSS (`--vm-*`), tipografías, modo oscuro/claro, formato regional (`Intl.NumberFormat`), comprobación de módulos activos y conmutación de vista previa administrativa (`?preview=1`).
  - `utils/viewTransitions.ts`: transición de vista entre la fotografía de la tarjeta y la de la ficha (`view-transition-name` compartido), con mejora progresiva, respeto de `prefers-reduced-motion`, marca única de origen y enrutado de foco al titular de la ficha.
  - `utils/publicConfigCache.ts` + `config/publicDefaults.json`: estado inicial del primer pintado. El JSON se genera con `python scripts/export_public_defaults.py` a partir de `apps/platform_config/defaults.py` (única fuente de verdad) y una prueba de backend (`tests/test_tier77_public_default_single_source.py`) falla si se desfasa; así la portada nunca repinta textos, tipografías ni secciones al llegar la API. La última configuración **publicada** se recuerda en `localStorage` (`vm.public-config.v1`) para las siguientes visitas; las vistas previas del panel (`isPreview`) nunca se persisten y tampoco se guarda ningún token.
  - `AuthContext.tsx`: estado de sesión, verificación MFA y comprobación declarativa de permisos para ocultar controles no autorizados en la interfaz (respaldada siempre por validación real en API).
  - `CompareContext.tsx`: bandeja de comparación técnica de vehículos en memoria.
- `pages/`: vistas separadas para Inicio (`HomePage`), Catálogo (`CatalogPage`), Detalle (`VehicleDetailPage`), Comparador (`ComparePage`), Páginas Públicas (`PublicContentPage`), Autenticación/MFA (`AuthPage`), Portal de Usuario/Vendedor (`AccountPortalPage`) y Consola de Administración (`pages/admin/*`).
