# Arquitectura del Sistema — VÉRTICE Motors

## 1. Principios rectores

1. **Separación estricta de responsabilidades**: la interfaz pública, el portal de cuenta de compradores/vendedores y la consola administrativa (`/panel-admin`) consumen contratos REST explícitos donde toda regla de autorización, transición de estado y validación ocurre en el servidor.
2. **Configurabilidad persistente sin tocar código**: las 14 áreas administrativas se almacenan en base de datos con soporte de borrador, vista previa autenticada, publicación versionada, caché invalidada por señal de versión y reversión controlada.
3. **Aislamiento jurídico y de permisos**: los contenidos legales públicos (`apps.cms`) están físicamente separados en modelos, serializadores, permisos y endpoints respecto al aviso interno para administradores (`apps.legal_internal`).

## 2. Estructura modular del Backend (`backend/`)

- `vertice_config/`: configuración central Django, cabeceras de seguridad HTTP (`SecurityHeadersMiddleware`), manejador unificado de excepciones sin trazas internas (`exceptions.py`), endpoints dinámicos `/robots.txt` y `/sitemap.xml` sincronizados con la configuración SEO publicada.
- `apps/audit/`: bitácora inmutable `AuditEvent` con sanitización recursiva de campos sensibles (`password`, `secret`, `token`, `cookie`, `mfa`).
- `apps/accounts/`:
  - Modelo `User` con identificador público UUID (`public_id`), Argon2id como algoritmo primario de contraseñas, estado de cuenta (`active`, `suspended`, `deleted`), verificación de correo y MFA TOTP (`pyotp`).
  - Modelo `Role` con jerarquía numérica y matriz de permisos granulares, permitiendo tanto los 5 roles base como la creación de roles personalizados acotados.
  - Modelo `UserSession` vinculado a la sesión HTTP para listar dispositivos activos y revocar sesiones de inmediato (`ActiveSessionEnforcementMiddleware`).
- `apps/platform_config/`:
  - `PlatformConfigState` mantiene simultáneamente `published_data`, `draft_data` y `published_version`.
  - `PlatformConfigVersion` conserva instantáneas completas inmutables por cada publicación o reversión.
  - `validators.py` ejecuta validaciones de esquema, cálculo matemático de luminancia relativa WCAG 2.2 AA para colores personalizados, bloqueo de HTML/JavaScript/URLs `javascript:` y coherencia de dependencias entre módulos (`feature_flags`).
- `apps/catalog/`:
  - `VehicleCategory`, `Brand`, `VehicleModel` y `DynamicAttributeDefinition` permiten incorporar categorías (p. ej., furgonetas, clásicos, quads), marcas y campos técnicos específicos (`number`, `text`, `boolean`, `select`) sin migraciones de base de datos.
  - `VehicleListing` implementa máquina de estados explícita (`draft`, `pending_moderation`, `published`, `paused`, `sold`, `rejected`, `withdrawn`), control de propiedad a nivel de objeto, subida validada y recodificada de imágenes (`VehicleImage`), favoritos (`Favorite`) y solicitudes de contacto (`SellerInquiry`).
- `apps/cms/`: páginas informativas y legales públicas del operador (`PublicPage`) y preguntas frecuentes (`FaqItem`).
- `apps/legal_internal/`: entidad independiente `InternalLegalNotice` e historial `InternalLegalNoticeVersion`, protegidos en servidor mediante `legal_internal.view_developer_liability_notice` y `legal_internal.edit_developer_liability_notice`.

## 3. Estructura modular del Frontend (`frontend/src/`)

- `api/client.ts`: cliente HTTP con credenciales `same-origin` y cabecera `X-CSRFToken`; cero persistencia de tokens en `localStorage` o `sessionStorage`.
- `context/`:
  - `PlatformContext.tsx`: hidratación de tokens CSS (`--vm-*`), tipografías, modo oscuro/claro, formato regional (`Intl.NumberFormat`), comprobación de módulos activos y conmutación de vista previa administrativa (`?preview=1`).
  - `AuthContext.tsx`: estado de sesión, verificación MFA y comprobación declarativa de permisos para ocultar controles no autorizados en la interfaz (respaldada siempre por validación real en API).
  - `CompareContext.tsx`: bandeja de comparación técnica de vehículos en memoria.
- `pages/`: vistas separadas para Inicio (`HomePage`), Catálogo (`CatalogPage`), Detalle (`VehicleDetailPage`), Comparador (`ComparePage`), Páginas Públicas (`PublicContentPage`), Autenticación/MFA (`AuthPage`), Portal de Usuario/Vendedor (`AccountPortalPage`) y Consola de Administración (`pages/admin/*`).
