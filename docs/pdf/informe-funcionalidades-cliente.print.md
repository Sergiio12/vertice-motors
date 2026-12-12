<div class="cover">
  <div class="cover-top">
    <div class="cover-mark">VM</div>
    <div class="cover-brand">VÉRTICE <span>Motors</span></div>
  </div>
  <div class="cover-main">
    <p class="cover-kicker">Informe funcional y de alcance</p>
    <h1 class="cover-title">Plataforma de compraventa de coches y motocicletas</h1>
    <p class="cover-subtitle">Categorías, subcategorías, funcionalidades y alcance de la entrega</p>
  </div>
  <div class="cover-meta">
    <div><span>Versión</span><strong>1.0</strong></div>
    <div><span>Fecha</span><strong>9 de diciembre de 2026</strong></div>
    <div><span>Preparado para</span><strong>Presentación al cliente</strong></div>
  </div>
</div>

## Índice

1. Resumen ejecutivo
2. Categorías y subcategorías del catálogo
3. Mapa de categorías funcionales de la aplicación
4. Funcionalidades del portal público
5. Funcionalidades del área de Usuario
6. Funcionalidades de Administración
7. Configuración de la plataforma: 14 áreas
8. Seguridad, privacidad y cumplimiento
9. Notificaciones, automatizaciones e integraciones
10. Operación, despliegue y calidad
11. Flujos clave de negocio
12. Límites y valores configurables de referencia
13. Alcance entregado y dependencias del cliente
14. Anexo: módulos técnicos y responsabilidades
15. Nota de presentación

---

> **Actualización — modo simple y sesión obligatoria:** la interfaz pública activa por defecto el modo simple descrito en `docs/modo-simple.md` (`modules_features.simple_mode=true` y `require_login=true`): catálogo único, ficha de vehículo, formulario de consulta, solicitud de publicación desde «Mi cuenta» y panel administrativo reducido a **Consultas** y **Cuentas**. Cualquier persona debe crear una cuenta e iniciar sesión para navegar por el catálogo, consultar fichas o enviar solicitudes; solo las páginas legales (`/p/...`) permanecen visibles sin sesión. Cada usuario puede enviar una sola consulta y una sola solicitud de publicación por vehículo; el administrador revisa las publicaciones en la bandeja de Consultas. Las acciones muestran un aviso fijo en la parte superior durante 4 segundos, cerrable manualmente. La cabecera superior de administración muestra las solicitudes pendientes, las consultas pendientes y las cuentas suspendidas, con un botón rojo «Panel de administración» a la derecha. Los administradores no envían consultas sobre vehículos (el formulario desaparece de su vista y el servidor lo rechaza), publican sus vehículos directamente sin aprobación y disponen de herramientas de gestión integradas en el catálogo y en la ficha: destacar, publicar, pausar, marcar vendido, editar y eliminar.

## 1. Resumen ejecutivo

VÉRTICE Motors es una plataforma web de compraventa especializada en **coches y motocicletas** con un modelo de publicación controlada:

- El **Usuario** consulta el catálogo, guarda favoritos, compara vehículos, envía consultas, solicita citas y **solicita** la publicación de sus vehículos.
- El **Administrador** revisa y aprueba cada solicitud, modera el catálogo, atiende consultas y citas, gestiona cuentas y controla la configuración completa de la plataforma.
- Con la revisión previa activa (configuración por defecto), la publicación nunca depende de una decisión del navegador: el servidor crea la solicitud en estado **Pendiente de aprobación** y solo la aprobación administrativa la publica.
- La plataforma incorpora herramientas de decisión para el comprador (fiscalidad, financiación, coste de uso, inspección, contrato, logística) y un panel de administración con moderación, analítica, CMS, configuración visual y seguridad.
- La **verificación en dos pasos es opcional** para el usuario y configurable para administración. Utiliza TOTP compatible con **Microsoft Authenticator** y no envía códigos por correo electrónico.
- No incluye pasarela de pago ni checkout: el modelo es de publicación, contacto, cita y tramitación comercial externa. Los simuladores son orientativos.

### 1.1 Indicadores de alcance

| Indicador | Cantidad |
| :--- | :---: |
| Segmentos de catálogo | 2 |
| Subcategorías iniciales de vehículo | 11 |
| Marcas iniciales | 8 |
| Modelos iniciales | 9 |
| Atributos técnicos iniciales | 8 |
| Áreas de configuración | 14 |
| Módulos funcionales activables | 16 |
| Roles del sistema | 2 |
| Estados de anuncio | 7 |
| Tipos de cita | 3 |
| Categorías de notificación | 8 |

---

## 2. Categorías y subcategorías del catálogo

### 2.1 Segmentos principales

| Categoría | Slug | Descripción funcional |
| :--- | :--- | :--- |
| **Coches** | `coches` | Turismos, deportivos, berlinas ejecutivas y SUV seleccionados. |
| **Motos** | `motos` | Motocicletas deportivas, adventure touring, naked y clásicas modernas. |

### 2.2 Subcategorías por segmento

#### Coches — atributo «Carrocería»

| Subcategoría | Uso |
| :--- | :--- |
| Coupé | Deportivos y Gran Turismo de dos puertas. |
| Berlina | Turismos y berlinas ejecutivas. |
| SUV | Todocaminos y SUV premium. |
| Compacto | Vehículos urbanos y compactos. |
| Familiar | Carrocerías familiares y touring. |
| Cabrio | Descapotables y cabrio. |

#### Motos — atributo «Segmento de moto»

