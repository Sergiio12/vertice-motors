# Informe de Auditoría Visual UI/UX (Antes vs. Después) y QA Integral — VÉRTICE Motors

**Fecha de verificación:** 29 de octubre de 2026  
**Rama verificada:** `arena/d42a0358-vertice-motors`  
**Entorno auditado:** Aplicación web desplegada en vivo (`Website` en `0.0.0.0:5173` con proxy a `API server` en `127.0.0.1:8000`) y auditada con navegador Chromium real (`1440×920` escritorio y `390×844` móvil Retina).

---

## 1. Resumen Ejecutivo de Resultados de QA

| Categoría de Verificación | Herramienta / Método Real Ejecutado | Resultado Verificado |
| :--- | :--- | :--- |
| **Suite Backend (TDD, Criptografía, Negocio, Aislamiento Funcional Admin, Concesionarios y CMS 100 % Servidor)** | `pytest` (Django 5.2 + DRF + AES-256-GCM + ECDH P-256) | **82 / 82 pruebas superadas** (`0` fallos) |
| **Suite Frontend (TDD, Flujos Comerciales, Admin 100 % Funcional, Tema Persistente, Edición Vendedor, WCAG)** | `vitest` + Testing Library + `axe-core` | **50 / 50 pruebas superadas** (`19/19` suites · **132/132 total**) |
| **Compilación de Producción** | `tsc -b && vite build` | **Compilación limpia** (`0` errores TypeScript) |
| **Auditoría de Anti-patrones UI y Contraste Real** | `npx impeccable detect` sobre Chromium en vivo (`/`, `/comparar`, `/concesionarios`, `/concesionario/...`, `/p/...`, `/ayuda`) y `frontend/src` (51 archivos) | **`0` anti-patrones · `0` avisos tipográficos o de contraste** |
| **Accesibilidad WCAG 2.2 AA en Navegador Real** | `axe-core` inyectado en Chromium sobre **36 vistas públicas, privadas y subsecciones administrativas** (Modo Oscuro y Modo Claro) | **`0` violaciones WCAG** en todas las vistas y ambos temas |
| **Salud de Consola, Red e Imágenes en Vivo** | Chromium CDP (`console`, `pageerror`, respuestas HTTP, `naturalWidth`) | **`0` errores consola · `0` errores HTTP · `0` imágenes rotas** |
| **Diseño Responsivo y Desbordamiento Horizontal** | Medición `scrollWidth - innerWidth` en `1440×920` y `390×844` | **`0 px` de desbordamiento** en todas las vistas auditadas |
| **Seguridad E2E, Cookies, Aislamiento Legal y Aislamiento Técnico Admin** | Flujo E2E Chromium (Visitante, Comprador, Vendedor, Superadmin MFA) | **`100 %` de peticiones API firmadas (`X-Vertice-Request-MAC`) y cifradas (`AES-256-GCM`), `0` fugas técnicas al administrador, `0` tokens en `localStorage`, `0` fugas de aviso interno** |
| **Análisis Estático y Auditoría de Dependencias** | `ruff`, `bandit -ll`, `pip-audit`, `npm audit --omit=dev`, `manage.py verify_audit_chain` | **`0` hallazgos SAST · `0` vulnerabilidades conocidas · Cadena SHA-256 íntegra** |

---

## 2. Comparativas Visuales Pantalla por Pantalla («Antes y Después»)

Todas las capturas individuales se encuentran archivadas en `docs/capturas-qa/antes/`, `docs/capturas-qa/despues/` y las láminas comparativas lado a lado en `docs/capturas-qa/comparativas/`.

### 2.1. Portada Principal y Hero Comercial (`/` · `1440×920`)
- **Diagnóstico Antes:** El botón «Buscar» saltaba a una segunda fila dejando medio recuadro vacío; la fotografía principal carecía de pie editorial; la sección de selección destacada mostraba 4 tarjetas en rejilla de 3 columnas (dejando 2 huecos vacíos en la segunda fila); los números de 4 cifras se mostraban sin punto de miles (`9400 km`, `1805 €`) y los botones de comparación solo mostraban un icono sin texto para usuarios no expertos.
- **Mejora Después:** Barra de búsqueda rápida alineada en una sola fila equilibrada; tarjeta de portada con pie de exposición verificada y contador de stock activo; cuadrícula de **6 vehículos destacados** (2 filas completas de 3 columnas); formato numérico español universal con separador de miles (`9.400 km`, `1.805 €/mes`); etiquetas ambientales claras (`DGT CERO Emisiones`, `DGT ECO`, `DGT C`) y botón explícito **«Comparar»** en cada tarjeta.

