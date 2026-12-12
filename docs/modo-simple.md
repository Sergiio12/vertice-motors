# Modo simple de compraventa — VÉRTICE Motors

## 1. Objetivo

La plataforma arranca por defecto en **modo simple**: una aplicación de compraventa directa con catálogo único, ficha de vehículo y solicitud de información. El administrador concentra todo el control en un único panel.

El modo simple se activa desde la configuración publicada:

```text
modules_features.simple_mode = true
modules_features.require_login = true
```

Valores por defecto: **activados**. El panel simple no expone la pantalla de Ajustes; estos valores se conservan en la configuración publicada y se gestionan desde el modo extendido o desde el proceso de configuración del servidor.

## 2. Experiencia pública

### Rutas visibles

| Ruta | Contenido |
| :--- | :--- |
| `/` | Portada mínima con buscador y últimos vehículos |
| `/catalogo` | Catálogo único de coches y motos |
| `/vehiculo/:slug` | Ficha del vehículo y formulario de consulta |
| `/acceso` | Registro, inicio de sesión y verificación en dos pasos |
| `/mi-cuenta` | Publicar vehículo, perfil y seguridad; **Mis consultas** solo para usuarios no administradores |
| `/p/:slug` | Páginas legales e informativas (accesibles sin sesión) |

### Portada

- Titular y subtítulo cortos, editables en **Ajustes → Página de inicio** (`simple_hero_title` y `simple_hero_subtitle`).
- Buscador.
- Accesos directos a Coches, Motos y catálogo completo.
- Seis últimos vehículos publicados.
- Sin colecciones editoriales, comparador, tasador, favoritos, alertas ni calculadoras.

### Catálogo

- Un único listado.
- Buscador y ordenación visibles.
- Botón **Filtros** que despliega un panel compacto con:
  - Categoría, marca y combustible escritos a mano (sin combos).
  - Precio mínimo y máximo.
  - Año mínimo.
- Los filtros están ocultos por defecto y no ocupan la pantalla.
- Paginación numerada de 24 vehículos por página, con saltos a la primera y última página.
- Para administradores:
  - Botón **Publicar vehículo** en la cabecera del catálogo.
  - Estrella para **Destacar / Quitar destacado** en cada tarjeta.
  - Enlace **Gestionar** en cada tarjeta que abre las herramientas de la ficha.
- Sin facetas, píldoras de compra rápida, bandas de mercado ni comparador.

### Ficha de vehículo

- Galería con foto principal y miniaturas.
- Título, precio, localidad, año, kilometraje, combustible, transmisión, potencia y etiqueta DGT.
- Descripción.
- Formulario **Solicitar información**: nombre, email, teléfono y mensaje.
- El nombre y el email se rellenan desde la cuenta; solo hay que escribir el mensaje.
- La solicitud queda registrada en el servidor y aparece en el panel del administrador.
- Sin calculadoras, contratos, dossier, logística, vehículos similares, citas ni reportes.

### Cuentas de usuario

- Registro público e inicio de sesión obligatorios.
- Sin sesión, cualquier ruta funcional redirige a `/acceso`; solo las páginas legales permanecen públicas.
- **Mi cuenta** incluye:
  - **Mis consultas**: vehículo, fecha, mensaje, estado y respuesta recibida, con paginación de 10 consultas por página. Esta pestaña no se muestra a administradores.
  - **Publicar vehículo**: formulario de solicitud con categoría, marca, modelo, año, precio, kilómetros, potencia, combustible, transmisión, provincia, ciudad, descripción, datos técnicos y fotografía opcional. El administrador revisa la solicitud antes de publicarla.
  - **Perfil y seguridad**: datos personales, cambio de contraseña, sesiones activas, verificación en dos pasos opcional, códigos de respaldo y portabilidad RGPD.
