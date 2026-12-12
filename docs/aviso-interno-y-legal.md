# Arquitectura Legal Pública vs. Aviso Interno para Administradores

Este documento detalla la separación técnica, funcional y de control de acceso implementada entre la documentación legal pública del marketplace y la nota interna reservada a administradores autorizados.

---

## 1. Separación arquitectónica estricta

| Dimensión | Páginas legales públicas del operador | Aviso interno de uso y responsabilidad |
| :--- | :--- | :--- |
| **Aplicación Django** | `apps.cms` (`PublicPage`) | `apps.legal_internal` (`InternalLegalNotice` + `InternalLegalNoticeVersion`) |
| **Audiencia destinataria** | Visitantes y cuentas de usuario del portal | **Exclusivamente** cuentas administrativas con permiso explícito `legal_internal.view_developer_liability_notice` y, si tienen el segundo factor activo, MFA verificado |
| **Rutas API** | `GET /api/v1/cms/pages/<slug>/` | `GET / PUT /api/v1/admin/internal-legal-notice/` |
| **Presencia en Frontend** | Enlaces visibles en pie de página (`/p/sobre-nosotros`, `/p/aviso-legal-operador`, `/p/privacidad`) | Pestaña administrativa `/panel-admin?tab=internal_notice` oculta si el usuario carece del permiso; **cero texto incrustado en el código fuente o bundle JS** |
| **Indexación SEO** | Incluida controladamente en `/sitemap.xml` según configuración SEO | **Excluida radicalmente** de `/api/v1/config/public/`, `/sitemap.xml`, `/robots.txt` (`Disallow: /panel-admin`), metadatos HTML y correos |

---

## 2. Controles de seguridad sobre el Aviso Interno

1. **Verificación obligatoria en servidor en cada solicitud**:
   - `InternalLegalNoticeAdminView.get` comprueba sesión activa, el permiso explícito `legal_internal.view_developer_liability_notice` y, cuando la cuenta tiene el segundo factor activo, la verificación TOTP en curso.
   - Los intentos de lectura sin dicho permiso (incluidos visitantes anónimos, compradores, vendedores, moderadores y administradores ordinarios sin habilitación expresa) reciben `HTTP 403 Forbidden` y quedan registrados en `AuditEvent` (`domain="legal_internal"`, `outcome="denied"`).
2. **Edición versionada e inmutable con reautenticación**:
   - Cualquier actualización (`PUT`) exige el permiso `legal_internal.edit_developer_liability_notice`, motivo de cambio (`change_reason`) y reautenticación reciente (`step-up`).
   - Cada modificación incrementa `current_version`, crea un registro histórico inmutable en `InternalLegalNoticeVersion` (autor, sello temporal UTC, título, cuerpo y motivo) y genera traza de auditoría.
3. **Verificación automatizada en CI**:
   - `backend/tests/test_security_and_marketplace.py` verifica que el endpoint rechaza a todos los roles no autorizados, que no existe fuga en endpoints públicos/SEO y que el versionado registra cambios correctamente.
   - `.github/workflows/ci-secops.yml` inspecciona `frontend/src` y `frontend/dist` tras `npm run build` para garantizar que el texto interno jamás se empaqueta en activos estáticos del navegador.

---

## 3. Advertencia de revisión jurídica previa a explotación real

Tanto el texto inicial del aviso interno como las plantillas legales públicas del operador constituyen **borradores técnicos y organizativos iniciales**. Antes del lanzamiento comercial con usuarios reales o firma contractual de cesión/explotación:

- El cliente operador debe completar sus datos mercantiles, registrales, fiscales y de protección de datos (RGPD / LOPDGDD / LSSI-CE) con asesoramiento jurídico colegiado en las jurisdicciones donde opere.
- La delimitación definitiva de responsabilidades entre desarrollador original y entidad explotadora debe plasmarse formalmente en el contrato mercantil de entrega/licencia revisado por especialistas legales.
