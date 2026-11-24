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

### 2.1 Entrega comprimida y coste por lectura (`vertice_config/compression.py`)

- `JsonResponseCompressionMiddleware` ocupa la primera posición de `MIDDLEWARE` (por tanto es la última en ver la respuesta) y comprime en el propio proceso de Django toda respuesta `application/json` de 200/203 con cuerpo `>= 1 kB`: **portada curada 59 895 B → 5 633 B, listado 19 042 B → 3 712 B, metadatos 5 623 B → 1 342 B, configuración pública 6 677 B → 2 905 B**. La mejora no depende de que el proxy inverso del cliente tenga gzip activado.
- Nunca recomprime lo que ya está codificado (`Content-Encoding` presente) ni el sobre del canal cifrado (`X-Vertice-Encrypted: 1`), que ya viaja deflatado dentro del `AES-256-GCM`. Añade `Vary: Accept-Encoding` **también** a la variante sin comprimir, para que ninguna caché compartida mezcle ambas representaciones.
- El `ETag` se degrada a validador débil (`W/"…"`) al comprimir: sigue siendo el `SHA-256` del JSON real. El perímetro compara `If-None-Match` con comparación débil (RFC 9110 §13.1.2), de modo que el `304` funciona con y sin compresión.
- `get_or_bootstrap_state()` resuelve estado e historial de versiones con **una sola consulta** (antes dos en cada lectura en frío); el alta de una instalación nueva conserva su coste mínimo.
- `/catalog/home-curated/` serializa cada vehículo **una sola vez** aunque aparezca en varias colecciones (16 serializaciones para 16 vehículos reales, frente a 35 apariciones): el JSON servido es byte a byte idéntico, pero el tiempo de CPU en frío baja de 33,9 ms a 28,3 ms de mediana.

### 2.2 Sobre cifrado binario (`bin-v1`) del canal AES-256-GCM

El sobre JSON del canal transporta el cifrado en base64, lo que añade un 33 % de bytes sobre un contenido que ya va comprimido. La nueva representación **opcional** (cabecera de petición `X-Vertice-Accept-Binary: 1`) envía el cifrado tal cual:

- `Content-Type: application/octet-stream`, cuerpo = bytes de `AESGCM.encrypt(...)` (incluye la etiqueta de 128 bits).
- `X-Vertice-Sealed-Format: bin-v1`, `X-Vertice-Sealed-IV` (base64 de 12 B), `X-Vertice-Sealed-Ts`, `X-Vertice-Sealed-Encoding: deflate` cuando se comprimió antes de cifrar.
- Mismo algoritmo, misma clave derivada (HKDF-SHA256 sobre ECDH P-256) y **mismo AAD** (`RESP:estado:ruta:marca temporal:id`): manipular el IV o la marca temporal invalida la etiqueta; la ventana anti-replay de 120 s y la correlación por petición se comprueban en el mismo punto único (`decryptSealedPayload`) para ambas representaciones.
- `X-Vertice-Content-SHA256` cubre el cuerpo que viaja (el sobre cifrado), también en modo binario.

Medido con sesión administrativa real (JSON claro → gzip → sobre JSON → sobre binario): portada curada 61 258 → 5 682 → 7 305 → **5 415 B**; cola de moderación 43 843 → 7 024 → 9 277 → **6 894 B**; listado 19 512 → 3 745 → 5 005 → **3 689 B**; `/auth/me/` 1 279 → 689 → 997 → **686 B**. El sobre binario es un **25,7–31,2 % menor** que el JSON y queda a la par (o por debajo) del gzip en claro, porque comprime con DEFLATE nivel 6. Quien no anuncia la capacidad sigue recibiendo exactamente el sobre JSON de siempre, y el cliente degrada solo si no dispone de `DecompressionStream`.

### 3.0 Reparto de paquetes y presupuesto del arranque (`vite.config.ts`)