| Subcategoría | Uso |
| :--- | :--- |
| Superbike / Sport | Deportivas de altas prestaciones. |
| Adventure / Trail | Trail, adventure y uso mixto. |
| Naked | Motos desnudas de uso urbano y deportivo. |
| Café Racer / Classic | Clásicas modernas y estilo café racer. |
| Touring | Gran turismo y viaje. |

> La administración puede crear nuevas categorías, marcas y atributos técnicos desde el panel sin modificar el código ni ejecutar migraciones de base de datos.

### 2.3 Marcas y modelos iniciales

| Marca | País de origen | Modelos precargados |
| :--- | :--- | :--- |
| Porsche | Alemania | 911 Carrera GTS, Taycan 4S Performance, Cayenne S E-Hybrid |
| BMW | Alemania | M3 Competition Touring, R 1300 GS Trophy |
| Audi | Alemania | Sin modelo inicial; marca activa |
| Mercedes-Benz | Alemania | AMG E 53 Hybrid 4MATIC+ |
| Land Rover | Reino Unido | Range Rover Sport P550e |
| Ducati | Italia | Panigale V4 S |
| Triumph | Reino Unido | Thruxton RS |
| Yamaha | Japón | Sin modelo inicial; marca activa |

Los modelos se asocian a una marca, una categoría y un estilo de carrocería por defecto. La publicación permite seleccionar marca y modelo, y el catálogo puede crecer con nuevas marcas y modelos desde la administración y el alta de anuncios.

### 2.4 Atributos técnicos por categoría

#### Coches

| Atributo | Tipo | Valores / rango | Filtrable |
| :--- | :--- | :--- | :---: |
| Carrocería | Selección | Coupé, Berlina, SUV, Compacto, Familiar, Cabrio | Sí |
| Distintivo ambiental DGT | Selección | 0 Emisiones, ECO, C, B | Sí |
| Tracción | Selección | Trasera (RWD), Total (AWD), Delantera (FWD) | Sí |
| Puertas | Numérico | 2 a 5 | No |

#### Motos

| Atributo | Tipo | Valores / rango | Filtrable |
| :--- | :--- | :--- | :---: |
| Segmento de moto | Selección | Superbike / Sport, Adventure / Trail, Naked, Café Racer / Classic, Touring | Sí |
| Cilindrada | Numérico | 49 a 2.600 cc | No |
| Carnet requerido | Selección | A, A2, A1 / B | Sí |
| Peso en orden de marcha | Numérico | 80 a 450 kg | No |

### 2.5 Clasificaciones transversales

| Clasificación | Valores |
| :--- | :--- |
| **Combustible** | Gasolina, Diésel, Híbrido (HEV/PHEV), 100 % Eléctrico |
| **Transmisión** | Automático / Secuencial, Manual |
| **Etiqueta DGT** | 0 Emisiones, ECO, C, B |
| **Tipo de anunciante** | Particular, Vendedor profesional |
| **Etiquetas comerciales** | Único propietario, IVA deducible, Historial verificado, Entrega inmediata, Libro mantenimiento oficial |
| **Estado del anuncio** | Borrador, En revisión, Publicado, Pausado, Vendido, Retirado, Rechazado |

### 2.6 Filtros y ordenación del catálogo

El catálogo permite combinar:

- Búsqueda libre por marca, modelo, ciudad o frase.
- Búsqueda en lenguaje natural interpretada por el servidor.
- Categoría, marca y modelo.
- Combustible, transmisión y etiqueta DGT.
- Precio mínimo y máximo.
- Cuota mensual máxima.
- Año mínimo y kilometraje máximo.
- Potencia mínima.
- Carrocería o estilo.
- Provincia, ciudad de origen y radio de cercanía (50, 150, 300 o 500 km).
- Atributos técnicos dinámicos definidos por administración.
- Ordenación por más recientes, menor precio, mayor precio, menor kilometraje, año más reciente o mayor potencia.
- Guardado de la búsqueda como alerta y compartición del enlace con filtros aplicados.

---

## 3. Mapa de categorías funcionales de la aplicación

| Categoría funcional | Subcategorías |
| :--- | :--- |
| **Portal público** | Portada, catálogo, ficha de vehículo, comparador, tasador, ayuda, páginas informativas y legales |
| **Área de Usuario** | Mis solicitudes, solicitar publicación, guardados y alertas, consultas y citas, perfil y seguridad |
| **Área de Administración** | Resumen comercial, revisión de anuncios, tasaciones, avisos de usuarios, personalización, características y marcas, páginas y ayuda, cuentas, protección y sesiones, aviso interno |
| **Servicios transversales** | Autenticación y sesiones, notificaciones, auditoría, configuración versionada, RGPD, observabilidad, respaldo y despliegue |

### 3.1 Mapa de navegación

| Ruta | Superficie | Acceso |
| :--- | :--- | :--- |
| `/` | Portada editorial y buscador | Con sesión |
| `/catalogo` | Catálogo con filtros y facetas | Con sesión |
| `/vehiculo/:slug` | Ficha completa del vehículo | Con sesión |
| `/comparar` | Comparador de hasta 3 vehículos | Con sesión (si se reactiva) |
| `/acceso` | Registro, acceso, recuperación y verificación en dos pasos | Público |
| `/mi-cuenta` | Portal del usuario | Usuario autenticado |
| `/panel-admin` | Consola de administración | Administrador |
| `/ayuda` | Manual funcional y guías | Con sesión (si se reactiva) |
| `/p/:slug` y `/pagina/:slug` | Páginas informativas y legales | Público |

