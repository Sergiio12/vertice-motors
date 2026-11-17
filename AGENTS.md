# VÉRTICE Motors — Instrucciones del Agente

Este repositorio contiene **VÉRTICE Motors**, plataforma empresarial de compra-venta de coches y motos desarrollada con **React + TypeScript (Vite)** en el frontend, **Python + Django + Django REST Framework** en el backend y **PostgreSQL** como base de datos principal de producción.

## Principios irrenunciables

1. **Seguridad y protección de datos** en cada decisión arquitectónica, endpoint, formulario y configuración.
2. **Corrección funcional e integridad** validada en el servidor, sin confiar en controles visuales del cliente.
3. **Usabilidad y accesibilidad** conforme a WCAG 2.2 nivel AA (contraste mínimo 4.5:1 en texto normal, foco de teclado visible, nombres accesibles, soporte de `prefers-reduced-motion`).
4. **Calidad visual y coherencia de marca** basada en negro obsidiana, verde bosque oscuro y verde lima VÉRTICE.
5. **Configurabilidad total y segura** mediante el motor centralizado `platform_config` (borradores, vista previa, publicación versionada, reversión y validación en servidor).
6. **Aislamiento estricto del aviso interno del desarrollador**: el contenido de `apps.legal_internal` jamás debe incluirse en bundles estáticos del frontend, APIs públicas, metadatos SEO, mapas del sitio ni comunicaciones a usuarios normales; exige siempre el permiso explícito `legal_internal.view_developer_liability_notice` verificado en el servidor.
7. **Cero accesos ocultos o telemetría no autorizada**: proyecto destinado a entrega y explotación autónoma por un cliente empresarial.

## Arquitectura del repositorio

- `backend/`: proyecto Django (`vertice_config`) y dominios desacoplados en `apps/` (`accounts`, `audit`, `platform_config`, `legal_internal`, `catalog`, `cms`).
- `frontend/`: aplicación SPA en React 19 + TypeScript + Vite conectada por mismo origen mediante proxy (`/api`, `/media`), autenticación por sesión `HttpOnly` + protección CSRF (sin tokens de larga duración en `localStorage`).
- `docs/`: documentación técnica, de seguridad, legal, operativa y de transferencia al cliente.
- `.agents/skills/`: skills oficiales instaladas selectivamente tras evaluación técnica y de licencia.

## Design routing

Sigue estas reglas de enrutamiento de diseño en cualquier intervención visual o de experiencia de usuario:

- **Antes de diseñar cualquier interfaz:** utiliza `anthropics/skills` con `frontend-design` (`.agents/skills/frontend-design/SKILL.md`) y `nextlevelbuilder/ui-ux-pro-max-skill` (`.agents/skills/ui-ux-pro-max/SKILL.md`) como referencias de diseño principales.
- **Para evitar el aspecto genérico de IA:** utiliza `Leonxlnx/taste-skill` (`.agents/skills/taste-skill/SKILL.md`) como referencia de criterio estético. No mezcles indiscriminadamente varias skills que impongan estilos incompatibles.
- **Para estudiar sistemas visuales establecidos:** utiliza `marvkr/better-design` cuando debas estudiar referencias como Stripe o Linear.
- **Para animaciones:** evalúa `emilkowalski/skills` e `ibelick/motion-primitives`.
- **Para efectos y fondos:** evalúa `DavidHDev/canvas-ui`, `paper-design/shaders` y `ui-layouts/ui-layouts`, únicamente cuando una tarea concreta los justifique.
- **Para componentes:** consulta `kuratlielia/arc-library` y `Seokwoooo/lucian-uxui` cuando necesites elementos específicos.
- **Para integrar Figma:** evalúa `Glips/Figma-Context-MCP` cuando el usuario proporcione un enlace de Figma. Si la integración necesita un token no disponible, solicítalo únicamente cuando sea necesario para esa tarea.
- **Antes de escribir o modificar HTML, CSS o JavaScript de cliente:** consulta `GoogleChrome/modern-web-guidance` (skill oficial de Chrome, `skills/modern-web-guidance/SKILL.md`): `npx -y modern-web-guidance@latest search "<consulta en inglés de 2–5 palabras>"` y después `retrieve "<id>"`. Es la referencia preferente para Core Web Vitals (LCP, INP, CLS), diálogos, formularios, autofill, transiciones de vista, `content-visibility`, accesibilidad y seguridad del navegador; no sustituye a `impeccable` ni a las skills de diseño, que siguen gobernando el criterio estético.
- **Antes de entregar una interfaz significativa:** audítala con `pbakaus/impeccable` (`npx impeccable detect` y `.agents/skills/impeccable/SKILL.md`), corrige los problemas relevantes y comprueba nuevamente el resultado.

