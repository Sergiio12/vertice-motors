# Especificación de API REST v1 — VÉRTICE Motors

Prefijo base: `/api/v1/` · Formato: `application/json` (salvo subida binaria `multipart/form-data`).

## 1. Protocolo de sesión, CSRF y errores

- **Obtención de estado y token CSRF**: `GET /api/v1/auth/me/` establece la cookie `vertice_csrf` y devuelve `csrfToken`, estado `authenticated`, `mfaSatisfied` y perfil/permisos vigentes.
- **Canal cifrado extremo a extremo (`ECDH P-256 + HKDF-SHA256 + AES-256-GCM`), Prueba de Posesión `X-Vertice-Request-MAC`, Correlación `X-Vertice-Request-Id` y Revocación Explícita**:
  - `POST /api/v1/security/channel/handshake/` intercambia claves públicas efímeras `SPKI P-256` y devuelve `channelId` + `serverPublicKeySpkiB64`. A partir del secreto compartido ECDH se derivan mediante `HKDF-SHA256` dos claves independientes en memoria volátil: `aesKey` (`info="vertice-api-channel-v1"`) y `macKey` (`info="vertice-api-request-mac-v1"`).
  - `POST /api/v1/security/channel/revoke/` destruye inmediatamente en caché del servidor el canal efímero vinculado al contexto del cliente (invocado automáticamente al cerrar sesión además de borrar la clave en RAM del navegador).
  - Cada petición sobre el canal (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, incluidas subidas `multipart/form-data`) adjunta `X-Vertice-Request-Id: vreq-...` y `X-Vertice-Request-MAC: {ts}.{hmac_sha256}`, demostrando posesión criptográfica del secreto ECDH y bloqueando repeticiones (`401 replay_detected`) o firmas falsificadas (`401 invalid_request_mac`).
  - Con `X-Vertice-Channel` y `X-Vertice-Encrypted: 1`, el cuerpo JSON viaja sellado en un sobre autenticado `{"v":1,"alg":"A256GCM","iv":"...","ts":...,"nonce":"...","ct":"..."}` con protección anti-replay (`401 replay_detected`). Con `X-Vertice-Accept-Encrypted: 1` y `X-Vertice-Request-Id: vreq-...`, el servidor cifra la respuesta JSON vinculando `AAD = RESP:{status}:{path}:{ts}:{req_id}`, devuelve `X-Vertice-Request-Id` y adjunta siempre `X-Vertice-Content-SHA256` (impidiendo criptográficamente la sustitución o reinyección cruzada de respuestas entre peticiones concurrentes).
- **Peticiones mutadoras**: todo `POST`, `PUT`, `PATCH` o `DELETE` debe enviar la cookie de sesión y la cabecera `X-CSRFToken: <valor>`.
- **Estructura uniforme de error**:
  ```json
  {
    "error": {
      "code": "validation_error | permission_denied | reauth_required | rate_limit_exceeded | internal_error",
      "message": "Descripción clara y segura para el usuario",
      "details": {}
    }
  }
  ```

## 2. Endpoints públicos y de SEO