---

## 4. Funcionalidades del portal de cliente

Todas las funcionalidades de este apartado exigen una cuenta con sesión iniciada. El registro y el acceso están en `/acceso`; las páginas legales siguen siendo públicas.

### 4.1 Portada

- Portada editorial con imagen principal, titulares y llamadas a la acción configurables.
- Buscador rápido por modelo o por cuota mensual.
- Bloque de selecciones por estilo de conducción: Gran Turismo y Deportivos, Movilidad Urbana sin Restricciones y Gran Viaje Automático.
- Pieza editorial destacada seleccionada por el servidor.
- Colecciones curadas: Destacados, Recién llegados, Oportunidades, Deportivos, SUV premium, Berlinas ejecutivas e Híbridos/Eléctricos.
- Marcas activas con país de origen, unidades publicadas y precio de partida.
- Banda de pulso del catálogo con unidades publicadas, etiquetas ECO/0 y cuota de partida.
- Rebajas verificadas y vehículos vistos recientemente.
- Tasador orientativo de venta con precarga del formulario de publicación.
- Banner promocional de publicación configurable.
- Preguntas frecuentes cuando el módulo está activo.
- Tema claro u oscuro cuando la configuración lo habilita.
- Diseño responsive con navegación táctil, galerías deslizables y movimiento reducido cuando el sistema lo solicita.

### 4.2 Catálogo

- Listado paginado con facetas y contadores en vivo por categoría y marca.
- Búsqueda libre y búsqueda semántica en lenguaje natural.
- Filtros combinables descritos en el apartado 2.6.
- Píldoras de compra rápida: etiqueta ECO, etiqueta 0 Emisiones, automáticos, cuota máxima, precio máximo y kilometraje máximo.
- Vista galería y vista compacta.
- Banda de horquilla real de mercado: precio mínimo, medio y máximo, kilometraje medio y porcentaje ECO/0.
- Acción «Comparar top 3».
- Enlace compartible con todos los filtros aplicados.
- Tarjetas con galería fotográfica, navegación de fotos, distancia, cuota orientativa y termómetro de precio.
- Guardado de búsqueda como alerta.
- Historial de búsquedas recientes de la sesión.
- Vehículos vendidos visibles si la configuración lo permite.

### 4.3 Ficha de vehículo

Cada ficha reúne:

- Título, localidad, precio y estado del vehículo.
- Galería ampliable con navegación por teclado y gesto táctil.
- Ficha técnica, atributos dinámicos, etiqueta DGT y consumo WLTP orientativo.
- Historial verificado de cambios de precio.
- Termómetro de posicionamiento frente al mercado.
- Perfil resumido del anunciante, antigüedad, unidades activas y tasa de respuesta.
- Vehículos similares con diferencia de precio y cuota.
- Botones de compartir enlace y guardar en favoritos.
- Formulario de contacto con respuestas rápidas.
- Reserva de cita o prueba dinámica.
- Reporte de incidencia o fraude.

### 4.4 Herramientas de decisión de la ficha

| Grupo | Funcionalidad | Qué resuelve |
| :--- | :--- | :--- |
| Fiscalidad | Presupuesto llave en mano | Calcula ITP autonómico o IVA y tasa DGT. |
| Fiscalidad | Matriz por Comunidad Autónoma | Compara el impuesto y el precio final entre comunidades. |
| Financiación | Cuota orientativa | Entrada, plazo, TIN/TAE, intereses y comisión. |
| Financiación | Escenarios de financiación | Comparativa a 36, 60 y 84 meses. |
| Financiación | Cuota objetivo | Calcula la entrada necesaria para llegar a una cuota deseada. |
| Financiación | Contado frente a financiado | Compara el coste total de ambas vías. |
| Capacidad | Comprobador de ingresos | Relaciona cuota y mantenimiento con los ingresos declarados. |
| Uso | Coste anual de propiedad | Energía o combustible, IVTM, mantenimiento, neumáticos e ITV. |
| Uso | Gasto por trayecto y mensual | Consumo y coste energético según kilómetros. |
| Uso | Etiqueta ZBE y movilidad urbana | Comprueba acceso a zonas de bajas emisiones. |
| Uso | Valor residual y depreciación | Proyección de valor a 1, 3 y 5 años. |
| Entrega | Vehículo actual como parte de pago | Horquilla de recepción y diferencia neta. |
| Entrega | Venta neta del vendedor | Resta préstamo, reserva y gastos de puesta a punto. |
| Inspección | Guía de revisión por motorización | Puntos de inspección y dictamen de visita. |
| Inspección | Hoja de compra segura | Dossier paso a paso con verificación legal y mecánica. |
| Documentación | Borrador de contrato o reserva | Contrato privado de compraventa o acuerdo de señal. |
| Logística | Recogida o envío | Coste orientativo por transporte abierto, cubierto o recogida personal. |
| Negociación | Preparar propuesta económica | Encaje de la oferta, total llave en mano y texto para la consulta. |
| Resumen | Ficha para guardar o imprimir | Resumen en texto llano y diseño de impresión. |

> Los cálculos son orientativos y se ejecutan en servidor. No constituyen una oferta de financiación, una tasación vinculante ni asesoramiento fiscal o jurídico.

### 4.5 Comparador

