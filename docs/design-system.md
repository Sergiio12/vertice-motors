# Sistema de Diseño y Experiencia de Usuario — VÉRTICE Motors

## 1. Dirección estética: *Precision Motorsport Showroom*

La identidad visual equilibra el carácter técnico del motor de alta gama (automóviles deportivos, berlinas ejecutivas y motocicletas de ingeniería) con la sobriedad operativa que exige una plataforma empresarial configurable:

- **Superficies de escaparate (Portada, Catálogo, Ficha de vehículo)**: fotografía protagonista en formato `16:10`, jerarquía clara de precio y especificaciones mecánicas en tipografía tabular, ausencia de efectos de neón artificiales o adornos superfluos.
- **Superficies operativas (Portal de vendedor y Consola de Administración)**: paneles estructurados de alta legibilidad, formularios divididos por bloques lógicos y retroalimentación inmediata de estado y validación.

## 2. Arquitectura de tokens cromáticos y verificación WCAG 2.2 AA

Todos los componentes consumen variables CSS dinámicas (`frontend/src/styles/tokens.css`) sincronizadas en tiempo real con la sección `1. Identidad visual` del servidor:

| Token CSS | Modo Oscuro (Predeterminado) | Modo Claro (Showroom) | Contraste verificado |
| :--- | :--- | :--- | :--- |
| `--vm-bg-primary` | `#0A0D0B` (Negro Obsidiana) | `#F5F7F5` (Blanco Técnico) | Base de lienzo |
| `--vm-bg-surface` | `#111814` (Grafito Pino) | `#FFFFFF` (Superficie limpia) | Tarjetas y contenedores |
| `--vm-brand-forest` | `#1B3B2B` (Verde Oscuro Bosque) | `#1B3B2B` (Verde Oscuro Bosque) | Bloques de marca y selección |
| `--vm-brand-accent` | `#B8F23A` (Verde Lima Volt) | `#176B3A` / `#B8F23A` con tinta oscura | CTA primario (`14.57:1` con `#0A0F08`) |
| `--vm-text-primary` | `#F3F6F4` | `#0B120E` | `17.95:1` (Oscuro) · `18.97:1` (Claro) — **AAA** |
| `--vm-text-secondary` | `#B3C2B9` | `#35473D` | `8.78:1` (Oscuro) · `8.59:1` (Claro) — **AAA** |

### Guardarraíl automático ante personalizaciones administrativas
Cuando un administrador modifica los colores desde `/panel-admin`, `backend/apps/platform_config/validators.py` calcula la luminancia relativa según la fórmula oficial W3C WCAG 2.2 y **rechaza en servidor (`HTTP 400`)** cualquier combinación que reduzca la legibilidad de textos o botones por debajo de `4.5:1`. Además, en modo claro, `PlatformContext.tsx` deriva automáticamente `--vm-accent-ink` oscuro cuando el color de acento es luminoso para evitar texto verde lima ilegible sobre fondo blanco.

## 3. Tipografía autoalojada (Privacidad y Rendimiento)

Se emplean paquetes `@fontsource` servidos localmente (cero peticiones a servidores externos):
- **Titulares (`--vm-font-display`)**: `Sora` (configurable a `Outfit` o `Manrope`).
- **Interfaz y lectura (`--vm-font-body`)**: `Manrope` (configurable a `DM Sans`).
- **Cifras técnicas, precios, año, kilometraje y códigos (`--vm-font-mono`)**: `IBM Plex Mono` con `font-variant-numeric: tabular-nums` para comparación vertical inmediata.

## 4. Accesibilidad, teclado y movimiento reducido

- Enlace de salto directo al contenido (`Saltar al contenido principal`) visible al recibir foco por teclado.
- Anillo de foco de alta visibilidad (`2px solid var(--vm-brand-accent)`, `outline-offset: 2px`) en `:focus-visible`.
- Áreas interactivas mínimas de `44x44px` en botones, controles de formulario y acciones de tarjeta.
- Respeto íntegro a `@media (prefers-reduced-motion: reduce)` eliminando transiciones no esenciales.
- Verificación automatizada mediante `axe-core` sobre Vitest (`0 violaciones`) y auditoría estática `npx impeccable detect frontend/src` (`0 hallazgos`).