| Método y ruta | Descripción |
| :--- | :--- |
| `GET /api/v1/health/` · `GET /api/v1/health/ready/` | Sondas de disponibilidad (*liveness*) y preparación profunda (*readiness*: base de datos + caché). |
| `POST /api/v1/security/channel/handshake/` · `POST /api/v1/security/channel/revoke/` | Negociación criptográfica efímera `ECDH P-256` para establecer canal simétrico `AES-256-GCM` en memoria y revocación inmediata en servidor al cerrar sesión. |
| `GET /api/v1/config/public/` | Devuelve las secciones públicas publicadas con soporte `ETag` / `If-None-Match` (`HTTP 304`). Con `?preview=1` por un administrador con `config.view_admin` y MFA activo, entrega el borrador en curso (`no-store`). |
| `GET /api/v1/catalog/metadata/` | Categorías activas, marcas, modelos y definiciones de atributos dinámicos. |
| `GET /api/v1/catalog/dealers/` · `GET /api/v1/catalog/dealers/<slug>/` | Directorio público de concesionarios activos con insignia `dealer_verified`, tasa de respuesta e inventario publicado del concesionario. |
| `GET /api/v1/catalog/listings/` | Búsqueda paginada y filtrable (`q`, `category`, `brand`, `fuel_type`, `transmission`, `province`, `min_price`, `max_price`, `min_year`, `max_mileage`, `featured`, `include_sold`, `include_facets=1`, `sort`, `page`). |
| `POST /api/v1/catalog/compare/` | Matriz comparativa procesada en servidor (`public_ids` o `slugs`) con destacados objetivos (`best_price_public_id`, `lowest_mileage_public_id`, `highest_power_public_id`, `newest_year_public_id`, `price_per_cv_eur`). |
| `POST /api/v1/catalog/affordability/` | Motor inverso 100 % backend de presupuesto familiar: a partir de cuota mensual máxima, entrada, plazo y comunidad autónoma calcula el precio máximo admisible del vehículo reservando ya ITP autonómico y tasa DGT. |
| `POST /api/v1/catalog/valuation-estimate/` | Tasador orientativo en servidor (`Decimal` + referencias publicadas comparables) con horquilla recomendada, distintivo ambiental DGT y titular comercial sugerido para vendedores. |
| `POST /api/v1/catalog/advisor/` | Asesor guiado en 3 pasos ejecutado 100 % en servidor para compradores sin conocimientos técnicos: convierte estilo de uso cotidiano, modalidad de pago (cuota mensual o contado) y acceso ZBE en un ranking puntuado (`match_score_pct`) con motivos en español llano (`match_reasons_es`). |
| `POST /api/v1/catalog/compare/` | Matriz comparativa ejecutiva 100 % en servidor con ganadores objetivos de precio, cuota mensual (`lowest_monthly_public_id`), gasto anual TCO a 15.000 km (`lowest_tco_public_id` + `annual_tco_eur`), kilometraje, potencia, año y veredicto en español llano (`verdict_es`). |
| `GET /api/v1/catalog/pulse/` | Pulso comercial verificado de portada calculado 100 % en servidor: inventario total publicado, unidades con distintivo DGT `0`/`ECO`, cuota mínima mensual disponible, concesionarios verificados, oportunidades recientes con rebaja de precio (`price_drop_highlights`) y resumen por categoría. |
| `GET /api/v1/catalog/listings/<slug>/` | Ficha técnica completa, galería fotográfica, evolución de precios (`price_history`), termómetro orientativo de mercado (`price_indicator`), `environmental_badge`, `monthly_from_eur`, `status_label`, `allowed_actions`, perfil resumido del vendedor/concesionario y estado de disponibilidad. |
| `GET /api/v1/catalog/listings/<slug>/similar/` | Recomendador 100 % en servidor de vehículos similares publicados por afinidad de categoría, marca, horquilla de precio y energía, devolviendo `affinity_reason_es` en español llano. |
| `POST /api/v1/catalog/listings/<slug>/quote/` | Motor 100 % backend de cálculo fiscal (`Decimal` ITP autonómico + tasa DGT) y simulación financiera con TAE anual exacta (Newton-Raphson) y cuota mensual. |
| `POST /api/v1/catalog/listings/<slug>/dossier/` | Genera en servidor la **Hoja Informativa de Compra Segura** combinando vehículo, distintivo ambiental DGT + ZBE, presupuesto llave en mano y lista de verificación legal/mecánica en 6 pasos. |
| `POST /api/v1/catalog/listings/<slug>/ownership-cost/` | Calcula 100 % en servidor el **Coste Anual de Uso y Mantenimiento (TCO)** (energía/combustible, impuesto municipal IVTM con bonificaciones DGT `0`/`ECO`, revisiones/neumáticos y calendario ITV RD 920/2017). |
| `POST /api/v1/catalog/listings/<slug>/trade-in-quote/` | Calcula 100 % en servidor la operación de **compra entregando vehículo actual como parte de pago** (horquilla de recepción, diferencia neta llave en mano y cuota/TAE sobre el saldo). |
| `POST /api/v1/catalog/listings/<slug>/contact/` | Envía consulta al vendedor sobre un vehículo publicado (soporta `X-Idempotency-Key` y límite de tasa `contact_seller`). |
| `POST /api/v1/catalog/listings/<slug>/appointments/` | Solicita cita previa, prueba dinámica o videollamada con bloqueo anti-solapamiento horario (`409 Conflict`) y soporte `X-Idempotency-Key`. |
| `POST /api/v1/catalog/listings/<slug>/report/` | Registra reporte antifraude ciudadano con protección anti-duplicados y cuarentena preventiva automática según umbral configurado. |
| `GET /api/v1/catalog/dealers/` · `GET /api/v1/catalog/dealers/<slug>/` | Red de concesionarios con resumen global (`summary`), portada, marcas e insignias de atención, y exposición individual con filtrado y ordenación 100 % en servidor (`?q=`, `?category=`, `?ordering=`). |
| `GET /api/v1/cms/pages/<slug>/` | Contenido de página pública del operador (`sobre-nosotros`, `garantia-y-certificacion`, `aviso-legal-operador`, `privacidad`) con bloques semánticos estructurados en servidor (`content_blocks`, `reading_time_label_es`). |
| `GET /api/v1/cms/faqs/` | Listado ordenado de preguntas frecuentes visibles. |
| `GET /robots.txt` · `GET /sitemap.xml` | Reglas de rastreo y mapa XML sincronizados con la configuración SEO publicada (excluyendo siempre rutas de cuenta, administración y avisos internos). |