- Comparación de hasta 3 vehículos.
- Modal sin abandonar el catálogo o la ficha, y página `/comparar`.
- Selección de Comunidad Autónoma, kilómetros anuales, horizonte y prioridad.
- Opción recomendada calculada por el servidor.
- Índice de encaje sobre 100.
- Precio llave en mano, cuota, gasto anual, desembolso multi-año y relación €/CV.
- Ahorro frente a la alternativa más costosa.
- Modo «Solo diferencias».
- Compartir enlace reproducible, copiar comparativa o descargar resumen.

### 4.6 Tasador y solicitud de valoración

- Tasación orientativa de coche o moto en pocos pasos.
- Rango mínimo, óptimo y máximo.
- Medidor de posicionamiento: liquidez rápida, punto óptimo o máximo mercado.
- Solicitud de valoración con datos de contacto.
- Seguimiento desde «Mi cuenta».
- Revisión administrativa y confirmación de importe.
- Precarga del formulario de publicación con la tasación confirmada.

### 4.7 Contacto, citas y reportes

- Consulta al anunciante con temas predefinidos.
- Protección antiduplicados e idempotencia.
- Cita presencial, prueba dinámica o videollamada.
- Huecos disponibles y fecha personalizada.
- Código de referencia de cita.
- Añadir cita al calendario en formato `.ics`.
- Reporte de precio engañoso, kilometraje, suplantación, datos incorrectos u otra incidencia.
- Cuarentena preventiva automática del anuncio al alcanzar el umbral configurado.

### 4.8 Ayuda, páginas informativas y legales

- Manual de ayuda con categorías: Comprar, Vender, Citas y mensajes, Gastos y cuotas, Mi cuenta y seguridad y Gestión de tienda.
- Preguntas frecuentes configurables.
- Páginas públicas de Sobre VÉRTICE, Aviso Legal del Operador y Política de Privacidad.
- Páginas informativas adicionales creadas desde administración.
- Enlaces de navegación y pie de página configurables.
- Datos de contacto, horario y dirección configurables.
- `robots.txt` y `sitemap.xml` sincronizados con la configuración SEO.
- Metadatos y exclusión de rutas privadas de la indexación.

---

## 5. Funcionalidades del área de Usuario

### 5.1 Mis solicitudes

- Resumen de anuncios publicados, en revisión, vendidos y favoritos.
- Contador de consultas nuevas.
- Filtros rápidos: todos, publicados, en revisión y con consultas nuevas.
- Buscador por modelo o ciudad.
- Tarjetas con tracción comercial: favoritos recibidos, consultas, citas y días publicado.
- Etiqueta de posicionamiento de precio.
- Copia del enlace público del anuncio.
- Diagnóstico de calidad del anuncio.
- Edición rápida de precio, kilometraje, descripción y fotografías.
- Ajustes rápidos de precio con porcentaje o importe.
- Simulación del impacto de una rebaja.
- Aviso automático a compradores con seguimiento.
- Acciones masivas: pausar, reactivar, enviar a revisión, marcar vendido o aplicar rebaja.
- Importación y exportación CSV para inventario profesional.

### 5.2 Solicitar publicación

- Formulario guiado de coche o moto.
- Filtrado automático de marcas y modelos por segmento.
- Precio, año, kilometraje, potencia, combustible, transmisión, provincia y localidad.
- Color, descripción y etiquetas comerciales.
- Cálculo de horquilla orientativa de mercado.
- Simulador de importe neto a recibir.
- Subida múltiple de fotografías con limpieza de metadatos EXIF.
- Vista previa en vivo y medidor de completitud.
- Envío al administrador para revisión.
- Estado inicial «Pendiente de aprobación» mientras la revisión previa esté activa, que es el valor por defecto.
- Una sola solicitud activa por vehículo (marca, modelo, año y categoría); se permite reenviar si la anterior fue rechazada o retirada.
- Confirmación visible de que el administrador revisará la publicación.
- Notificación al usuario cuando se aprueba o se rechaza.

### 5.3 Guardados y alertas

- Lista privada de vehículos favoritos.
- Resumen de la selección: precio mínimo, cuota mínima y peso ECO/0.
- Filtro «Con rebaja reciente».
- Exportación de la selección a `.txt`.
- Comparación de vehículos guardados.
- Alertas de búsqueda con nombre, filtros y activación o pausa.
- Aviso de nuevos vehículos que cumplen los criterios.
- Aviso de bajada de precio.
- Acciones masivas para activar o pausar todas las alertas.

### 5.4 Consultas y citas

- Bandeja unificada de consultas y citas.
- Resumen de tasa de respuesta, tiempo medio y citas pendientes o confirmadas.
- Filtros: todas las gestiones, pendientes de acción, solo citas y solo consultas.
- Consultas recibidas sobre anuncios propios.
- Confirmación masiva de citas pendientes.
- Respuesta masiva a consultas pendientes.
- Respuestas rápidas redactadas por el servidor.
- Confirmación o rechazo individual de citas.
- Consultas enviadas como comprador.
- Una sola consulta por usuario y vehículo; la ficha indica si ya se envió y no permite duplicarla.
- Añadir citas al calendario.
- Centro de notificaciones con contador y marcado de leídas.

### 5.5 Perfil y seguridad

- Edición de nombre, teléfono, ciudad, tipo de vendedor y datos comerciales.
- Cambio de contraseña con cierre del resto de sesiones.
- Sesiones activas con dispositivo, fecha y última actividad.
- Cierre individual o masivo de sesiones.
- Activación y desactivación opcional de la verificación en dos pasos TOTP.
- Compatibilidad con Microsoft Authenticator y aplicaciones TOTP.
- Códigos de respaldo de un solo uso.
- Descarga de datos personales en JSON.
- Baja de cuenta con anonimización y revocación de sesiones.
- Preferencia de comunicaciones comerciales.