![Comparativa Antes y Después — Portada Principal](capturas-qa/comparativas/01-portada-antes-despues.png)

---

### 2.2. Catálogo de Vehículos y Filtros E-Commerce (`/catalogo` · `1440×920`)
- **Diagnóstico Antes:** Un bloque horizontal de 15 campos de filtro ocupaba toda la mitad superior de la pantalla, de modo que **no se veía ningún vehículo sin hacer scroll**.
- **Mejora Después:** Arquitectura e-commerce profesional con **columna lateral izquierda fija (`280px`)** para refinar criterios y **cuadrícula inmediata de vehículos a la derecha**, mostrando fotografías, precios al contado, cuotas orientativas del servidor y etiquetas DGT desde el primer vistazo. En móvil, los filtros se pliegan automáticamente en un panel desplegable limpio.

![Comparativa Antes y Después — Catálogo de Vehículos](capturas-qa/comparativas/02-catalogo-antes-despues.png)

---

### 2.3. Ficha Detallada de Vehículo y Calculadoras 100 % Backend (`/vehiculo/:slug` · `1440×920`)
- **Diagnóstico Antes:** La columna derecha carecía de cuota mensual orientativa junto al precio y obligaba a desplazarse hacia abajo para localizar el formulario de contacto o cita; bajo la galería no existía un resumen rápido de datos clave.
- **Mejora Después:** Franja ejecutiva de 4 indicadores bajo la galería (**Año · Kilometraje · Potencia · Transmisión**); precio al contado acompañado de la cuota mensual calculada en servidor (`Desde 1.805 €/mes`) y botón principal **«Contactar o reservar prueba»** visible sin hacer scroll; selectores de pestañas tipo píldora en el bloque de calculadoras oficiales (100 % servidor: ITP/IVA autonómico, Contado vs. Financiado, TCO anual y entrega de vehículo usado).

![Comparativa Antes y Después — Ficha de Vehículo](capturas-qa/comparativas/03-ficha-vehiculo-antes-despues.png)

---

### 2.4. Comparador Lado a Lado con Persistencia (`/comparar` · `1440×920`)
- **Diagnóstico Antes:** La selección del comparador vivía únicamente en memoria volátil de React (se perdía al recargar la página) y empleaba un borde lateral decorativo tipo pestaña (`border-left`) sobre el resumen.
- **Mejora Después:** Persistencia segura en `sessionStorage` de los resúmenes públicos seleccionados (sobrevive a recargas y navegación directa sin almacenar ningún dato sensible ni token), resumen objetivo limpio con sello de recomendación del servidor y resaltado automático del mejor precio, menor cuota mensual y menor gasto anual.

![Comparativa Antes y Después — Comparador](capturas-qa/comparativas/04-comparador-antes-despues.png)

---

### 2.5. Red Nacional de Concesionarios Verificados (`/concesionarios` · `1440×920`)
- **Diagnóstico Antes:** El directorio mostraba una única tarjeta aislada en el tercio izquierdo con dos columnas vacías a la derecha y botones secundarios discretos.
- **Mejora Después:** Red nacional equilibrada en 3 columnas (**Madrid**, **Barcelona** y **Cáceres / Extremadura**) con monogramas corporativos en verde bosque, horarios de atención comercial, precio y cuota mínima formateados desde servidor y botón principal **«Ver exposición»**.

![Comparativa Antes y Después — Concesionarios](capturas-qa/comparativas/05-concesionarios-antes-despues.png)

---

### 2.6. Exposición Oficial de Concesionario (`/concesionario/:slug` · `1440×920`)
- **Diagnóstico Antes:** Las tarjetas del inventario del concesionario heredaban etiquetas sobre foto con opacidad translúcida, kilometrajes de 4 cifras sin punto y botón de comparar sin texto.
- **Mejora Después:** Cabecera institucional de concesionario verificado con métricas auditadas (unidades activas, precio desde contado, cuota orientativa y 100 % tasa de respuesta) e inventario con tarjetas de alto contraste WCAG AA.

![Comparativa Antes y Después — Exposición de Concesionario](capturas-qa/comparativas/06-exposicion-concesionario-antes-despues.png)

---

### 2.7. Guía Práctica Paso a Paso para Cualquier Usuario (`/ayuda` · `1440×920`)
- **Diagnóstico Antes:** Listas de pasos con bordes laterales repetitivos que recargaban la lectura.
- **Mejora Después:** Cabecera de bienvenida en lenguaje cotidiano con buscador instantáneo de dudas, filtros por tarea (*Comprar*, *Vender*, *Citas y mensajes*, *Gastos y cuotas*, *Mi cuenta y seguridad*) y listas numeradas limpias pensadas para personas sin conocimientos técnicos.

