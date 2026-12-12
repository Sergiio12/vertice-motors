# Modelo de roles y permisos — VÉRTICE Motors

## 1. Dos roles únicos

| Rol (`slug`) | Nivel jerárquico | Alcance |
| :--- | :---: | :--- |
| `user` (*Usuario*) | `10` | Consulta el catálogo publicado, guarda favoritos, comparar vehículos, envía consultas y citas, y **solicita** la publicación de sus coches o motos. Todo cambio editorial o reenvío tras un rechazo vuelve a revisión administrativa. |
| `admin` (*Administrador*) | `100` | Gestión integral: moderación y aprobación de solicitudes, cuentas y sanciones, catálogo, CMS, configuración, auditoría, seguridad y aviso interno. |

No existen roles personalizados ni jerarquías adicionales. El registro público crea siempre cuentas con rol `user`; cualquier intento de enviar `role_slug`, `custom_permissions` o privilegios desde el perfil es rechazado en servidor. Una cuenta cuya base de datos contenga un slug heredado (`buyer`, `seller`, `moderator`, `superadmin`) se normaliza a `user` o `admin` según corresponda.

## 2. Flujo de aprobación del usuario

1. El usuario autenticado envía una **solicitud de publicación** (`POST /api/v1/seller/listings/`). El servidor la crea siempre en estado `pending_moderation`; nunca se publica por una decisión del cliente.
2. El administrador revisa la cola de moderación y aprueba, rechaza o retira la solicitud (`moderation.review_listings`). Solo la aprobación administrativa la pasa a `published`.
3. Si el usuario edita campos editoriales de un anuncio ya publicado, vuelve a `pending_moderation` antes de mostrarse de nuevo.
4. Consultas, citas, favoritos y comparador no requieren aprobación administrativa: son interacciones del usuario con contenido ya publicado.
5. Cualquier acceso a datos de terceros, moderación, configuración o administración está bloqueado en servidor aunque la interfaz oculte el control.

## 3. Catálogo de permisos verificables

| Código | Uso | `user` | `admin` |
| :--- | :--- | :---: | :---: |
| `marketplace.favorite_listings` | Guardar anuncios favoritos | Sí | Sí |
| `marketplace.create_listings` | Enviar solicitudes de publicación | Sí | Sí |
| `marketplace.manage_own_listings` | Editar, pausar o retirar anuncios propios | Sí | Sí |
| `moderation.review_listings` | Aprobar, rechazar o retirar solicitudes | No | Sí |
| `catalog.manage_schema` | Inventario, categorías, marcas y atributos | No | Sí |
| `cms.manage_content` | Páginas públicas, menús y FAQs | No | Sí |
| `config.view_admin` | Centro de configuración administrativa | No | Sí |
| `config.edit_visual` | Identidad visual y estilos | No | Sí |
| `config.edit_functional` | Módulos, funciones y formularios | No | Sí |
| `config.edit_commercial` | Reglas comerciales y límites | No | Sí |
| `config.edit_regional_seo` | Región, impuestos y SEO | No | Sí |
| `config.edit_communications` | Plantillas y avisos | No | Sí |
| `config.edit_operational` | Parámetros operativos y privacidad | No | Sí |
| `users.view_directory` | Directorio de cuentas | No | Sí |
| `users.manage_accounts` | Sancionar, suspender, reactivar o eliminar cuentas | No | Sí |
| `users.manage_roles` | Asignación del rol `admin` | No | Sí |
| `audit.view_logs` | Auditoría e historial de versiones | No | Sí |
| `security.manage_critical` | Política crítica de seguridad | No | Sí |
| `legal_internal.view_developer_liability_notice` | Aviso interno de responsabilidad | No | Sí |
| `legal_internal.edit_developer_liability_notice` | Editar el aviso interno versionado | No | Sí |

## 4. Reglas anti-escalado

1. Ningún actor puede modificar su propio rol ni sus propios permisos desde el perfil.
2. El rol `admin` es inmutable y conserva el catálogo completo; no puede degradarse desde la API de roles.
3. El aviso interno jamás se concede implícitamente: exige el permiso explícito y verificación en servidor.
4. Los endpoints administrativos exigen, además del permiso, una sesión activa y la política de doble factor vigente.