## 3. Endpoints de cuenta, comprador y vendedor

| Método y ruta | Permiso / Requisito | Descripción |
| :--- | :--- | :--- |
| `POST /api/v1/auth/register/` | Público (`user_registration` activo) | Registro validado de cuenta `buyer` o `seller` (límite `auth_register`). |
| `POST /api/v1/auth/login/` | Público | Inicio de sesión; indica `mfaRequired: true` cuando el rol exige segundo factor (límite `auth_login`). |
| `POST /api/v1/auth/mfa/verify/` | Sesión pre-MFA | Verifica código TOTP de 6 dígitos o `backup_code` Argon2id de un solo uso y eleva la sesión a MFA verificada. |
| `GET /api/v1/auth/mfa/backup-codes/` · `POST /api/v1/auth/mfa/backup-codes/regenerate/` | Autenticado (+ Reautenticación para regenerar) | Consulta recuento restante o emite 8 nuevos códigos MFA de emergencia de un solo uso. |
| `POST /api/v1/auth/reauthenticate/` | Autenticado | Confirma contraseña (+ TOTP si aplica) para abrir ventana temporal de operaciones críticas. |
| `POST /api/v1/auth/logout/` | Autenticado | Revoca la sesión actual y destruye la cookie de sesión. |
| `PATCH /api/v1/auth/profile/` | Autenticado | Actualiza nombre, teléfono, ciudad, nombre comercial y preferencia de comunicaciones. |
| `GET /api/v1/auth/sessions/` | Autenticado | Lista sesiones activas del propio usuario. |
| `POST /api/v1/auth/sessions/<token>/revoke/` | Autenticado | Revoca de inmediato una sesión concreta del usuario. |
| `POST /api/v1/auth/sessions/revoke-others/` | Autenticado | Cierra todas las sesiones del usuario salvo la actual. |
| `POST /api/v1/auth/account/delete/` | Autenticado + Reautenticación | Baja lógica auditada, anonimización de credenciales, retirada de anuncios y revocación total de sesiones. |
| `GET /api/v1/auth/gdpr/export/` | Autenticado + Reautenticación | Archivo JSON estructurado de acceso y portabilidad RGPD (Art. 15 y 20), auditado y libre de secretos internos. |
| `POST /api/v1/catalog/smart-search/` | Público | Buscador 100 % Backend en lenguaje cotidiano español: interpreta categoría, marca, etiqueta DGT/motorización, cambio, provincia y presupuesto mensual o de contado, ejecutando la consulta SQL verificada. |
| `GET /api/v1/catalog/listings/<slug>/summary-sheet/` | Público | Generador 100 % Backend de ficha resumen en español llano (precio al contado, total orientativo llave en mano con ITP/IVA y DGT, cuota mensual orientativa, TCO anual y distintivo ambiental) lista para copiar o descargar en `.txt`. |
| `POST /api/v1/catalog/listings/<slug>/cash-vs-financing/` | Público | Comparador llave en mano 100 % Backend entre Pago al Contado y Financiación: calcula desembolso total exacto en ambos escenarios, sobrecoste financiero total, liquidez conservada el primer día y recomendación neutral en español llano. |
| `GET /api/v1/catalog/listings/<slug>/financing-scenarios/` | Público | Comparativa instantánea 100 % Backend de escenarios de financiación a `36`, `60` y `84` meses con cuota exacta `Decimal`, coste total del crédito y TAE oficial. |
| `GET /api/v1/catalog/listings/<slug>/inspection-guide/` | Público | Guía personalizada 100 % Backend de puntos mecánicos a revisar en persona y preguntas rápidas sugeridas en 1 clic según motorización, categoría, edad y kilometraje. |
| `GET /api/v1/catalog/listings/<slug>/available-slots/` | Público | Generador 100 % Backend de próximos tramos horarios libres reales en `Europe/Madrid`, excluyendo domingos y citas pendientes o confirmadas. |
| `GET /api/v1/inquiries/mine/` | Autenticado | Bandeja personal del comprador con las consultas enviadas y las respuestas descifradas de cada vendedor (`status_label` en español llano), estrictamente aislada por usuario. |
| `GET /api/v1/appointments/mine/` · `POST /api/v1/appointments/mine/<uuid>/cancel/` · `GET /api/v1/seller/appointments/` · `PATCH /api/v1/seller/appointments/<uuid>/` | Autenticado | Consulta y cancelación autoservicio de citas propias (liberando tramo horario y notificando al vendedor) y confirmación/gestión por el vendedor propietario. |
| `GET/POST /api/v1/favorites/` · `DELETE /api/v1/favorites/<public_id>/` | `marketplace.favorite_listings` | Gestión de vehículos favoritos del usuario. |
| `GET /api/v1/seller/dashboard-summary/` | Autenticado | Resumen comercial ejecutivo calculado 100 % en servidor para el vendedor: recuento por estado, valor total en escaparate, favoritos recibidos, consultas sin responder, citas pendientes y recomendaciones accionables (`action_tips_es`). |
| `GET /api/v1/seller/listings/<public_id>/quality-score/` | Propietario del anuncio (`404` para terceros) | Diagnóstico comercial 100 % Backend con nota `0-100`, nivel en español claro, puntos fuertes verificados y pasos concretos sugeridos para mejorar la conversión del anuncio. |
| `POST /api/v1/seller/listings/<public_id>/price-impact/` | Propietario del anuncio (`404` para terceros) | Simulador privado 100 % Backend del impacto de un cambio de precio: nueva etiqueta de mercado, nueva cuota orientativa para compradores y elegibilidad automática en oportunidades rebajadas de portada. |
| `GET/POST /api/v1/seller/listings/` | `listings.create_own` | Listado de inventario propio del vendedor y alta de nuevos anuncios. |
| `GET/PATCH /api/v1/seller/listings/<public_id>/` | Propietario o moderador | Edición controlada de anuncio propio. |
| `POST /api/v1/seller/listings/<public_id>/transition/` | Según acción | Transiciones `submit_review`, `pause`, `resume`, `mark_sold`, `withdraw`, `approve`, `reject`. |
| `POST /api/v1/seller/listings/<public_id>/images/` | Propietario + `upload_media` | Subida binaria verificada y recodificada con Pillow. |
| `GET /api/v1/seller/inquiries/` · `PATCH /api/v1/seller/inquiries/<pk>/` | Autenticado (propietario del anuncio) | Bandeja de consultas recibidas y respuesta bidireccional auditada (notifica al comprador y encola correo en Outbox). |
| `POST /api/v1/seller/listings/import-csv/` · `GET /api/v1/seller/listings/export-csv/` | `marketplace.create_listings` | Importación y exportación masiva CSV de inventario con protección contra inyección de fórmulas y control de cuota. |
| `GET/POST /api/v1/alerts/saved-searches/` · `DELETE /api/v1/alerts/saved-searches/<uuid>/` | Autenticado | Gestión de alertas de búsqueda guardadas con resumen en español (`criteria_summary_es`), coincidencias publicadas en tiempo real (`live_matches_count`) y enlace directo (`catalog_url`). |
| `GET /api/v1/notifications/` · `POST /api/v1/notifications/<uuid>/read/` · `POST /api/v1/notifications/read-all/` | Autenticado | Centro de notificaciones en aplicación y marcado individual o masivo de lectura. |