![Comparativa Antes y Después — Guía de Uso](capturas-qa/comparativas/07-guia-ayuda-antes-despues.png)

---

### 2.8. Acceso, Registro y Verificación MFA (`/acceso` · `1440×920`)
- **Diagnóstico Antes:** Una tarjeta estrecha de `480px` flotando sola en mitad de un lienzo oscuro vacío y campos sin textos de ejemplo ni botón para mostrar la contraseña.
- **Mejora Después:** Composición equilibrada en **dos columnas**: panel informativo de ventajas y garantías de privacidad RGPD a la izquierda y tarjeta de acceso/registro/MFA a la derecha con placeholders claros y conmutador accesible **Mostrar / Ocultar contraseña** (`44×44px`).

![Comparativa Antes y Después — Acceso y Registro MFA](capturas-qa/comparativas/08-acceso-mfa-antes-despues.png)

---

### 2.9. Portal Personal del Vendedor y Comprador (`/mi-cuenta` · `1440×920`)
- **Diagnóstico Antes:** Las filas de vehículos publicados por el vendedor no mostraban miniatura fotográfica ni ciudad, dificultando identificar cada unidad de un vistazo.
- **Mejora Después:** Filas enriquecidas con **miniatura fotográfica `76×54px`**, año, ubicación, estado editorial, asistente de calidad comercial (puntuación `0–100` calculada en servidor) y simulador de impacto de cambio de precio.

![Comparativa Antes y Después — Mi Cuenta Vendedor](capturas-qa/comparativas/09-mi-cuenta-vendedor-antes-despues.png)

---

### 2.10. Gestión Comercial de la Tienda — Personalización 100 % Funcional (`/panel-admin` · `1440×920`)
- **Diagnóstico Antes:** El panel exponía códigos de permiso internos (`Permiso requerido: config.edit_visual`), cajas de texto hexadecimal crudas (`#0A0D0B`) y 14 secciones que mezclaban ajustes comerciales con infraestructura técnica.
- **Mejora Después:** Consola **«Gestión Comercial de la Tienda»** 100 % funcional: **12 áreas exclusivamente de negocio** sin una sola mención a permisos crudos, infraestructura ni códigos internos, selectores cromáticos visuales de `44×44px` con validación automática de contraste en servidor, porcentaje de ITP editable por Comunidad Autónoma y comparador de cambios pendientes en español llano.

![Comparativa Antes y Después — Consola de Administración](capturas-qa/comparativas/10-panel-admin-antes-despues.png)

---

### 2.11. Experiencia Móvil — Portada Principal (`/` · `390×844`)
- **Diagnóstico Antes:** En pantallas móviles de `390px`, el teléfono superior se partía en 3 líneas (`+34 910 / 608 / 420`), el nombre `VÉRTICE Motors` se dividía en 2 renglones y los selectores `Coches y Motc` / `Todas las marc` quedaban truncados a media palabra.
- **Mejora Después:** Franja superior con teléfono en línea continua, cabecera compacta sin desbordamiento horizontal (`0 px` incluso con el contador del comparador activo) y controles táctiles de ancho completo legibles al 100 %.

![Comparativa Antes y Después — Móvil Portada](capturas-qa/comparativas/11-movil-portada-antes-despues.png)

---

### 2.12. Experiencia Móvil — Catálogo Responsivo (`/catalogo` · `390×844`)
- **Diagnóstico Antes:** Al abrir el catálogo en el móvil aparecían los 15 filtros desplegados empujando todos los coches varias pantallas hacia abajo.
- **Mejora Después:** Los filtros avanzados se mantienen recogidos bajo el botón **«Mostrar filtros»** en móvil, priorizando el asesor guiado en 3 pasos, el buscador en lenguaje natural y las etiquetas rápidas DGT con `0 px` de desbordamiento lateral.

![Comparativa Antes y Después — Móvil Catálogo](capturas-qa/comparativas/12-movil-catalogo-antes-despues.png)

---

### 2.13. Páginas Informativas y Certificación VÉRTICE (`/p/garantia-y-certificacion` · `1440×920`)
- **Diagnóstico Antes:** Texto suelto sobre el fondo negro sin contenedor editorial, sin navegación entre páginas legales/informativas y sin llamada a la acción siguiente.
- **Mejora Después:** Navegación superior entre secciones institucionales (*Garantía y Certificación*, *Sobre VÉRTICE Motors*, *Aviso Legal*, *Política de Privacidad* y *Guía práctica*), tarjeta editorial de alta legibilidad y accesos directos al inventario verificado y a la red de concesionarios.

![Comparativa Antes y Después — Certificación y Páginas Legales](capturas-qa/comparativas/13-pagina-certificacion-antes-despues.png)