- Las consultas se asocian a la cuenta que las envía.
- Cada usuario puede enviar **una sola consulta por vehículo** y **una sola solicitud de publicación por vehículo**. Puede enviar solicitudes para tantos vehículos distintos como quiera.
- Los administradores **no pueden enviar consultas** sobre vehículos: el formulario y sus campos desaparecen de su vista y el servidor rechaza la operación.
- Los administradores **publican directamente**: sus altas quedan visibles en el catálogo sin pasar por revisión ni aprobación.

### Avisos de acción

- Cualquier acción (consulta, publicación, cambio de perfil, actualización administrativa, acceso o cierre de sesión) muestra un aviso en la parte superior de la pantalla.
- El aviso es fijo: no se oculta al desplazar la página.
- Desaparece automáticamente a los 4 segundos o al pulsar la cruz.
- Los errores se muestran con el mismo formato y color de alerta.
- El administrador usa el mismo acceso; su cuenta entra directamente al panel.

## 3. Panel de administración único

Toda la gestión se concentra en `/panel-admin`:

- **Cabecera de administración** por encima de la cabecera pública: a la izquierda muestra **solicitudes pendientes**, **consultas pendientes** y **cuentas suspendidas**; a la derecha, un botón rojo **Panel de administración**.
- Ambas cabeceras permanecen fijas al hacer scroll. En móvil, la cabecera pública pasa a dos filas (marca/acciones y navegación) y la banda administrativa mantiene los contadores desplazables y el botón rojo visible.
- El botón **Panel** de la cabecera pública se ha eliminado para no duplicar el acceso al panel.
- El resto de la cabecera y de la navegación pública se mantiene igual.

El panel queda reducido a dos pestañas:

| Pestaña | Función |
| :--- | :--- |
| **Consultas** | Bandeja unificada de consultas y solicitudes de publicación, por defecto al entrar |
| **Cuentas** | Directorio y gestión de usuarios |

### Consultas

Es la pestaña inicial y muestra, sin pasos intermedios:

- Resumen de consultas nuevas y pendientes y de solicitudes de publicación pendientes.
- Filtro de tipo: **Consultas**, **Solicitudes de publicación** o **Todo**.
- Buscador por nombre, email, vehículo o marca.
- **Consultas**: nombre, email, teléfono, vehículo, fecha y mensaje; enlaces para responder por email o teléfono; filtros Pendientes, Nuevas, Atendidas y Todas; acciones **Marcar leída**, **Marcar atendida**, **Archivar** y **Eliminar**.
- **Papelera**: las consultas eliminadas se conservan con borrado lógico y pueden **restaurarse** desde la pestaña Papelera.
- Los mensajes y descripciones largas se cortan visualmente con **Ver más / Ver menos**; los emails, nombres y textos sin espacios se ajustan sin romper la tarjeta.
- **Solicitudes de publicación**: vehículo, propietario, precio, kilómetros, ciudad, descripción y fotografía; filtros Pendientes, Publicadas, Rechazadas y Todas; acciones **Publicar** o **Rechazar** con motivo opcional.
- **Herramientas integradas fuera del panel**: desde el catálogo y la ficha, el administrador puede destacar, publicar, pausar, marcar vendido, editar la ficha y eliminar el vehículo sin pasar por `/panel-admin`.
- Consultas, solicitudes de publicación y directorio de cuentas incorporan paginación numerada con primera y última página.
- Cada acción muestra un aviso fijo en la parte superior durante 4 segundos, cerrable con una cruz.

### Cuentas

- Directorio con búsqueda por nombre o correo.
- Filtros Todas, Administradores, Usuarios, Sin MFA, Con sesión activa y Suspendidas.
- Resumen de cuentas registradas, adopción de MFA, sesiones activas y suspendidas.
- Edición de rol, estado y datos de contacto.
- Suspensión con motivo, revocación de sesiones y baja con anonimización.
- Exportación CSV del directorio filtrado.