---

## 6. Funcionalidades de Administración

### 6.1 Resumen comercial

- Stock publicado, valor de cartera y número de anuncios.
- Salud del catálogo: destacados, publicados sin fotos, marcas y atributos activos.
- Mix energético y peso de etiquetas ECO/0.
- Cola prioritaria de revisión.
- Pulso reciente de actividad.
- Bandeja comercial de consultas y citas.
- Borrado lógico de consultas con papelera y restauración.
- Confirmación de citas, marcado de realizadas, cancelación y atención de consultas.
- Cierre masivo de consultas y agenda.
- Exportación CSV de la bandeja.
- Acceso a la unidad con más consultas.
- Comprobación de integridad de la auditoría.

### 6.2 Revisión de anuncios

- Cola de solicitudes con contadores por estado.
- Triaje: en vista actual, listos para aprobar, faltan fotos o datos y anomalías de precio.
- Filtros por estado, categoría, preparación y texto.
- Inspección lateral de la ficha.
- Comparación del precio frente al mercado.
- Notas de moderación y plantillas rápidas.
- Aprobar, rechazar, retirar o mover a borrador.
- Aprobar de forma masiva los anuncios listos.
- Selección múltiple para aprobar, destacar, quitar destacado, devolver o mover a borrador.
- Destacar en portada.
- Exportación CSV del listado filtrado.
- Notificación automática al propietario.
- Registro de auditoría de cada decisión.

### 6.3 Tasaciones

- Cola de solicitudes de valoración.
- Filtros por pendientes, revisadas y archivadas.
- Búsqueda por nombre, marca, modelo o referencia.
- Confirmación de importe en el punto óptimo.
- Ajustes rápidos de -3 % y +3 %.
- Plantillas de observaciones.
- Confirmación masiva de tasaciones pendientes.
- Exportación CSV.
- Notificación al propietario.

### 6.4 Avisos de usuarios

- Cola de reportes de fraude o incidencias.
- Contadores de abiertos, prioridad alta, anuncios en cuarentena y umbral.
- Filtros por pendientes, prioridad alta y resueltos.
- Búsqueda por vehículo, motivo, detalle o correo.
- Resolución individual con notas.
- Resolución masiva: desestimar o confirmar y retirar anuncios.
- Enlace directo al anuncio afectado.
- Exportación CSV.
- Cuarentena automática configurable.

### 6.5 Personalización y reglas

- Edición de las 14 áreas de configuración (ver apartado 7).
- Borrador, vista previa, publicación versionada, comparación de cambios, descarte y reversión.
- Descarga de respaldo de configuración.
- Validación de contraste WCAG, HTML, JavaScript, URLs y tipos fiscales.
- Invalidación de caché al publicar.
- Historial de versiones y autor de cada cambio.

### 6.6 Características y marcas

- Alta y edición de categorías del catálogo.
- Alta y edición de marcas y país de origen.
- Asociación de marcas a categorías.
- Atributos técnicos dinámicos: texto, número, selección o sí/no.
- Configuración de obligatoriedad, filtrabilidad, unidad, valores y rango.
- Búsqueda y filtrado del esquema.
- Resumen de categorías activas, marcas con stock y unidades publicadas.
- Activación y desactivación sin afectar a los anuncios existentes.

### 6.7 Páginas informativas y ayuda

- Creación y edición de páginas públicas.
- Título, resumen, contenido Markdown, meta título y meta descripción.
- Control de publicación e indexación.
- Vista previa formateada.
- Protección de páginas legales obligatorias.
- Creación, edición, ocultación y eliminación de preguntas frecuentes.
- Enlace público y copia del enlace oficial.
- Confirmación en dos pasos antes de eliminar.

### 6.8 Cuentas de usuarios

- Directorio completo de cuentas.
- Filtros por administradores, usuarios, sin MFA, con sesión activa y suspendidas.
- Búsqueda por nombre, correo o ciudad.
- Cambio de rol entre Usuario y Administrador.
- Suspensión y reactivación con motivo.
- Pausa automática de anuncios del usuario suspendido.
- Revocación de todas las sesiones.
- Edición de datos de perfil.
- Eliminación de cuenta con anonimización.
- Indicadores de anuncios publicados y sesiones conectadas.
- Adopción de MFA.
- Exportación CSV del directorio.
- Protección contra el bloqueo del último administrador activo.
- Confirmación reforzada para operaciones sobre otros administradores.

### 6.9 Protección y sesiones

- Índice de blindaje de la cuenta.
- Recomendaciones preventivas.
- Códigos de respaldo TOTP con copia y descarga.
- Listado de sesiones propias.
- Listado de puestos administrativos conectados.
- Revocación individual con confirmación.
- Cierre global de sesiones.
- Escudo de modo solo lectura.
- Verificación de integridad de la auditoría.
- Listado de intentos bloqueados y alertas recientes.
- Reautenticación para operaciones críticas.

### 6.10 Aviso interno de responsabilidad

- Documento interno separado de las páginas legales públicas.
- Acceso exclusivo mediante permiso explícito.
- Historial de versiones inmutable.
- Edición con motivo de cambio y reautenticación.
- Nunca se incluye en el bundle del frontend, en la API pública, en el sitemap ni en comunicaciones a usuarios.

### 6.11 Barra superior y paleta de comandos