---

### 2.14. Ruta No Encontrada `404` con Recuperación Comercial Directa (`/ruta-inexistente` · `1440×920`)
- **Diagnóstico Antes:** Cualquier dirección URL inexistente o anuncio retirado renderizaba un rectángulo negro vacío entre la cabecera y el pie de página, dejando al comprador sin explicación ni camino de salida.
- **Mejora Después:** Página `404` comercial en español llano (*«No hemos encontrado esta página»*) con **buscador directo integrado al catálogo**, botón primario al inventario de vehículos, retorno a portada y enlace a la guía paso a paso.

![Comparativa Antes y Después — Ruta 404 con Recuperación Directa](capturas-qa/comparativas/14-ruta-404-antes-despues.png)

---

### 2.15. Ficha del Vehículo (Sección Media) — Evolución de Precio, Acceso Rápido y Comprobador de Economía Mensual 100 % Backend (`/vehiculo/:slug` · `1440×920`)
- **Diagnóstico Antes:** En *«Evolución verificada de precio»* la fuente numérica `IBM Plex Mono` no incluía el carácter Unicode `→`, dibujando un cuadrado roto (`174.500 € □ 168.900 €`); además, las cuatro calculadoras inferiores requerían mucho desplazamiento vertical y faltaba una orientación directa sobre si el coche encajaba en el sueldo mensual del comprador.
- **Mejora Después:** Icono vectorial `<ArrowRight />` nítido con precio anterior tachado y píldora **«Ahorro -5.600 €»**, barra de salto rápido (*¿Encaja en mi sueldo?*, *Impuestos ITP / DGT*, *Gasto anual de uso*, *Entregar mi vehículo*), **visor fotográfico ampliado (Lightbox modal accesible con teclado)** y nuevo **Comprobador de economía mensual 100 % en servidor** (`POST /api/v1/catalog/listings/<slug>/economy-check/`) que suma cuota financiera + mantenimiento mensual real (combustible/energía, seguro, revisiones e ITV) frente a los ingresos netos del usuario.

![Comparativa Antes y Después — Evolución de Precio y Comprobador de Economía Mensual](capturas-qa/comparativas/15-ficha-calculadoras-y-contacto-antes-despues.png)

---

