# Modelo de Roles, Jerarquía y Permisos — VÉRTICE Motors

## 1. Roles base del sistema

| Rol (`slug`) | Nivel jerárquico | MFA obligatorio | Alcance operativo principal |
| :--- | :---: | :---: | :--- |
| `buyer` (*Usuario / Comprador*) | `10` | Opcional | Explorar catálogo, guardar favoritos, comparar vehículos, contactar vendedores, gestionar perfil, sesiones y baja de cuenta. |
| `seller` (*Vendedor*) | `20` | Opcional | Todo lo de `buyer` + crear anuncios propios, subir fotografías validadas, enviar a moderación, pausar, reactivar, marcar como vendido o retirar sus propios vehículos y atender consultas recibidas. |
| `moderator` (*Moderador*) | `50` | Recomendado | Revisar cola de moderación (`approve`, `reject`, `withdraw`), destacar anuncios y consultar anuncios no publicados. **Sin acceso** a configuración global, gestión de roles ni aviso interno. |
| `admin` (*Administrador*) | `80` | **Obligatorio** | Gestión operativa del marketplace: identidad visual, inicio, CMS/FAQs, esquema de catálogo, formularios, usuarios de menor jerarquía, módulos, comunicaciones, SEO, configuración regional, opciones operativas y lectura de auditoría. |
| `superadmin` (*Superadministrador*) | `100` | **Obligatorio** | Gobierno integral de las 14 áreas (incluyendo configuración de seguridad autorizada e integraciones), creación de roles personalizados y acceso/edición versionada del **Aviso Interno para Administradores**. |

> **Nota sobre registro público**: la creación abierta de cuentas (`/api/v1/auth/register/`) solo permite elegir entre perfil comprador (`buyer`) o vendedor (`seller`). Los roles `moderator`, `admin`, `superadmin` y roles personalizados solo pueden asignarse desde administración autorizada con reautenticación reciente.

## 2. Catálogo completo de permisos granulares

| Código de permiso | Descripción funcional | Roles por defecto |
| :--- | :--- | :--- |
| `marketplace.favorite_listings` | Guardar y eliminar vehículos favoritos | Todos |
| `marketplace.contact_seller` | Enviar consultas a vendedores sobre vehículos disponibles | Todos |
| `listings.create_own` | Crear borradores de anuncios propios | `seller`, `admin`, `superadmin` |
| `listings.manage_own` | Editar, pausar, marcar vendido o retirar anuncios propios | `seller`, `admin`, `superadmin` |
| `moderation.review_listings` | Aprobar, rechazar o retirar anuncios de terceros | `moderator`, `admin`, `superadmin` |
| `moderation.feature_listings` | Marcar o desmarcar vehículos destacados | `moderator`, `admin`, `superadmin` |
| `catalog.manage_schema` | Gestionar categorías, marcas y atributos técnicos dinámicos | `admin`, `superadmin` |
| `cms.manage_content` | Editar páginas públicas del operador y preguntas frecuentes | `admin`, `superadmin` |
| `config.view_admin` | Acceder al centro de configuración y activar vista previa de borrador | `admin`, `superadmin` |
| `config.edit_branding` | Editar identidad visual e inicio | `admin`, `superadmin` |
| `config.edit_operations` | Editar formularios, módulos, comunicaciones, SEO, región y operativa | `admin`, `superadmin` |
| `config.publish` | Publicar borradores y revertir a versiones previas (requiere reautenticación) | `admin`, `superadmin` |
| `config.edit_security` | Ajustar parámetros de seguridad autorizada e integraciones | `superadmin` |
| `users.view_directory` | Consultar directorio administrativo de cuentas | `admin`, `superadmin` |
| `users.manage_accounts` | Suspender o reactivar cuentas de menor jerarquía | `admin`, `superadmin` |
| `users.manage_roles` | Asignar roles y crear roles personalizados | `superadmin` |
| `audit.view_logs` | Consultar registros de auditoría del sistema | `admin`, `superadmin` |
| `legal_internal.view_developer_liability_notice` | **Permiso explícito** para leer el aviso interno de responsabilidad | `superadmin` *(asignable explícitamente a roles autorizados)* |
| `legal_internal.edit_developer_liability_notice` | **Permiso explícito** para editar y versionar el aviso interno | `superadmin` |

## 3. Reglas anti-escalado y roles personalizados

1. Ningún actor puede modificar su propio rol ni actuar sobre cuentas con `hierarchy_level >= actor.role.hierarchy_level` (salvo `superadmin`).
2. Al crear un rol personalizado (`POST /api/v1/admin/roles/`), el servidor valida que todos los permisos solicitados pertenezcan al catálogo `ALL_PERMISSION_CODES` y que el nivel jerárquico sea inferior al del creador (`< 100`).
3. El permiso `legal_internal.view_developer_liability_notice` jamás se concede implícitamente a visitantes, compradores, vendedores ni moderadores.
