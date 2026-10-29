# Especificación de API REST v1 — VÉRTICE Motors

Prefijo base: `/api/v1/` · Formato: `application/json` (salvo subida binaria `multipart/form-data`).

## 1. Protocolo de sesión, CSRF y errores

- **Obtención de estado y token CSRF**: `GET /api/v1/auth/me/` establece la cookie `vertice_csrf` y devuelve `csrfToken`, estado `authenticated`, `mfaSatisfied` y perfil/permisos vigentes.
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
| `GET /api/v1/health/` | Comprobación de disponibilidad para balanceadores y Docker healthcheck. |
| `GET /api/v1/config/public/` | Devuelve las secciones públicas publicadas (`visual_identity`, `homepage`, `content_pages`, `forms_flows`, `feature_flags`, `seo`, `regional`, `operational_public`). Si se invoca con `?preview=1` por un administrador con `config.view_admin` y MFA activo, entrega el borrador en curso. |
| `GET /api/v1/catalog/metadata/` | Categorías activas, marcas, modelos y definiciones de atributos dinámicos. |
| `GET /api/v1/catalog/listings/` | Búsqueda paginada y filtrable (`q`, `category`, `brand`, `fuel_type`, `transmission`, `seller_type`, `province`, `min_price`, `max_price`, `min_year`, `max_mileage`, `featured`, `include_sold`, `ordering`, `page`). |
| `GET /api/v1/catalog/listings/<slug>/` | Ficha técnica completa, galería fotográfica, etiquetas comerciales, atributos dinámicos y estado de disponibilidad. |
| `POST /api/v1/catalog/listings/<slug>/contact/` | Envía consulta al vendedor sobre un vehículo publicado (sujeto a límite de tasa `contact_seller`). |
| `GET /api/v1/cms/pages/<slug>/` | Contenido de página pública del operador (`sobre-nosotros`, `garantia-y-certificacion`, `aviso-legal-operador`, `privacidad`). |
| `GET /api/v1/cms/faqs/` | Listado ordenado de preguntas frecuentes visibles. |
| `GET /robots.txt` · `GET /sitemap.xml` | Reglas de rastreo y mapa XML sincronizados con la configuración SEO publicada (excluyendo siempre rutas de cuenta, administración y avisos internos). |

## 3. Endpoints de cuenta, comprador y vendedor

| Método y ruta | Permiso / Requisito | Descripción |
| :--- | :--- | :--- |
| `POST /api/v1/auth/register/` | Público (`user_registration` activo) | Registro validado de cuenta `buyer` o `seller` (límite `auth_register`). |
| `POST /api/v1/auth/login/` | Público | Inicio de sesión; indica `mfaRequired: true` cuando el rol exige segundo factor (límite `auth_login`). |
| `POST /api/v1/auth/mfa/verify/` | Sesión pre-MFA | Verifica código TOTP de 6 dígitos y eleva la sesión a MFA verificada (límite `auth_mfa`). |
| `POST /api/v1/auth/reauthenticate/` | Autenticado | Confirma contraseña (+ TOTP si aplica) para abrir ventana temporal de operaciones críticas. |
| `POST /api/v1/auth/logout/` | Autenticado | Revoca la sesión actual y destruye la cookie de sesión. |
| `PATCH /api/v1/auth/profile/` | Autenticado | Actualiza nombre, teléfono, ciudad, nombre comercial y preferencia de comunicaciones. |
| `GET /api/v1/auth/sessions/` | Autenticado | Lista sesiones activas del propio usuario. |
| `POST /api/v1/auth/sessions/<token>/revoke/` | Autenticado | Revoca de inmediato una sesión concreta del usuario. |
| `POST /api/v1/auth/sessions/revoke-others/` | Autenticado | Cierra todas las sesiones del usuario salvo la actual. |
| `POST /api/v1/auth/account/delete/` | Autenticado + Reautenticación | Baja lógica auditada, anonimización de credenciales, retirada de anuncios y revocación total de sesiones. |
| `GET/POST /api/v1/favorites/` · `DELETE /api/v1/favorites/<public_id>/` | `marketplace.favorite_listings` | Gestión de vehículos favoritos del usuario. |
| `GET/POST /api/v1/seller/listings/` | `listings.create_own` | Listado de inventario propio del vendedor y alta de nuevos anuncios. |
| `GET/PATCH /api/v1/seller/listings/<public_id>/` | Propietario o moderador | Edición controlada de anuncio propio. |
| `POST /api/v1/seller/listings/<public_id>/transition/` | Según acción | Transiciones `submit_review`, `pause`, `resume`, `mark_sold`, `withdraw`, `approve`, `reject`. |
| `POST /api/v1/seller/listings/<public_id>/images/` | Propietario + `upload_media` | Subida binaria verificada y recodificada con Pillow. |
| `GET /api/v1/seller/inquiries/` | Autenticado | Bandeja de consultas recibidas por el vendedor. |

## 4. Endpoints de administración y gobierno

| Método y ruta | Permiso requerido (+ MFA) | Descripción |
| :--- | :--- | :--- |
| `GET /api/v1/admin/config/` | `config.view_admin` | Estado publicado, borrador en curso, metadatos de secciones autorizadas e historial de versiones. |
| `PATCH /api/v1/admin/config/sections/<key>/` | Permiso específico de la sección | Valida y guarda cambios en borrador sobre una de las 14 áreas. |
| `POST /api/v1/admin/config/publish/` | `config.publish` + Reautenticación | Publica el borrador actual generando nueva versión inmutable e invalidando caché. |
| `POST /api/v1/admin/config/discard/` | `config.view_admin` | Descarta cambios no publicados restaurando el borrador al estado vigente. |
| `POST /api/v1/admin/config/rollback/<ver>/` | `config.publish` + Reautenticación | Restaura una instantánea histórica previa como nueva versión publicada auditada. |
| `GET /api/v1/admin/moderation/listings/` | `moderation.review_listings` | Cola de moderación y contadores por estado. |
| `PATCH /api/v1/admin/moderation/listings/<id>/feature/` | `moderation.feature_listings` | Destaca o retira destacado de un vehículo. |
| `POST /api/v1/admin/catalog/{categories,brands,attributes}/` | `catalog.manage_schema` | Extensión en caliente del esquema del catálogo sin migraciones. |
| `GET/POST /api/v1/admin/cms/{pages,faqs}/` | `cms.manage_content` | Administración de páginas públicas y FAQs. |
| `GET /api/v1/admin/users/` · `PATCH /api/v1/admin/users/<id>/` | `users.view_directory` / `users.manage_accounts` | Directorio y suspensión/cambio de rol (con reautenticación). |
| `GET/POST /api/v1/admin/roles/` | `users.view_directory` / `users.manage_roles` | Consulta de roles y alta de roles personalizados. |
| `GET /api/v1/admin/audit-logs/` | `audit.view_logs` | Consulta de eventos de auditoría sanitizados. |
| `GET/PUT /api/v1/admin/internal-legal-notice/` | `legal_internal.view_developer_liability_notice` / `edit_developer_liability_notice` | Lectura y actualización versionada del aviso interno reservado exclusivamente a administración autorizada. |
