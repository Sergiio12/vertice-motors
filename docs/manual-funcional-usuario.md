# Manual Funcional de Usuario y Administración — VÉRTICE Motors

> **¿A quién va dirigido este manual?**
> Esta guía explica de forma sencilla y directa cómo utilizar cada función de **VÉRTICE Motors**, tanto para personas usuarias interesadas en consultar o solicitar la publicación de coches y motocicletas como para la persona administradora encargada del gobierno completo de la plataforma.
>
> También puedes consultar la guía interactiva dentro de la aplicación en **`/ayuda`**.

---

## Índice

1. [¿Qué es VÉRTICE Motors y qué roles existen?](#1-qué-es-vértice-motors-y-qué-roles-existen)
2. [Navegación principal simplificada](#2-navegación-principal-simplificada)
3. [Búsqueda y filtrado ágil en el catálogo](#3-búsqueda-y-filtrado-ágil-en-el-catálogo)
4. [Comparador interactivo mediante modal y ventana emergente](#4-comparador-interactivo-mediante-modal-y-ventana-emergente)
5. [Ficha de vehículo y calculadoras orientativas bajo demanda](#5-ficha-de-vehículo-y-calculadoras-orientativas-bajo-demanda)
6. [Área privada del Usuario: solicitudes de publicación, guardados y privacidad RGPD](#6-área-privada-del-usuario-solicitudes-de-publicación-guardados-y-privacidad-rgpd)
7. [Panel de Administrador: cinta superior informativa, control total y sanciones](#7-panel-de-administrador-cinta-superior-informativa-control-total-y-sanciones)
8. [Personalización del 100 % de la aplicación (colores, formas e interfaz de textos)](#8-personalización-del-100--de-la-aplicación-colores-formas-e-interfaz-de-textos)
9. [Seguridad de canal cifrado y protección de datos](#9-seguridad-de-canal-cifrado-y-protección-de-datos)

---

## 1. ¿Qué es VÉRTICE Motors y qué roles existen?

**VÉRTICE Motors** es una plataforma digital especializada en **coches y motocicletas**, diseñada con estética oscura **Black Emerald Luxury** (negro profundo y verde esmeralda) para ofrecer una navegación rápida, clara y libre de sobrecarga visual, con **portada editorial interactiva** (escaparate visual con cambio de ambiente, indicadores en vivo de inventario disponible, accesos directos visuales a *Coches* y *Motocicletas*, pilares de compra llave en mano y barra gráfica de horquilla en el tasador de 10 segundos) y **transiciones suaves en todas las pantallas** que respetan automáticamente la preferencia del dispositivo para reducir animaciones (`prefers-reduced-motion`).

La plataforma mantiene **exclusivamente dos roles de cuenta**:

1. **Usuario (`user`):**
   - Puede explorar todos los vehículos publicados y visibles (`published`).
   - **No tiene acceso en ningún caso a vehículos en estado de borrador (`draft`)**.
   - Puede guardar vehículos de interés en su espacio privado, comparar unidades sin cambiar de pantalla, consultar cuotas e impuestos orientativos y enviar consultas sobre cualquier vehículo publicado.
   - Puede **enviar solicitudes al administrador para publicar coches o motocicletas**, las cuales quedan en estado **«Pendiente de aprobación»** hasta ser revisadas y aprobadas por un administrador antes de su publicación.
2. **Administrador (`admin`):**
   - Dispone de **acceso total a toda la plataforma** tras verificar su segundo factor MFA.
   - Visualiza en la parte superior de la página una **barra negra inspirada en XenForo** con información **exclusivamente funcional** desplazada a la izquierda (sin detalles técnicos) y el botón independiente **«Administración»** (siempre con caja roja transparente y texto blanco, inmune a los cambios globales de estilo) situado en el extremo derecho.
   - Puede **ver vehículos en borrador (`draft`), editar cualquier elemento, eliminar cualquier elemento, aprobar o rechazar solicitudes de publicación, sancionar o suspender usuarios y gestionar sus cuentas**, además de personalizar el **100 % de la aplicación**.

---

## 2. Navegación principal simplificada y pie de página minimalista

La cabecera superior y el pie de página se han depurado para evitar botones duplicados y sobrecarga visual:

- **Logotipo VÉRTICE Motors:** vuelve siempre a la portada principal.
- **Catálogo · Coches · Motos · Sobre VÉRTICE · Ayuda:** accesos simétricos de navegación principal (*sin enlace directo a Favoritos en la barra superior*, ya que los vehículos guardados se gestionan ordenadamente dentro de **«Mi cuenta → Guardados»**).
- **Comparador:** abre directamente el **modal interactivo de comparación** desde cualquier pantalla, mostrando el contador de vehículos seleccionados (`1` a `3`).
- **Zona de cuenta:**
  - Sin sesión iniciada: **«Acceder»** y **«Solicitar publicación»**.
  - Con sesión de **Usuario**: acceso directo a su perfil (**«Mi cuenta»**) y botón de cierre de sesión.
  - Con sesión de **Administrador**: en la cabecera principal aparecen su perfil y cierre de sesión, mientras que el botón independiente **«Administración»** (caja roja transparente con texto blanco) se ubica en el extremo derecho de la barra superior negra exclusiva del administrador.
- **Pie de página minimalista:** concentrado estrictamente en el **contacto directo** (teléfono, correo electrónico, dirección y horario), los **enlaces legales e institucionales** y la nota de copyright del operador.

---

## 3. Búsqueda y filtrado ágil en el catálogo

1. Entra en **«Catálogo»** o explora desde la portada principal mediante el **panel de búsqueda dual** (**«Buscar por modelo»** o **«Por cuota mensual»**, que calcula en servidor qué importe máximo de vehículo puedes comprar descontando ya cambio de nombre e ITP autonómico y filtra el catálogo en un clic, acompañado de su banda de garantías técnicas en vivo), el **recorrido guiado paso a paso** (**«Quiero comprar con seguridad»** / **«Quiero vender mi vehículo»**), los portales interactivos de segmento (**Coches** y **Motocicletas**), las **colecciones editoriales curadas** (*Destacados*, *Recién llegados*, *Oportunidades*, *Deportivos* e *Híbridos y eléctricos*), los accesos rápidos a **marcas activas con precio de partida** o el **tasador orientativo de 10 segundos** (**«¿Piensas vender tu coche o moto? Tásalo en 10 segundos»**), donde también eliges el **combustible a tasar**, visualizas el medidor de posicionamiento (*Liquidez rápida · Punto óptimo · Máximo mercado*) y pasas en un toque a tu solicitud de publicación con todos los datos —incluida la motorización— precargados.
2. En el catálogo, combina las píldoras de segmento con **contadores en vivo del servidor** (*Todos*, *Coches (N)*, *Motos (N)*), la banda horizontal **«Rebajas recientes verificadas»** (cuando existen bajadas de precio auditadas en fichas publicadas) y los **atajos táctiles de compra rápida** (*Etiqueta ECO*, *Etiqueta 0 Emisiones*, *Automáticos*, *Cuota ≤ 350 €/mes*, *Hasta 35.000 €*, *Menos de 25.000 km*) o filtra de forma inmediata (sin recargas innecesarias) por:
   - **Búsqueda libre** (marca, modelo, localidad o frase descriptiva, con opción **«Interpretar con lenguaje natural»** para traducir consultas cotidianas a filtros estructurados),
   - **Categoría** (*Coches* o *Motos*),
   - **Marca**, **Modelo**, **Combustible**, **Transmisión**, **Etiqueta DGT** (*0 Emisiones*, *ECO*, *C*, *B*), **Provincia**, **Tu ciudad (cercanía)** y **Radio máximo** (*50 km*, *150 km*, *300 km* o *500 km* calculados en servidor mediante distancia geodésica real, mostrando en cada tarjeta si la unidad está en tu localidad o a cuántos kilómetros), **Precio mínimo/máximo**, **Cuota máx. (€/mes)**, **Año mínimo** o **Kilometraje máximo**.
   - Además, cada tarjeta del catálogo muestra navegación fotográfica directa sin salir del listado (**deslizamiento táctil o flechas «Foto anterior / siguiente» con indicador `1 / N`** cuando la unidad cuenta con varias fotografías), la distancia desde tu ciudad cuando filtras por cercanía y el **termómetro de posicionamiento de precio frente al mercado** (*Gran oportunidad*, *Buen precio*, *Precio en mercado* o *Configuración exclusiva*).
3. Despliega opcionalmente el **«Asistente de recomendación»** (uso habitual, cuota orientativa y acceso ZBE) o pulsa **«Calcular mi presupuesto mensual»** para que el servidor calcule el **precio máximo real del vehículo** descontando cambio de nombre e impuestos autonómicos y te permita aplicar **«Filtrar catálogo hasta este importe»** en un solo toque.
4. Alterna en cualquier momento entre **«Vista galería»** (tarjetas fotográficas editoriales) y **«Vista compacta»** (filas panorámicas en escritorio para escanear rápidamente precio, cuota, etiqueta DGT y kilometraje), guarda cualquier combinación activa mediante **«Guardar alerta de búsqueda»** u ordénala por *Más recientes*, *Menor precio*, *Mayor precio* o *Menor kilometraje*. Además, en la portada principal se muestra automáticamente la bandeja **«Vistos recientemente»** (con opción **«Borrar historial reciente»**) para retomar al instante las últimas fichas publicadas que hayas consultado en la sesión.

---

## 4. Comparador interactivo mediante modal y ventana emergente

El comparador está diseñado para **no obligarte a cambiar de pantalla** mientras exploras el catálogo o revisas una ficha:

1. Pulsa **«Comparar»** en cualquier tarjeta o ficha de vehículo.
2. En las pantallas de catálogo y escaparate aparece una barra inferior discreta con tus unidades seleccionadas; también puedes abrirlo en cualquier momento pulsando **«Comparador»** en la cabecera.
3. Dentro de la **ventana modal del comparador** (con bloqueo de desplazamiento de fondo) o en **`/comparar`**:
   - Pulsa **«+ Añadir vehículo»** para abrir un **pop-up de búsqueda instantánea** e incorporar otro coche o motocicleta (hasta 3 unidades) sin cerrar el modal ni salir de tu ruta actual.
   - Selecciona tu **Comunidad Autónoma**, tu perfil de **kilómetros al año** (`10.000` a `35.000 km`), el **horizonte de uso** (`3`, `5` u `8 años`) y tu **Prioridad** (*Equilibrio global*, *Menor coste total*, *Prestaciones y potencia* o *Ciudad y etiqueta DGT*) para que el servidor corone automáticamente la **«Opción recomendada»**, asigne el índice de **`Encaje XX/100`** a cada unidad y calcule el **precio llave en mano** (con ITP autonómico o IVA y tasa DGT), la **cuota mensual orientativa**, el **gasto anual estimado**, el **desembolso total multi-año** y la **relación €/CV**, resaltando en verde la opción más ventajosa en cada apartado.
   - Activa **«Solo diferencias»** para ocultar las filas idénticas o retira cualquier vehículo con un clic en **«Quitar»**.

---

## 5. Ficha de vehículo y calculadoras orientativas bajo demanda

Cada ficha presenta primero el **título principal (`h1`), localidad y precio**, seguidos de la galería ampliable (con bloqueo de desplazamiento de fondo, navegación con flechas `←` / `→` y cierre con tecla `Escape`), ficha técnica con distintivo ambiental DGT, consumo WLTP orientativo y **termómetro transparente de precio frente al segmento** (con importe de referencia y explicación en lenguaje llano), botón **«Compartir enlace»** (compartición nativa en móvil o copia inmediata al portapapeles) y formulario directo de contacto.

Para evitar saturar la vista inicial, las herramientas avanzadas se despliegan únicamente bajo demanda:

- **Preparar propuesta económica (en la tarjeta de contacto):** simulador de negociación calculado al 100 % en servidor donde puedes indicar tu **importe propuesto**, **modalidad de pago** (*Contado inmediato*, *Financiación* o *Vehículo a cambio*) y **plazo estimado de cierre**; al pulsar **«Evaluar propuesta en servidor»**, recibes al instante la valoración de encaje comercial (*Precio firme de publicación*, *Propuesta competitiva*, *Propuesta en margen de negociación* o *Oferta alejada del precio solicitado*), el **total llave en mano con impuestos autonómicos** y el botón **«Rellenar consulta con esta propuesta»**, que redacta un mensaje formal y cortés listo para enviar al anunciante en un clic.
- **Calcular cuota orientativa:** simulador financiero conectado al servidor (entrada, plazo, TIN/TAE, **barra visual de reparto real de la operación** —*Entrada*, *Capital* e *Intereses y comisión* calculados al 100 % en servidor—, comparativa a 36/60/84 meses, comparativa Contado vs. Financiado, simulación de **entrega de tu vehículo actual como parte de pago** y comprobador **«Comprobar encaje en mis ingresos»**, que suma cuota y mantenimiento real frente a tus ingresos netos mensuales para indicarte si la compra es holgada, asumible o exigente).
- **Calcular gastos de transferencia:** cálculo autonómico oficial de ITP o IVA y tasa DGT en servidor, con tabla desplegable **«Comparar impuesto por Comunidad Autónoma»** (que compara en vivo el tipo ITP, impuesto y precio llave en mano en todas las comunidades configuradas y permite **«Aplicar»** cualquiera en un clic), **coste anual estimado de mantenimiento y uso**, **comprobación urbana ZBE / estacionamiento regulado por ciudad**, **«Proyección de valor futuro y depreciación»** (valor estimado a 1, 3 y 5 años, porcentaje de retención de valor y depreciación neta mensual según tu kilometraje anual) y **«Calcular recogida o envío a mi ciudad»** (estimación logística en servidor con coste orientativo de *Recogida personal*, *Portavehículos abierto* y *Transporte cubierto*, incluidos suplementos insulares y plazos estimados en días laborables).
- **Solicitar cita:** elección rápida entre próximos huecos libres en servidor o fecha/hora personalizada.
- **Guía de revisión:** puntos de inspección específicos según motorización y preguntas recomendadas insertables con un clic en el formulario de contacto.
- **Resumen para guardar:** ficha clara en texto llano lista para copiar al portapapeles, descargar en `.txt` o **«Imprimir ficha»** (con diseño limpio para impresión o guardado en PDF), junto con el desplegable **«Ver hoja de compra segura paso a paso»** y el estudio **«Generar borrador de contrato o reserva»**, que redacta en servidor un **Contrato privado de compraventa** conforme al Código Civil y normativa DGT o un **Acuerdo de señal y reserva** con importe pactado, desglose fiscal autonómico y descarga inmediata en `.txt`.
- **Reportar incidencia en anuncio** cuando dicho módulo está habilitado.
- Si accedes como **Administrador**, dispones además en la propia ficha de controles directos para **Editar vehículo** (incluyendo estado `published` / `draft`) o **Eliminarlo**.

---

## 6. Área privada del Usuario: solicitudes de publicación, consultas, citas, guardados y privacidad RGPD

En **`/mi-cuenta`**, la persona con rol **Usuario** dispone de cinco apartados claros:

1. **Mis solicitudes:** muestra una cuadrícula resumen compacta (publicados, en revisión, guardados en favoritos y un acceso directo interactivo **«Consultas nuevas»** que lleva en un toque a la bandeja de mensajes, sin exponer jamás borradores al rol `Usuario`), consulta cada solicitud enviada junto a su **etiqueta de posicionamiento de precio en mercado**, ofrece diagnóstico bajo demanda (**«Analizar calidad»**), permite editar en línea precio (con **«Simular impacto del precio»**), kilometraje, descripción y **galería de fotografías** (añadir o eliminar imágenes sincronizando la portada automáticamente), pausar/reanudar, marcar como vendido o retirar un anuncio, exportar su listado en CSV e **«Importar lote CSV»** (con botón **«Descargar plantilla CSV»**) para cargar varios vehículos de una sola vez.
2. **Solicitar publicación:** estudio de publicación estructurado en dos paneles (compatible con precarga automática desde el tasador de portada) con filtrado automático de marcas y modelos por segmento (**Coche** o **Motocicleta**), campos numéricos emparejados en dos columnas en teléfono móvil (*Precio y Año*, *Kilometraje y Potencia*, *Combustible y Transmisión*, *Provincia y Localidad*) para reducir el desplazamiento vertical, **«Calcular horquilla orientativa»** de mercado aplicable en un clic, simulador desplegable **«Calcular cuánto recibiré limpio»** (que resta en servidor cualquier préstamo o reserva pendiente y gastos opcionales de puesta a punto/ITV, mostrando el importe neto en cuenta junto a la cuota mensual y el precio llave en mano que verán los compradores), color exterior, subida múltiple de fotografías (limpiando metadatos EXIF de ubicación automáticamente) y un panel lateral **«Vista previa en vivo»** con **medidor de completitud (`% listo`)** que muestra en tiempo real cómo se verá la tarjeta del vehículo en el escaparate a medida que rellenas cada dato.
3. **Guardados:** listado privado de vehículos marcados como favoritos (con botón directo **«Comparar guardados»** cuando tienes 2 o más favoritos para abrirlos frente a frente en un clic) y gestión de **alertas de búsqueda guardadas** (activar/pausar, abrir resultados o eliminar con un clic).
4. **Consultas y citas:** bandeja unificada que prioriza en primer plano las **consultas y solicitudes de visita recibidas sobre anuncios propios** (confirmar o rechazar citas y utilizar las **respuestas rápidas redactadas en servidor** —*«Invitar a visita»*, *«Proponer contraoferta»*, *«Confirmar estado»* o *«Aceptar condiciones»*— para contestar al interesado con un mensaje formal y cortés en un solo toque), seguida de las citas programadas como comprador (con botón directo **«Añadir al calendario (.ics)»** tanto para comprador como para propietario, compatible con el calendario del teléfono móvil o del ordenador), respuestas recibidas y avisos recientes de la cuenta (que se marcan automáticamente como leídos al pulsar **«Abrir»**).
5. **Perfil y seguridad:** edición de datos personales, tarjeta **«Cambiar contraseña»** (que actualiza la clave, renueva la sesión actual y **cierra de inmediato todas las demás sesiones abiertas en otros dispositivos**), cierre individual o masivo de sesiones activas, gestión de **códigos MFA de respaldo** (con botón **«Copiar códigos»**), **descarga inmediata de datos personales en formato JSON (portabilidad RGPD)** y solicitud voluntaria de baja con anonimización de cuenta.

---

## 7. Panel de Administrador: estación ejecutiva, operaciones en lote y blindaje MFA

Al iniciar sesión con el rol **Administrador** (`admin`) y superar la doble verificación (MFA):

- **Barra superior negra permanente tipo XenForo:** visible de forma **fija en el extremo superior de todas las páginas** únicamente para el administrador (permanece anclada junto a la cabecera principal de la aplicación al desplazarse hacia abajo tanto en ordenador como en teléfono móvil). Muestra en el lado izquierdo métricas exclusivamente funcionales (*estado operativo, vehículos publicados y en borrador, solicitudes pendientes y usuarios activos/sancionados*, deslizable horizontalmente en una sola línea compacta en móvil) y sitúa siempre a la derecha el botón independiente **«Administración»** (caja roja transparente con texto blanco).
- **Experiencia móvil prioritaria en toda la plataforma:** diseño optimizado para teléfonos móviles (`360–430 px`) con **gestos táctiles nativos de deslizamiento lateral (`swipe`) y contador `1 / N` en la galería fotográfica** de cada vehículo (tanto en la tarjeta principal como a pantalla completa), resúmenes financieros y de gastos de transferencia en **cuadrícula compacta `2×2`** con autocentrado de herramientas y margen seguro bajo la cabecera fija, barra fija de acciones rápidas en la ficha (**precio, «Cita» y «Consultar»** al alcance del pulgar), menú móvil y diálogos administrativos con bloqueo de desplazamiento de fondo, píldoras rápidas de segmento (**Todos, Coches, Motos**) y pie de acción en los filtros del catálogo (**«Restablecer filtros»** + **«Ver resultados (N)»** que pliega el panel de inmediato), comparador con **columna izquierda fija («Especificación»)** al desplazar lateralmente entre coches y barra inferior compacta de dos líneas que nunca tapa el pie de página ni los botones rápidos de la ficha, formulario de inicio de sesión y registro con verificador visual de requisitos de contraseña y enlaces legales directos en **`/acceso`**, navegación horizontal táctil con teléfono clicable (`tel:`) en las páginas informativas **`/p/:slug`**, filtros por tema en una sola fila deslizable y botón rápido **«Limpiar»** en **`/ayuda`**, pestañas deslizables con autocentrado automático en **`/mi-cuenta`** y carriles horizontales táctiles con degradado lateral de indicación y **barra flotante inferior de guardado/publicación rápida** en **`/panel-admin`** (con campos de formulario a `16 px` que evitan el zoom involuntario en iOS y suelo tipográfico mínimo de `12 px`).
- **Cabecera ejecutiva y paleta rápida (`Ctrl+K` / `⌘K`):** en **`/panel-admin`**, la barra de mando superior presenta el estado MFA verificado, la cuenta atrás en vivo de la **confirmación reforzada** para operaciones sensibles, el acceso rápido **«Ir a… (Ctrl+K)»** (con trampa de foco por teclado y restauración automática del foco al cerrar) para saltar al instante a cualquier módulo, vehículo o cuenta, y el botón **«Bloquear consola»** en un clic para proteger el puesto antes de ausentarse.
- **Navegación lateral agrupada con contadores en vivo:** organiza los módulos en *Operación comercial* (`Resumen comercial`, `Revisión de anuncios`, `Avisos de usuarios`), *Tienda y contenidos* (`Personalización y reglas`, `Características y marcas`, `Páginas informativas y ayuda`) y *Gobernanza y protección* (`Cuentas de usuarios`, `Protección y sesiones`, `Aviso interno exclusivo`).
- **Resumen comercial e inteligencia operativa (`?tab=analytics`):** muestra indicadores ejecutivos de stock y valor de cartera, la banda **«Salud del catálogo y calidad de fichas»** (destacados en portada, publicados sin fotografías, marcas y características activas), la **«Cola prioritaria pendiente de revisión»**, el **«Pulso reciente de actividad»** administrativa y la **«Bandeja comercial de consultas y citas»** bajo demanda (**«Consultar bandeja comercial»**), desde donde el administrador puede **«Confirmar cita»**, **«Marcar realizada»** una visita confirmada, **«Cancelar cita»**, **«Marcar atendida»** cualquier consulta pendiente, abrir el vehículo afectado o **«Exportar bandeja CSV»**.
- **Moderación avanzada, esquema filtrable e inspección rápida:** permite filtrar por estado, categoría, preparación comercial y texto, abrir el cajón lateral **«Inspeccionar ficha»** (con bloqueo de desplazamiento de fondo, cerrable con `Escape`, **campo directo de nota para el vendedor** al solicitar corrección, **«Pasar a borrador»** en anuncios publicados y acción directa **«Destacar en portada»**), **seleccionar múltiples anuncios** para aprobar, **«Destacar seleccionados»**, **«Quitar destacado»**, devolver para corrección o mover a borrador en lote, exportar el listado filtrado a **CSV** y buscar al instante marcas o características activas desde **«Características y marcas»**.
- **Avisos de usuarios, páginas informativas y documento interno:** filtrado rápido de incidencias abiertas o resueltas con enlace directo **«Ver anuncio afectado»**, plantillas de **notas rápidas de resolución**, opción de **«Confirmar y retirar anuncio»** en un solo paso y **«Exportar avisos CSV»**; creación y **filtrado instantáneo de páginas informativas personalizadas**, control de visibilidad, **«Vista previa»** formateada en tiempo real y **confirmación en dos pasos antes de eliminar cualquier página personalizada** (protegiendo siempre contra borrado accidental las páginas legales obligatorias); ocultación temporal (**«Ocultar en tienda»**) y confirmación en dos pasos antes de retirar preguntas frecuentes; y en **«Aviso interno exclusivo»**, consulta e incorporación en un clic de versiones históricas al editor antes de confirmar con doble verificación.
- **Gestión de cuentas, cuarentena automática y sesiones:** filtrado por perfil o suspensión, motivo de sanción personalizable, pausa automática de los anuncios activos o pendientes del vendedor al suspender su cuenta, **invalidación automática de todas las sesiones activas de un usuario en cuanto cambia su rol o privilegios**, **«Cerrar sesiones»** de forma remota, exigencia de confirmación reforzada antes de suspender o eliminar a otro administrador (con protección contra bloqueo del último administrador activo) y exportación del directorio en **CSV**.
- **Módulo «Protección y sesiones» (`?tab=security`) y confirmación reforzada con código de respaldo:** panel ejecutivo con **«Índice de blindaje activo»** acompañado de recomendaciones preventivas contextuales, regeneración de **códigos MFA de respaldo** con botones para **copiar al portapapeles** o **descargar resguardo (`.txt`)**, control de equipos propios y listado en vivo de **«Puestos administrativos conectados en la tienda»** con **revocación individual en dos pasos y confirmación reforzada (`Revocar puesto` → `Confirmar desconexión`)**, ventana de **confirmación de seguridad** accesible por teclado (`Escape` y trampa de foco) compatible tanto con código TOTP de 6 dígitos como con **«Usar código de respaldo»** de un solo uso, protocolo **«Respuesta rápida ante incidentes»** (cierre global de demás sesiones conectadas y **«Escudo de modo solo lectura»** en un clic sin perder borradores pendientes), verificación de integridad del historial de actividad y listado de intentos denegados.

---

## 8. Personalización del 100 % de la aplicación (colores, formas e interfaz de textos)

Desde **`/panel-admin?tab=config`**, el administrador puede configurar y publicar cambios en vivo sobre el **100 % de la plataforma** sin tocar código ni editar JSON crudo:

1. **Paletas curadas de un clic, estudio en vivo de contraste WCAG 2.2 AA y respaldo auditado:** barra **«Estilos curados listos para aplicar»** (*Esmeralda Obsidiana*, *Platino Nocturno*, *Oro Gran Turismo* y *Marfil Editorial*) combinada con selectores visuales y códigos HEX editables, **«Vista en vivo de identidad y contraste»** (con medidores automáticos de ratio **≥ 4,5:1**), descarga en un clic de **«Descargar respaldo»** (acotada a las secciones permitidas y registrada en auditoría), buscador rápido de campos por área e indicador de cambios locales con botón **«Restablecer área»**.
2. **Formas, tipografías y estilos visuales:** radio de bordes (*Recto*, *Precisión*, *Suave*, *Píldora*), estilo de botones (*Sólido*, *Píldora*, *Contorno*), tipografías de titulares, lectura y cifras tabulares, definición de bordes, profundidad de sombras, densidad visual y anchura máxima de contenedor.
3. **Todos los textos de la aplicación (modificables o eliminables):** cada titular, subtítulo, texto de botones, etiquetas de interfaz (`ui_labels`), enlaces validados y páginas informativas puede **modificarse libremente o vaciarse con un clic («Vaciar texto»)**; cuando un texto se deja vacío, la interfaz oculta limpiamente ese texto sin dejar huecos rotos ni valores forzados (manteniendo únicamente independiente el botón rojo/blanco **«Administración»**).

---

## 9. Seguridad de canal cifrado y protección de datos

- **Canal cifrado extremo a extremo en capa de aplicación:** intercambio efímero `ECDH P-256` + `HKDF-SHA256` + `AES-256-GCM` con protección anti-replay, correlación por petición (`X-Vertice-Request-Id`) y prueba de posesión `HMAC-SHA256`.
- **Sesiones seguras, validación de enlaces y blindaje administrativo:** cookies `HttpOnly` + `SameSite=Lax` + protección CSRF y cabeceras `no-store` / `Cross-Origin-Opener-Policy: same-origin` en rutas privadas; cero tokens de autenticación en `localStorage`; bloqueo en servidor de esquemas URI peligrosos u ofuscados y redirecciones abiertas en menús y contenidos; neutralización anti-inyección de fórmulas en todas las exportaciones CSV; regeneración de identificador de sesión al confirmar privilegios; bloqueo automático de la consola tras inactividad configurable y revocación inmediata ante discrepancia anómala de navegador.
- **Cadena de auditoría inmutable y exportable:** registro encadenado con `SHA-256` (incluyendo tanto operaciones autorizadas como intentos administrativos denegados y exportaciones de actividad), filtrable por ámbito/estado/texto, descargable mediante **«Exportar actividad CSV»** por canal cifrado y verificable desde **«Protección y sesiones»**, **«Resumen comercial → Comprobar integridad de auditoría»** o mediante `manage.py verify_audit_chain`.