### 2.16. Ficha del Vehículo (Sección Inferior) — Contención Simétrica del Panel de Contacto y Calculadoras (`/vehiculo/:slug` · `1440×920`)
- **Diagnóstico Antes:** Las sugerencias largas de preguntas rápidas ensanchaban la columna derecha de `.vm-detail-grid`, provocando que los campos *Nombre y apellidos*, *Correo electrónico*, *Teléfono* y el botón *Enviar consulta al vendedor* quedaran **recortados contra el borde derecho** de la pantalla; además, el selector *«Compra a particular (paga impuest...»* se cortaba.
- **Mejora Después:** Rejilla blindada con `minmax(0, 1.35fr) minmax(0, 0.95fr)` y `min-width: 0` en ambas columnas, chips de preguntas rápidas multilínea y texto claro *«Compra a particular (paga ITP)»*. Todos los campos y botones quedan 100 % contenidos dentro de su tarjeta con márgenes simétricos.

![Comparativa Antes y Después — Contención del Panel de Contacto e Impuestos](capturas-qa/comparativas/16-ficha-similares-y-confianza-antes-despues.png)

---

### 2.17. Mi Cuenta — Perfil, Dispositivos Abiertos en Lenguaje Llano y Privacidad RGPD (`/mi-cuenta` · `1440×920`)
- **Diagnóstico Antes:** Tres bloques estrechos apilados a la izquierda dejando vacía la mitad derecha de la pantalla, y cadenas técnicas crudas de navegador (`Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36...`) incomprensibles para un usuario sin conocimientos informáticos.
- **Mejora Después:** Disposición equilibrada en **dos columnas** y resumen de dispositivo traducido en el servidor (`device_summary_es` en `UserSessionSerializer`, por ejemplo: *«Navegador Chrome en Ordenador Linux · Acceso estándar protegido»* con etiqueta *«Activa ahora»* y botón claro *«Cerrar dispositivo»*).

![Comparativa Antes y Después — Perfil, Sesiones en Lenguaje Llano y RGPD](capturas-qa/comparativas/19-perfil-sesiones-rgpd-antes-despues.png)

---

### 2.18. Portal del Comprador — Seguimiento de Favoritos, Consultas y Citas (`/mi-cuenta` · `1440×920`)
- **Diagnóstico Antes:** Vista inicial vacía sin actividad de demostración y sin atajo directo al comparador cuando el comprador guardaba dos o más vehículos favoritos.
- **Mejora Después:** Tarjetas completas de vehículos guardados con distintivo ambiental DGT, termómetro de precio, cuota mensual calculada en servidor, acceso directo al **Comparador lado a lado** y bandeja activa de consultas respondidas y citas confirmadas.

![Comparativa Antes y Después — Portal del Comprador](capturas-qa/comparativas/20-portal-comprador-antes-despues.png)

---

### 2.19. Experiencia Móvil — Ficha de Vehículo: Título, Precio, Cuota y Contacto Justo Tras la Foto (`/vehiculo/:slug` · `390×844`)
- **Diagnóstico Antes:** Al colapsarse `.vm-detail-grid` a una sola columna en teléfono móvil (`390×844`), toda la columna izquierda (especificaciones + descripción + 5 calculadoras) se apilaba antes del panel comercial derecho, empujando el título `<h1>`, el precio (`109.500 €`), la cuota mensual y el botón *«Contactar o reservar prueba»* hasta **`4.694 px` más abajo** (más de cinco pantallas de móvil).
- **Mejora Después:** Rejilla semántica de 3 áreas (`.vm-detail-gallery`, `.vm-detail-aside`, `.vm-detail-body`) sin duplicar ningún nodo DOM: en escritorio conserva las dos columnas clásicas, y en móvil sitúa el título `<h1>` (respetando además el orden estricto `h1 → h2` para lectores de pantalla), el precio, la cuota, el botón de contacto y el nuevo **Comprobador 100 % Backend de Movilidad ZBE y Ahorro SER/IVTM** (`POST /api/v1/catalog/listings/<slug>/zbe-mobility-check/`) a solo **`763 px`** justo debajo de la fotografía principal.

![Comparativa Antes y Después — Móvil Ficha de Vehículo](capturas-qa/comparativas/21-movil-ficha-vehiculo-antes-despues.png)

---

### 2.20. Portal del Vendedor — Alta Guiada en 4 Columnas Simétricas y Exportación CSV Cifrada E2E (`/mi-cuenta?tab=listings` · `1440×920`)
- **Diagnóstico Antes:** El botón *«Exportar CSV»* era un enlace `<a href="/api/v1/seller/listings/export-csv/">` directo del navegador que no adjuntaba cabeceras criptográficas `X-Vertice-Channel` ni `X-Vertice-Request-MAC`, recibiendo `HTTP 426 Upgrade Required` cuando el canal cifrado obligatorio estaba activo; además, el formulario mostraba *«Puertas (puertas)»*, recortaba *«Automático / Secu...»* y dejaba una cuarta fila huérfana de un solo campo.
- **Mejora Después:** Exportación CSV convertida a petición autenticada y cifrada de extremo a extremo (`AES-256-GCM` + `X-Vertice-Encrypted-Query` + `X-Vertice-Request-MAC`) con descarga instantánea `Blob`, eliminación de unidades duplicadas (*«Puertas»*), subtítulo de ayuda en lenguaje llano y cuadrícula equilibrada de **4 filas × 4 columnas** donde *«Automático / Secuencial»* se lee completo.

![Comparativa Antes y Después — Vendedor Alta Guiada y CSV Cifrado](capturas-qa/comparativas/22-vendedor-publicar-anuncio-antes-despues.png)

---

### 2.21. Portal del Comprador — Consultas Respondidas y Citas de Prueba Lado a Lado (`/mi-cuenta?tab=my_activity` · `1440×920`)
- **Diagnóstico Antes:** *«Mis consultas enviadas a vendedores»* y *«Mis citas de visita o prueba»* se apilaban verticalmente ocupando todo el ancho y empujando las citas confirmadas fuera de la primera pantalla.
- **Mejora Después:** Disposición equilibrada en **dos columnas simétricas** (`.vm-security-grid`) que permite revisar de un solo vistazo tanto las respuestas privadas de los vendedores como las citas confirmadas y su botón de cancelación autoservicio.

![Comparativa Antes y Después — Comprador Consultas y Citas](capturas-qa/comparativas/23-comprador-consultas-citas-antes-despues.png)

---

### 2.22. Administración Funcional — Resumen Comercial de la Tienda (`/panel-admin?tab=analytics` · `1440×920`)
- **Diagnóstico Antes:** La vista *«Métricas y escalabilidad»* exponía al administrador asuntos internos del sistema como *«Cola asíncrona Outbox»* (`pendientes / entregados / fallidos`), *«Cadena criptográfica íntegra (SHA-256)»*, *«Hash cabecera: 09ddc2729daa42a7»* y slugs internos de base de datos `Coches (coches)`.
- **Mejora Después:** Vista **«Resumen comercial»** 100 % enfocada al negocio: *Vehículos en escaparate*, *Valor del stock publicado*, *Consultas de interesados* (con porcentaje de atención), *Visitas y concesionarios verificados*, barras de distribución comercial por categoría y accesos rápidos a revisión de anuncios y avisos ciudadanos. La verificación criptográfica SHA-256 permanece gobernada en el servidor (`manage.py verify_audit_chain`).

![Comparativa Antes y Después — Administración Resumen Comercial](capturas-qa/comparativas/24-admin-metricas-auditoria-antes-despues.png)

---

### 2.23. Administración Funcional — Directorio de Cuentas de Usuarios (`/panel-admin?tab=users` · `1440×920`)
- **Diagnóstico Antes:** Mostraba estados en inglés (`Estado: active`), botones apilados en tres pisos, un botón *«Verificar concesionario»* incluso en perfiles administrativos y un constructor inferior de roles que pedía *«Identificador interno (slug)»*, *«Nivel 10–90»* y casillas de permisos técnicos crudos (`config.edit_*`).
- **Mejora Después:** Directorio limpio en una sola línea horizontal por usuario, verificación de concesionario exclusiva para cuentas de vendedor profesional y gestión mediante perfiles funcionales claros sin exponer slugs ni niveles internos.

![Comparativa Antes y Después — Administración Cuentas de Usuarios](capturas-qa/comparativas/25-admin-usuarios-permisos-antes-despues.png)

---

### 2.24. Administración Funcional — Características de Fichas y Marcas Oficiales (`/panel-admin?tab=schema` · `1440×920`)
- **Diagnóstico Antes:** Exigía al administrador escribir manualmente una *«Clave interna (slug) ej: autonomia_wltp»*, hablaba de *«Añadir atributo técnico configurable (sin migración)»* y listaba códigos internos como `(coches.etiqueta_dgt)` y `select · Obligatorio`.
- **Mejora Después:** Formularios 100 % comerciales (*«Añadir característica a las fichas de vehículos»* e *«Incorporar nueva marca oficial»*) donde basta escribir el nombre comercial (*Ej. Autonomía homologada*); el servidor genera y deduplica internamente toda clave o ruta de forma transparente, mostrando *«Lista de opciones · Obligatorio al publicar»*.

![Comparativa Antes y Después — Administración Características y Marcas](capturas-qa/comparativas/27-admin-campos-esquema-antes-despues.png)

---

### 2.25. Administración Funcional — Privacidad de Visitas e Historial en Español (`/panel-admin?tab=config` · `1440×920`)
- **Diagnóstico Antes:** Exponía secciones de infraestructura (*«Integraciones externas»* con `Media storage mode: local_filesystem`, `External cdn domain`, `Dealer webhook notifications enabled` en inglés) y entradas de actividad con códigos en inglés (`Mfa verified`, `Internal notice viewed`).
- **Mejora Después:** Sustituida toda exposición de infraestructura por el área funcional **«12. Privacidad de visitas»** (consentimiento y recuento estadístico del catálogo en español claro) y tabla de **«Actividad administrativa reciente»** 100 % traducida en servidor (*«Doble verificación completada»*, *«Consulta del aviso interno exclusivo»*, *«Dirección general»*).

![Comparativa Antes y Después — Administración Privacidad e Historial](capturas-qa/comparativas/28-admin-integraciones-auditoria-antes-despues.png)

---

### 2.26. Administración Funcional — Revisión Comercial Asistida de Anuncios (`/panel-admin?tab=moderation` · `1440×920`)
- **Diagnóstico Antes:** La cola de moderación carecía de miniaturas fotográficas y de acceso directo a la ficha, mostraba kilometrajes de 4 cifras sin punto (`1400 km`, `9400 km`) y repetía una caja truncada *«Observaciones para el vende»* incluso en anuncios ya publicados o vendidos.
- **Mejora Después:** Cada tarjeta incorpora **miniatura fotográfica `96×68 px`**, botón **«Ver anuncio»**, sellos de perfil comercial (*«Concesionario verificado»* / *«Vendedor particular»*) e indicadores de preparación calculados 100 % en servidor (*«Listo para publicar»*, recuento de fotografías verificadas y extensión de la descripción), reservando las notas rápidas en 1 clic exclusivamente para los anuncios *En revisión* y formateando todos los kilometrajes con separador español (`1.400 km`, `9.400 km`).

![Comparativa Antes y Después — Administración Revisión de Anuncios](capturas-qa/comparativas/29-admin-moderacion-antes-despues.png)

---

### 2.27. Administración Funcional — Edición Guiada de Páginas Informativas y Preguntas Frecuentes (`/panel-admin?tab=cms` · `1440×920`)
- **Diagnóstico Antes:** El panel solo permitía crear preguntas frecuentes nuevas sin listar las ya publicadas para editarlas o retirarlas, y carecía de botones de apoyo para dar formato a los textos institucionales sin conocer marcas de edición.
- **Mejora Después:** Incorporados botones en 1 clic (*«+ Subtítulo»*, *«+ Frase destacada»*, *«+ Lista de puntos»*) en cada página informativa y un bloque completo de **«Preguntas frecuentes publicadas»** con edición directa y retirada inmediata.

![Comparativa Antes y Después — Administración Páginas y Preguntas Frecuentes](capturas-qa/comparativas/30-admin-cms-paginas-antes-despues.png)

---

### 2.28. Modo Claro Persistente y Buscador Rápido sin Truncamientos (`/` · `1440×920`)
- **Diagnóstico Antes:** Al activar el Modo Claro y navegar mediante carga completa, la preferencia visual se perdía volviendo a Modo Oscuro; además, el selector *«Tipo»* recortaba *«Coches y Mo...»* y la cabecera con todos los indicadores activos quedaba ajustada al borde derecho.
- **Mejora Después:** Persistencia limpia de la preferencia visual en `sessionStorage` (`vm_theme_override`, con `0` claves en `localStorage` y `0` tokens almacenados), columna del selector ampliada para mostrar **«Coches y Motos»** íntegro y espaciado equilibrado en la cabecera superior.

![Comparativa Antes y Después — Modo Claro Persistente y Buscador](capturas-qa/comparativas/31-portada-modo-claro-antes-despues.png)

---

### 2.29. Comparador Personalizado Multi-Año 100 % Backend (`/comparar` · `1440×920`)
- **Diagnóstico Antes:** El comparador evaluaba todos los vehículos con un único supuesto fijo de `15.000 km/año`, no calculaba el **precio llave en mano** según la Comunidad Autónoma del comprador, repetía `Sevilla (Sevilla)` y marcaba ganador de año aunque hubiera empate (`2025` vs `2025`).
- **Mejora Después:** Barra de personalización **100 % en servidor** (*Comunidad Autónoma*, *Kilómetros al año* y *Años que planeas tenerlo*: `3`, `5` o `7 años`) que calcula en Django el **Precio llave en mano** (distinguiendo factura profesional exenta de ITP frente a compraventa entre particulares con ITP autonómico + tasa DGT) y el **Desembolso total estimado** en todo el horizonte de uso, suprimiendo empates falsos y localidades duplicadas.

![Comparativa Antes y Después — Comparador Multi-Año 100 % Backend](capturas-qa/comparativas/32-comparador-horizonte-antes-despues.png)

---

### 2.30. Red de Concesionarios con Fotografía Real, Marcas y Atención Verificada (`/concesionarios` · `1440×920`)
- **Diagnóstico Antes:** El directorio mostraba tarjetas solo textuales sin fotografía de exposición, carecía de filtros por especialidad u ordenación, calculaba iniciales en cliente y marcaba un erróneo `Respuesta: 0%` en `Vértice Selección Madrid Norte` pese a tener su consulta ya contestada.
- **Mejora Después:** Resumen global en servidor (*Exposiciones activas*, *Verificadas VÉRTICE*, *Vehículos en stock*), filtros 100 % Backend por ciudad, especialidad (*Coches* / *Motos*), sedes rápidas y ordenación, portadas fotográficas `16:9` reales del inventario, marcas representadas (*«Especialista en Porsche, Land Rover y Ducati»*) y distintivo verificado **«100 % consultas atendidas»**.

![Comparativa Antes y Después — Red de Concesionarios](capturas-qa/comparativas/33-concesionarios-red-antes-despues.png)

---

### 2.31. Exposición del Concesionario 100 % Backend y Localidades sin Duplicar (`/concesionario/vertice-seleccion-madrid-norte` · `1440×920`)
- **Diagnóstico Antes:** El buscador y los botones de categoría filtraban en el navegador en lugar de hacerlo en el servidor, recortaban el marcador *«Buscar marca o modelo.»*, carecían de contadores y ordenación, anidaban contenedor sobre contenedor (`[nested-cards]`) y repetían localidades en todas las tarjetas (`Sevilla, Sevilla`, `Cáceres, Cáceres`, `Madrid, Madrid`).
- **Mejora Después:** Búsqueda, contadores por categoría (`Todas (6)`, `Coches (3)`, `Motos (3)`) y selector de ordenación ejecutados **100 % en Django** sobre el túnel cifrado `X-Vertice-Encrypted-Query`, jerarquía visual plana sin tarjetas anidadas y `location_label_es` calculado en servidor en todas las tarjetas de la tienda (`Sevilla`, `Cáceres`, `Madrid`, `Alcobendas (Madrid)`).

![Comparativa Antes y Después — Exposición del Concesionario](capturas-qa/comparativas/34-exposicion-concesionario-antes-despues.png)

---

### 2.32. Páginas Informativas Estructuradas en Servidor y Columna de Garantías (`/p/garantia-y-certificacion` · `1440×920`)
- **Diagnóstico Antes:** La vista pública no interpretaba subtítulos (`##`) ni listas de puntos (`- `) insertados desde el panel administrativo, superaba los `80` caracteres por línea (`[line-length]`) y dejaba un vacío negro en el tercio derecho de la pantalla; además, el serializador administrativo de páginas aún incluía campos SEO (`meta_title`, `meta_description`, `is_indexable`) en su JSON crudo.
- **Mejora Después:** El servidor convierte el texto en bloques semánticos seguros (`content_blocks`: `heading`, `bullet_list`, `paragraph`) y calcula el tiempo de lectura (`Lectura rápida · 1 min`); el diseño incorpora ancho de lectura óptimo (`<75` caracteres) y columna lateral de **Compromisos de transparencia y Atención directa**, mientras `AdminFunctionalPageSerializer` suprime y bloquea (`403 technical_parameter_locked`) cualquier parámetro técnico SEO en administración.

![Comparativa Antes y Después — Páginas Informativas CMS](capturas-qa/comparativas/35-pagina-informativa-cms-antes-despues.png)

---

### 2.33. Área del Vendedor con Edición Rápida en Línea y Español Natural (`/mi-cuenta` · `1440×920`)
- **Diagnóstico Antes:** El resumen del vendedor mostraba plurales robóticos (`1 anuncio(s) están...`), las tarjetas omitían el kilometraje, los vehículos ya vendidos seguían mostrando botones innecesarios (*Subir foto*, *Simular cambio de precio*), no había edición rápida en línea de los datos del anuncio y la pestaña de seguridad mencionaba jerga técnica (`Argon2id`).
- **Mejora Después:** Gramática natural en servidor (*«Tienes 1 anuncio en revisión comercial; te avisaremos en cuanto quede publicado.»*), kilometraje formateado (`1.900 km`, `9.400 km`), enlace **«Ver anuncio»** en unidades publicadas, tarjeta limpia en unidades vendidas, formulario desplegable **«Modificar datos»** conectado a `PATCH /api/v1/seller/listings/<public_id>/`, descarga en 1 clic del archivo RGPD y eliminación total de tecnicismos criptográficos en la interfaz.

![Comparativa Antes y Después — Área del Vendedor](capturas-qa/comparativas/36-portal-vendedor-anuncios-antes-despues.png)

---

## 3. Invariantes de Seguridad y Arquitectura Verificados en QA

1. **100 % Cálculos y Reglas en Backend:** Todas las cuotas financieras (TIN/TAE), comprobación de movilidad urbana ZBE y ahorro anual SER/IVTM (`/zbe-mobility-check/`), comprobación de encaje en la economía mensual (`/economy-check/`), comparativas Contado vs. Financiado, impuestos autonómicos ITP/IVA + tasa DGT, presupuesto máximo mensual inverso, coste anual TCO, valoración de vehículo a cambio, termómetro de precio, traducción de dispositivos activos (`device_summary_es`) y puntuación de calidad de anuncios se calculan exclusivamente en Django (`backend/apps/`). El frontend solo formatea y presenta los resultados firmados.
2. **Canal Cifrado de Extremo a Extremo y Prueba de Posesión:** En la prueba E2E sobre Chromium real se verificaron `93/93` peticiones API protegidas con `ECDH P-256 + HKDF-SHA256 + AES-256-GCM`, firma por petición `X-Vertice-Request-MAC` (HMAC-SHA256), identificador de correlación `X-Vertice-Request-Id` y verificación de integridad `X-Vertice-Content-SHA256`.
3. **Cifrado en Reposo Verificado:** `38` campos sensibles cifrados en base de datos con `AES-256-GCM` y rotación HKDF verificada (`0` registros pendientes de recifrado).
4. **Cero Tokens en `localStorage`:** Sesiones gestionadas mediante cookie `vm_sessionid` con atributo `HttpOnly` activo y `SameSite=Lax`.
5. **Aislamiento Estricto del Aviso Interno de Responsabilidad:** Verificado en navegador real y pruebas automatizadas que ni visitantes anónimos, ni compradores, ni vendedores, ni moderadores sin el permiso explícito `view_developer_liability_notice` reciben jamás dicho texto en HTML, API, `/robots.txt` ni `/sitemap.xml`.