- Barra administrativa fija con colas pendientes: anuncios, tasaciones, reportes, consultas y citas.
- Contadores en tiempo real.
- Acceso directo a Administración.
- Paleta rápida con `Ctrl+K` o `⌘K` para saltar a módulos, vehículos o cuentas.
- Cuenta atrás de la confirmación reforzada.
- Botón «Bloquear consola».
- Bloqueo automático por inactividad.

---

## 7. Configuración de la plataforma: 14 áreas

| Área | Qué controla | Público | Reautenticación |
| :--- | :--- | :---: | :---: |
| Identidad visual | Marca, logotipo, colores, tipografías, bordes, sombras, densidad y etiquetas | Sí | No |
| Página de inicio | Titulares, imagen principal, secciones, banner y orden de bloques | Sí | No |
| Textos y navegación | Menús, enlaces, pie de página y datos de contacto | Sí | No |
| Reglas del catálogo | Combustibles, transmisiones, etiquetas comerciales, ordenación y paginación | Sí | No |
| Formularios de atención | Registro, publicación, consultas y temas | Sí | No |
| Registro y convivencia | Límites de anuncios, cuarentena y comportamiento de cuentas | No | No |
| Funciones de la tienda | Activación de módulos y dependencias | Sí | No |
| Mensajes automáticos | Plantillas de correo y remitente | No | No |
| Aparición en buscadores | Título SEO, meta descripción, indexación y exclusión de rutas privadas | Sí | No |
| Impuestos y financiación | Moneda, idioma, ITP autonómico, TIN, comisión y plazos | Sí | No |
| Avisos globales y fotos | Mantenimiento, modo solo lectura, límites de fotos y caché | No | No |
| Políticas internas de seguridad | MFA administrativo, sesión, inactividad, reautenticación y contraseñas | No | Sí |
| Motor interno de auditoría | Registro, retención y lectura de avisos sensibles | No | No |
| Privacidad de visitas | Almacenamiento de medios, CDN y analítica | No | No |

### 7.1 Módulos activables

| Módulo | Función |
| :--- | :--- |
| `catalog_public` | Catálogo público |
| `advanced_search` | Búsqueda avanzada y lenguaje natural |
| `favorites` | Favoritos |
| `vehicle_comparison` | Comparador |
| `user_registration` | Registro de usuarios |
| `user_listing_publication` | Solicitudes de publicación |
| `prior_moderation` | Revisión previa obligatoria antes de publicar |
| `seller_contact` | Consultas a anunciantes |
| `featured_vehicles` | Vehículos destacados |
| `notifications_center` | Centro de notificaciones |
| `saved_search_alerts` | Alertas de búsqueda |
| `transfer_cost_calculator` | Calculadora de transferencia |
| `financing_simulator` | Simulador de financiación |
| `appointment_booking` | Citas y pruebas |
| `abuse_reporting` | Reporte de fraude |
| `promotional_banners` | Banners promocionales |

### 7.2 Publicación versionada

- Los cambios se guardan primero en borrador.
- La vista previa autenticada permite revisar antes de publicar.
- La publicación crea una versión inmutable.
- Se puede comparar campo a campo, descartar el borrador o revertir a una versión anterior.
- Los cambios de seguridad y configuración crítica exigen reautenticación.
- La caché se invalida de forma coordinada para evitar contenido antiguo.

---

## 8. Seguridad, privacidad y cumplimiento

### 8.1 Autenticación y sesiones

- Contraseñas con Argon2id y política mínima de 10 caracteres.
- Cookies de sesión `HttpOnly`, `SameSite=Lax` y `Secure` en producción.
- Protección CSRF en todas las operaciones mutadoras.
- Sin tokens de autenticación en `localStorage`.
- Sesiones revocables de inmediato.
- Registro de dispositivo, IP resumida y última actividad.
- Rotación de identificador de sesión al elevar privilegios.
- Bloqueo por inactividad administrativa configurable.
- Límites de tasa en acceso, MFA, recuperación, contacto y subidas.

### 8.2 Verificación en dos pasos opcional

- TOTP de 6 dígitos compatible con Microsoft Authenticator, Google Authenticator y aplicaciones equivalentes.
- Activación y desactivación desde «Mi cuenta → Perfil y seguridad».
- Configuración mediante clave manual o enlace `otpauth://`.
- Códigos de respaldo de un solo uso con hash Argon2id.
- Reautenticación obligatoria para activar, desactivar o regenerar códigos.
- Política configurable para exigir el segundo factor a administración, desactivada por defecto.
- Sin envío de códigos por correo electrónico ni SMS.

### 8.3 Roles y permisos

- Exactamente dos roles: `user` y `admin`.
- Permisos verificados en servidor, no solo ocultos en la interfaz.
- El usuario solo puede operar sobre sus propios anuncios y solicitudes.
- El administrador accede a moderación, configuración, cuentas, auditoría y aviso interno.
- El registro público siempre crea usuarios.
- Los roles heredados de versiones anteriores se normalizan a los dos roles vigentes.
- Protección contra autoascenso, modificación del propio rol y bloqueo del último administrador.

### 8.4 Protección de datos

- Más de 40 campos sensibles cifrados en reposo: teléfonos, mensajes, notas, secretos TOTP, configuraciones y datos de auditoría.
- Minimización de datos en vistas públicas.
- Exportación RGPD en JSON.
- Baja con anonimización y revocación de sesiones.
- Separación estricta entre páginas legales públicas y aviso interno.
- Analítica externa desactivada por defecto y sujeta a consentimiento si se activa.
- Datos de contacto visibles solo cuando el flujo lo requiere.