Las demás áreas de configuración, contenido, catálogo y seguridad siguen existiendo en el backend y en el modo extendido, pero no se muestran en el panel simple.

## 4. Flujos de consulta y publicación

### Consulta de información

1. La persona crea una cuenta o inicia sesión en `/acceso`.
2. Abre el catálogo.
3. Entra en la ficha de un coche o moto.
4. Pulsa **Solicitar información**.
5. Nombre y email se rellenan desde la cuenta; solo escribe el mensaje.
6. El servidor registra la consulta con idempotencia y auditoría.
7. Si ya existe una consulta de esa persona para ese vehículo, responde `409 duplicate_inquiry` y no crea otra.
8. La consulta aparece como **Nueva** en **Panel → Consultas**.
9. El administrador revisa los datos y contacta por email o teléfono.
10. La marca como **Atendida** o **Archivada**.

### Solicitud de publicación

1. La persona entra en **Mi cuenta → Publicar vehículo**.
2. Completa los datos del vehículo y adjunta una fotografía si lo desea.
3. El servidor registra la solicitud en estado **Pendiente de revisión**.
4. Si ya existe una solicitud activa de esa persona para la misma marca, modelo, año y categoría, responde `409 duplicate_publication_request`.
5. La solicitud aparece en **Panel → Consultas → Solicitudes de publicación**.
6. El administrador pulsa **Publicar** o **Rechazar** con un motivo.
7. El usuario recibe la notificación correspondiente en su cuenta.

## 5. Qué queda oculto en modo simple

La interfaz simple no muestra:

- Comparador.
- Favoritos y alertas.
- Tasador y solicitudes de valoración.
- Calculadoras de financiación, impuestos, TCO, valor residual, entrega o logística.
- Citas y pruebas dinámicas.
- Reportes de fraude.
- Contratos y dossier de compra.
- Centro de notificaciones.
- Módulos administrativos de configuración, contenido, catálogo técnico, seguridad, analítica, tasaciones y reportes.

El código y las tablas siguen existiendo para poder reactivar la interfaz extendida sin migraciones destructivas.

## 6. Seguridad

- Toda la navegación exige sesión; sin sesión se redirige a `/acceso`.
- La API aplica la misma política: con `require_login=true`, cualquier ruta funcional devuelve `401 authentication_required` sin sesión y `401 account_inactive` si la cuenta está suspendida. Solo acceso, registro, configuración pública, salud y páginas legales son públicos.
- Solo se aceptan `application/json` y `multipart/form-data` en las rutas de subida autorizadas; el resto de tipos se rechaza con `415`.
- El endpoint de consulta rechaza además peticiones anónimas con `401 login_required`.
- Doble barrera anti-duplicados: una consulta por usuario y vehículo, y una solicitud de publicación por usuario y vehículo. La comprobación se hace en servidor; la interfaz solo evita el intento.
- Acceso por sesión HttpOnly + CSRF.
- Verificación en dos pasos opcional y compatible con Microsoft Authenticator.
- Reautenticación para operaciones críticas.
- La consulta se registra con límite de tasa e idempotencia.
- El panel de consultas solo es accesible con permiso de administración.
- Datos de contacto y mensajes cifrados en reposo.
- Auditoría de cada cambio de estado.

## 7. Verificación

- `npm run typecheck` correcto.
- Suite de frontend completa en verde.
- Suite de backend completa en verde.
- Prueba específica de modo simple y bandeja administrativa.
- Verificación visual en navegador de portada, catálogo, filtros, ficha, acceso y panel.

## 8. Limitaciones actuales

- No hay pasarela de pago ni checkout.
- No hay app nativa; la plataforma es web responsive.
- No hay envío de códigos por email ni SMS; el segundo factor es TOTP.
- La respuesta al interesado se realiza por email o teléfono desde el panel; no hay bandeja de correo integrada.
- Los datos societarios y las credenciales SMTP de producción dependen del cliente.