## 4. Endpoints de administración funcional (aislamiento técnico estricto)

Todos los endpoints bajo `/api/v1/admin/` aplican una **proyección estrictamente funcional**: nunca exponen parámetros de infraestructura (CDN, modos de almacenamiento, cachés, colas Outbox, webhooks, `robots`/JSON-LD internos, umbrales técnicos ni hashes SHA-256). La verificación criptográfica de la cadena de auditoría reside exclusivamente en el comando interno de servidor `python manage.py verify_audit_chain`.

| Método y ruta | Permiso requerido (+ MFA) | Descripción |
| :--- | :--- | :--- |
| `GET /api/v1/admin/config/` | `config.view_admin` | Estado publicado, borrador en curso e historial de versiones sobre las **12 áreas funcionales** (filtrando toda sección o clave técnica interna). |
| `GET /api/v1/admin/config/diff/` | `config.view_admin` | Comparación campo a campo entre el borrador en curso y la versión publicada vigente sobre claves exclusivamente funcionales. |
| `PATCH /api/v1/admin/config/sections/<key>/` | Permiso específico de la sección | Valida y guarda cambios en borrador sobre una de las 12 áreas comerciales; rechaza con `403 technical_section_locked` o `403 technical_parameter_locked` cualquier intento de alterar claves técnicas internas. |
| `POST /api/v1/admin/config/publish/` | `config.publish` + Reautenticación | Publica el borrador actual generando nueva versión inmutable e invalidando caché automáticamente en servidor. |
| `POST /api/v1/admin/config/discard/` | `config.view_admin` | Descarta cambios no publicados restaurando el borrador al estado vigente. |
| `POST /api/v1/admin/config/rollback/<ver>/` | `config.publish` + Reautenticación | Restaura una instantánea histórica previa preservando intactos los parámetros técnicos gobernados por el sistema. |
| `GET /api/v1/admin/moderation/listings/` | `moderation.review_listings` | Cola de revisión de anuncios con contadores por estado y señales comerciales calculadas en servidor (`photo_count`, `seller_badge_es`, `moderation_readiness_es`, `moderation_hints_es`). |
| `GET /api/v1/admin/moderation/reports/` · `PATCH /api/v1/admin/moderation/reports/<uuid>/` | `moderation.review_listings` | Avisos de usuarios sobre anuncios con etiquetas en español (`reason_label`, `status_label`) y resolución auditada. |
| `PATCH /api/v1/admin/moderation/listings/<id>/feature/` | `moderation.feature_listings` | Destaca o retira destacado de un vehículo en portada. |
| `POST /api/v1/admin/catalog/{categories,brands,attributes}/` | `catalog.manage_schema` | Alta funcional de categorías, marcas oficiales y características de fichas; el servidor autogenera y deduplica internamente todos los `slug` y `key` a partir del nombre comercial. |
| `GET/POST /api/v1/admin/cms/{pages,faqs}/` | `cms.manage_content` | Administración editorial de páginas informativas (con autogeneración de ruta en servidor) y preguntas frecuentes. |
| `GET /api/v1/admin/users/` · `PATCH /api/v1/admin/users/<id>/` | `users.view_directory` / `users.manage_accounts` | Directorio de cuentas y verificación de concesionario, suspensión o cambio de perfil (con reautenticación). |
| `GET/POST /api/v1/admin/roles/` | `users.view_directory` / `users.manage_roles` | Consulta de perfiles funcionales y alta de perfiles comerciales. |
| `GET /api/v1/admin/analytics/overview/` | `config.view_admin` | Resumen comercial de inventario, valor del stock publicado, consultas atendidas, citas, alertas y concesionarios verificados (sin métricas de infraestructura). |
| `GET /api/v1/admin/audit-logs/` | `audit.view_logs` | Historial funcional de actividad administrativa traducido a español (`domain_label`, `action_label`, `actor_role_label`, `outcome_label`), sin exponer hashes SHA-256 ni metadatos internos. |
| `GET/PUT /api/v1/admin/internal-legal-notice/` | `legal_internal.view_developer_liability_notice` / `edit_developer_liability_notice` | Lectura y actualización versionada del aviso interno reservado exclusivamente a administración autorizada. |