### 8.5 Seguridad de aplicación

- Canal cifrado de extremo a extremo entre frontend y API para sesiones autenticadas.
- Firma de integridad por petición y protección anti-replay.
- Idempotencia transaccional para evitar duplicados.
- Validación de imágenes y recodificación con Pillow; rechazo de ejecutables disfrazados.
- Límite de tamaño y píxeles de imagen.
- Neutralización de fórmulas en exportaciones CSV.
- Cabeceras de seguridad CSP, HSTS en producción, `X-Frame-Options`, `nosniff` y políticas de permisos.
- Puerta de autenticación global en la API: con `require_login` activo, toda ruta funcional devuelve `401` sin sesión y `401 account_inactive` si la cuenta está suspendida. Solo acceso, registro, configuración pública, salud y páginas legales son públicos.
- La API solo acepta `application/json` y `multipart/form-data` en las rutas de subida autorizadas; cualquier otro tipo de contenido se rechaza con `415`.
- Errores sin trazas internas expuestas al cliente.

### 8.6 Auditoría

- Registro encadenado con SHA-256.
- Verificación de integridad bajo demanda.
- Registro de operaciones autorizadas y de intentos denegados.
- Exportación CSV de actividad.
- Historial de versiones de configuración.
- Historial de moderación y cambios de precio.

### 8.7 Accesibilidad y experiencia

- Objetivo WCAG 2.2 AA.
- Contraste mínimo 4.5:1 en texto normal.
- Foco de teclado visible.
- Navegación por teclado y enlace «Saltar al contenido».
- Diálogos con trampa de foco y cierre con Escape.
- Respeto de `prefers-reduced-motion`.
- Formularios con etiquetas, ayudas y mensajes de estado.
- Diseño responsive para móvil, tableta y escritorio.

---

## 9. Notificaciones, automatizaciones e integraciones

### 9.1 Centro de notificaciones

Categorías:

- Anuncio publicado.
- Anuncio que requiere cambios.
- Nueva consulta recibida.
- Respuesta del vendedor.
- Nuevo vehículo coincidente con una alerta.
- Bajada de precio en favorito.
- Aviso de seguridad.
- Aviso operativo del sistema.

Funciones:

- Contador de no leídas.
- Marcado individual y masivo como leídas.
- Enlace directo a la acción.
- Persistencia en base de datos.

### 9.2 Alertas

- Alertas de búsqueda con filtros guardados.
- Evaluación automática al publicar un anuncio o bajar el precio.
- Notificación sin duplicados.
- Activación y pausa individual o masiva.
- Enlace a la mejor unidad actual.

### 9.3 Comunicaciones transaccionales

- Patrón Transactional Outbox.
- Reintentos exponenciales y cola de fallidos.
- Correo transaccional si se configura SMTP en producción.
- Plantillas configurables para bienvenida, aprobación, rechazo y consultas.
- Protección SSRF en destinos.

---

## 10. Operación, despliegue y calidad

- Backend Django + Django REST Framework.
- Frontend React + TypeScript + Vite.
- PostgreSQL como base de datos de producción.
- Docker Compose con servicios de base de datos, API, worker y web.
- Health check y readiness check.
- Procesamiento de outbox en worker independiente.
- Scripts de copia de seguridad y restauración.
- Rotación de claves de cifrado.
- Verificación de la cadena de auditoría.
- Compresión de respuestas JSON y ETag.
- Carga diferida de módulos del frontend.
- Caché de catálogo, portada, CMS y configuración.
- Seed de estructura base y datos de demostración solo en desarrollo.
- Entorno de demostración con cuentas de administrador y usuario.

---

## 11. Flujos clave de negocio

### 11.1 Comprador

1. Llega a la portada o al catálogo.
2. Busca por texto, filtros o lenguaje natural.
3. Compara vehículos y revisa la ficha.
4. Calcula cuota, impuestos, coste anual, valor futuro o entrega.
5. Guarda favoritos o activa una alerta.
6. Envía una consulta o solicita una cita.
7. Recibe respuesta y notificaciones.
8. Si avanza, descarga resumen, guía de inspección o borrador de contrato.

### 11.2 Vendedor particular

1. Se registra como usuario.
2. Solicita una tasación o entra directamente en «Solicitar publicación».
3. Completa los datos y sube fotografías.
4. Envía la solicitud al administrador.
5. La solicitud queda en revisión.
6. El administrador aprueba, rechaza o devuelve con observaciones.
7. Si se aprueba, el anuncio se publica.
8. El usuario recibe consultas y citas, puede ajustar precio y pausar, vender o retirar.
9. Con la revisión previa activa, cada cambio editorial relevante vuelve a revisión.

### 11.3 Vendedor profesional

1. Dispone de los mismos flujos con límite ampliado de anuncios.
2. Puede importar inventario desde CSV.
3. Puede exportar su inventario y su bandeja.
4. Puede aplicar rebajas masivas y gestionar consultas en lote.
5. Mantiene la moderación previa y la trazabilidad de precios.

### 11.4 Administrador

1. Inicia sesión y, si la política lo exige, verifica el segundo factor.
2. Consulta la barra de colas pendientes.
3. Revisa solicitudes, tasaciones, reportes, consultas y citas.
4. Aprueba, rechaza, destaca o retira anuncios.
5. Gestiona cuentas, sanciones y sesiones.
6. Ajusta catálogo, CMS y configuración.
7. Publica cambios versionados.
8. Revisa auditoría, seguridad y métricas.