Reglas de instalación selectiva:
- Sigue los README oficiales de todas las herramientas. Si una herramienta solo proporciona un comando para Claude y el agente funciona con Codex u otro entorno, utiliza un procedimiento compatible (`npx`, instalación manual desde repositorio oficial u otro mecanismo soportado).
- No instales todas las herramientas ni bibliotecas de componentes de manera automática o preventiva. Evalúa necesidad real, mantenimiento, compatibilidad, licencia, rendimiento, accesibilidad, seguridad y no duplicación.
- Declara una herramienta como instalada únicamente tras haber verificado su funcionamiento real y desactiva cualquier telemetría opcional (`npx impeccable telemetry off`).

## Inspiration

Referencias curadas de producto digital e identidad visual adaptadas al criterio de VÉRTICE Motors:

- [Mobbin](https://mobbin.com/): pantallas reales de aplicaciones y patrones de interacción (usado para estructurar filtros combinables de catálogo, comparadores y flujos de alta de anuncios sin fricción).
- [Refero](https://refero.design/): interfaces de productos digitales reales (usado para jerarquía de fichas técnicas, tablas administrativas densas y estados vacíos accionables).
- [60fps.design](https://60fps.design/): animaciones y microinteracciones (usado para curvas de desaceleración suaves `cubic-bezier(0.22, 1, 0.36, 1)` que responden a acciones reales del usuario y respetan `prefers-reduced-motion`).
- [Land-book](https://land-book.com/): diseño web y composición de páginas (usado para la portada editorial automotriz con foco fotográfico y buscador inmediato).
- [Inspora](https://inspora.design/): inspiración visual y trabajos creativos (usado para dirección cromática sobria en negro obsidiana, verde bosque profundo y acento lima medido).
- [Brand Guidelines](https://brandguidelines.net/): identidad visual y guías de marca (usado para formalizar el sistema de tokens, escalas tipográficas y reglas de contraste en `DESIGN.md` y `docs/design-system.md`).
- [Backgrounds Supply](https://backgrounds.supply/): fondos y recursos gráficos (usado para definir superficies sólidas escalonadas por luminancia en lugar de halos radiales decorativos o sombras coloreadas).
- [Reelfolio](https://reelfolio.io/): presentación visual de proyectos y portfolios (usado para encuadre editorial de galerías de vehículos y protagonismo de la fotografía real).

## Política de compatibilidad de navegador

- **Base segura:** las funciones *Baseline Widely available* se usan sin fallback.
- **Funciones recientes** (*Newly available*, p. ej. View Transitions, `content-visibility`, `hidden="until-found"`):
  se adoptan siempre con **mejora progresiva** y detección de soporte en tiempo de ejecución o vía `@supports`;
  nunca se rompe la funcionalidad ni la navegación si el navegador no las implementa.
- **Sin polyfills de terceros** en el bundle inicial: si hace falta una alternativa, debe ser ligera (≤ 20 líneas),
  escrita en el propio repositorio y sin dependencias externas.
- **`prefers-reduced-motion` es obligatorio**: cualquier animación o transición debe desactivarse por completo
  (nunca solo acortarse) cuando la persona lo haya pedido en su sistema.

## Verificación obligatoria antes de cerrar cambios

1. Pruebas automatizadas de backend y seguridad: `pytest` en `backend/`.
2. Análisis estático y de dependencias: `bandit`, `pip-audit`, `npm audit`.
3. Tipado, pruebas y compilación del frontend: `npm run typecheck`, `npm test`, `npm run build` en `frontend/`.
4. Auditoría de calidad visual y anti-patrones: `npx impeccable detect frontend/src`.
5. Verificación explícita de ausencia del texto del aviso interno en activos compilados (`frontend/dist`).