- Solo React y el enrutador se agrupan en `vendor-react` (paquete con caché de un año que se reutiliza entre versiones). Los iconos de `lucide-react` **no** se fuerzan a un paquete común: al agruparlos, la portada descargaba también los iconos de las pantallas privadas de administración antes de pintar. Ahora cada pantalla paga los suyos y solo se comparte el soporte `createLucideIcon`: **arranque 382.275 B → 372.579 B sin comprimir y 117.164 B → 113.948 B comprimidos** (−3,2 kB gzip en la ruta crítica), a cambio de 4,6 kB repartidos entre fragmentos que se cargan bajo demanda y se cachean un año.
- `src/test/tier79.boot_budget.test.ts` fija el conjunto crítico (documento, hoja de estilos y los paquetes que el HTML precarga): máx. 6 `modulepreload`, ≤ 400.000 B sin comprimir y ≤ 120.000 B comprimidos, ausencia de un paquete monolítico de iconos y presencia del trazado de un icono exclusivo de administración **solo** en su fragmento. La prueba se verificó reintroduciendo el reparto antiguo: falla como debe.
- `nginx.conf`: `/media/` (fotografías del escaparate servidas por la web) responde con `Cache-Control: public, max-age=604800`, mientras `/media/uploads/` sigue yendo al backend sin caché de proxy. `/assets/` mantiene un año `immutable` y `/index.html` sigue sin caché.

### 3.0.1 Aislamiento de la rejilla del catálogo (INP)

Escribir en el buscador del catálogo actualizaba el estado del formulario en cada pulsación y, con él, se re-renderizaba toda la página: **12 resultados × 9 renders = 108 renders de tarjeta** medidos con 7 pulsaciones, cada uno recalculando imagen principal, termómetro de precio y estilos en línea.

- `CatalogResults` (en `src/pages/CatalogPage.tsx`) es un componente `React.memo` que contiene la rejilla, los esqueletos de carga, el estado vacío y la paginación. Al escribir, el padre se repinta pero la rejilla **no se toca** (0 renders medidos durante el tecleo).
- `handleToggleFavorite`, `resetAllFilters` y `handleChangePage` son `useCallback` con identidad estable (`location` se lee por referencia para no recrearlas al cambiar la URL). Sin eso, `React.memo` de `VehicleCard` no servía de nada.
- Solo se vuelve a pintar con resultados nuevos del servidor: 24 renders por recarga (una pasada de carga + una con la respuesta) frente a 108 por tecleo, y una prueba lo fija (`src/test/tier79.catalog_interaction_cost.test.tsx`), incluida la comprobación de que la rejilla **sí** se actualiza cuando cambian los datos.
- `content-visibility: auto` de las tarjetas (Tier 78) aporta además contención de layout y pintado: una mutación dentro de una tarjeta no obliga a recalcular el resto de la página.

## 3. Estructura modular del Frontend (`frontend/src/`)

- `api/client.ts`: cliente HTTP con credenciales `same-origin` y cabecera `X-CSRFToken`; cero persistencia de tokens en `localStorage` o `sessionStorage`.
- `context/`:
  - `PlatformContext.tsx`: hidratación de tokens CSS (`--vm-*`), tipografías, modo oscuro/claro, formato regional (`Intl.NumberFormat`), comprobación de módulos activos y conmutación de vista previa administrativa (`?preview=1`).
  - `utils/viewTransitions.ts`: transición de vista entre la fotografía de la tarjeta y la de la ficha (`view-transition-name` compartido), con mejora progresiva, respeto de `prefers-reduced-motion`, marca única de origen y enrutado de foco al titular de la ficha.
  - `utils/publicConfigCache.ts` + `config/publicDefaults.json`: estado inicial del primer pintado. El JSON se genera con `python scripts/export_public_defaults.py` a partir de `apps/platform_config/defaults.py` (única fuente de verdad) y una prueba de backend (`tests/test_tier77_public_default_single_source.py`) falla si se desfasa; así la portada nunca repinta textos, tipografías ni secciones al llegar la API. La última configuración **publicada** se recuerda en `localStorage` (`vm.public-config.v1`) para las siguientes visitas; las vistas previas del panel (`isPreview`) nunca se persisten y tampoco se guarda ningún token.
  - `AuthContext.tsx`: estado de sesión, verificación MFA y comprobación declarativa de permisos para ocultar controles no autorizados en la interfaz (respaldada siempre por validación real en API).
  - `CompareContext.tsx`: bandeja de comparación técnica de vehículos en memoria.
- `pages/`: vistas separadas para Inicio (`HomePage`), Catálogo (`CatalogPage`), Detalle (`VehicleDetailPage`), Comparador (`ComparePage`), Páginas Públicas (`PublicContentPage`), Autenticación/MFA (`AuthPage`), Portal de Usuario/Vendedor (`AccountPortalPage`) y Consola de Administración (`pages/admin/*`).