### 11.5 Incidencia de seguridad

1. Un usuario reporta un anuncio.
2. El anuncio entra en cuarentena al alcanzar el umbral.
3. El administrador revisa el reporte.
4. Puede desestimar o confirmar y retirar el anuncio.
5. Se registra la decisión y se notifica al propietario.
6. La auditoría conserva el rastro completo.

---

## 12. Límites y valores configurables de referencia

| Parámetro | Valor inicial |
| :--- | :--- |
| Anuncios activos por usuario particular | 12 |
| Anuncios activos por vendedor profesional | 80 |
| Fotografías por anuncio | 10 |
| Tamaño máximo por imagen | 6 MB |
| Descripción mínima del anuncio | 40 caracteres |
| Mensaje máximo de consulta | 1.200 caracteres |
| Umbral de cuarentena automática | 3 reportes |
| Tasa de referencia TIN | 6,45 % |
| Comisión de apertura | 1,5 % |
| Plazo máximo de financiación | 96 meses |
| Tasa DGT de transferencia | 55 € |
| Contraseña mínima | 10 caracteres |
| Duración de sesión | 480 minutos |
| Inactividad administrativa | 30 minutos |
| Ventana de reautenticación | 10 minutos |
| Caché de configuración y catálogo | 120 segundos |

**Impuestos autonómicos orientativos configurados:** Madrid 4,0 %, Andalucía 4,0 %, Cataluña 5,0 %, Comunidad Valenciana 6,0 %, Extremadura 6,0 %, Galicia 8,0 %, País Vasco 4,0 %, Castilla y León 5,0 %, Canarias 5,5 % y «Otras comunidades» 5,0 %.

---

## 13. Alcance entregado y dependencias del cliente

### 13.1 Entregado y verificado

- Catálogo, portada, ficha, comparador y buscador.
- Portal de usuario con solicitudes, publicación, favoritos, alertas, consultas, citas y seguridad.
- Panel de administración con moderación, tasaciones, reportes, CMS, esquema, cuentas, seguridad y auditoría.
- Motor de configuración de 14 áreas con borrador, publicación y reversión.
- Autenticación, sesiones, verificación en dos pasos opcional y RGPD.
- Notificaciones, outbox y alertas.
- Seguridad de aplicación, auditoría encadenada y cifrado de campos sensibles.
- Diseño responsive, accesibilidad y rendimiento.
- Docker, health checks, copias de seguridad y documentación técnica.

### 13.2 Pendiente de datos o decisiones del cliente

| Elemento | Estado |
| :--- | :--- |
| Razón social, NIF, domicilio y datos registrales del operador | Pendiente de datos del cliente |
| Revisión jurídica de aviso legal, privacidad y contratos | Pendiente de asesoría del cliente |
| Credenciales SMTP de producción | Pendiente de configuración |
| Dominio corporativo y certificado TLS | Pendiente de infraestructura del cliente |
| Pasarela de pago o checkout | No incluida en este alcance |
| Aplicación nativa iOS/Android | No incluida; la plataforma es web responsive |
| Integración real con entidades financieras | No incluida; los simuladores son orientativos |
| Firma electrónica cualificada | No incluida; los contratos son borradores |
| Datos fiscales definitivos por comunidad | Revisión del cliente antes de producción |

---

## 14. Anexo: módulos técnicos y responsabilidades

| Módulo | Responsabilidad |
| :--- | :--- |
| `accounts` | Usuarios, roles, sesiones, MFA, contraseñas, RGPD y gobierno de cuentas |
| `catalog` | Categorías, marcas, modelos, atributos, anuncios, imágenes, favoritos, consultas, citas, reportes, tasaciones y herramientas |
| `cms` | Páginas públicas, preguntas frecuentes, robots y sitemap |
| `notifications` | Alertas, centro de notificaciones y outbox |
| `platform_config` | Configuración de 14 áreas, borradores, publicación, versiones y validación |
| `audit` | Auditoría encadenada e idempotencia |
| `legal_internal` | Aviso interno versionado y aislado |
| `vertice_config` | Seguridad, middleware, cifrado, compresión, errores y salud |

### 14.1 Estados del sistema

| Entidad | Estados |
| :--- | :--- |
| Anuncio | Borrador, En revisión, Publicado, Pausado, Vendido, Retirado, Rechazado |
| Consulta | Nueva, Leída, Respondida, Archivada |
| Cita | Pendiente de confirmar, Confirmada, Cancelada, Realizada |
| Tipo de cita | Visita presencial, Prueba dinámica, Videollamada |
| Reporte | Abierto, Confirmado con acción, Desestimado |
| Tasación | Pendiente de revisión, Revisada, Archivada |
| Outbox | Pendiente, En proceso, Entregado, Fallido definitivo |

---

## 15. Nota de presentación

La plataforma está diseñada para que el cliente pueda explotarla de forma autónoma: el catálogo, los textos, los colores, los formularios, las reglas comerciales y las páginas legales se gestionan desde administración. Las decisiones que requieren criterio jurídico, fiscal o financiero se han mantenido como parámetros configurables o como documentos orientativos, para que el cliente los valide con sus asesores antes de la salida a producción.

Para una demostración funcional se recomienda recorrer este orden:

1. Portada y catálogo.
2. Ficha y herramientas de decisión.
3. Comparador.
4. Registro y solicitud de publicación.
5. Moderación y aprobación desde administración.
6. Consulta y cita.
7. Configuración visual y publicación versionada.
8. Seguridad, sesiones y auditoría.
