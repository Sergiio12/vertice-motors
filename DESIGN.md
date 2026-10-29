# VÉRTICE Motors — Design System (`DESIGN.md`)

## Dirección artística

**Concepto visual:** *Showroom de Ingeniería Automotriz*.
La identidad de **VÉRTICE Motors** descansa sobre tres pilares cromáticos definidos por el encargo: **negro obsidiana (`#0A0D0B`)**, **verde bosque profundo (`#16231C` / `#1B3B2B`)** y **verde lima de precisión (`#B8F23A`)**.

La sofisticación proviene de:
- Fotografía real de coches y motos con protagonismo compositivo y proporciones consistentes (`16:10` en catálogo y `16:9` en galería principal).
- Superficies sólidas escalonadas por luminancia sin halos radiales decorativos, sombras de neón ni gradientes de texto.
- Tipografía distintiva autoalojada (cumplimiento de privacidad/RGPD y CSP estricta sin depender de CDN externos): `Sora` para titulares y precios destacados, `Manrope` para interfaz, lectura y formularios, e `IBM Plex Mono` con cifras tabulares para telemetría técnica (`km`, `CV`, `kW`, `cc`, `año`).

## Paleta de colores y contraste verificado (WCAG 2.2 AA/AAA)

### Tema predeterminado (`dark` — Obsidian & Forest)
- `--vm-bg-primary`: `#0A0D0B` (Negro Obsidiana)
- `--vm-bg-surface`: `#111814` (Carbono Bosque)
- `--vm-bg-elevated`: `#16231C` (Verde Bosque Profundo)
- `--vm-brand-forest`: `#1B3B2B` (Superficie Institucional VÉRTICE)
- `--vm-brand-accent`: `#B8F23A` (Verde Lima VÉRTICE — contraste 14.69:1 sobre `#0A0D0B` y 12.24:1 sobre `#16231C`)
- `--vm-text-on-accent`: `#0A0F08` (Tinta Obsidiana sobre Lima — contraste 14.57:1)
- `--vm-text-primary`: `#F3F6F4` (Blanco Alabastro — contraste 17.95:1 sobre `#0A0D0B` y 14.95:1 sobre `#16231C`)
- `--vm-text-secondary`: `#B3C2B9` (Gris Salvia — contraste 8.78:1 sobre `#16231C`)
- `--vm-text-muted`: `#95A89D` (Contraste 6.48:1 sobre `#16231C`)
- `--vm-border-subtle`: `#24352B`
- `--vm-border-strong`: `#344D3E`
- Estados semánticos: éxito `#5CE08A`, advertencia `#F5B942`, peligro `#F26464`, información `#66B8FF`.

### Tema alternativo (`light` — Showroom Claro)
- `--vm-bg-primary`: `#F5F7F5`
- `--vm-bg-surface`: `#FFFFFF`
- `--vm-bg-elevated`: `#EBF0EC`
- `--vm-brand-forest`: `#163626`
- `--vm-brand-accent`: `#B8F23A` (superficie de acción primaria con tinta `#0A0F08`) y `--vm-accent-ink`: `#165B36` (acento textual sobre fondo claro, contraste > 7.5:1)
- `--vm-text-primary`: `#0B120E` (contraste 18.97:1 sobre `#FFFFFF`)
- `--vm-text-secondary`: `#35473D` (contraste 8.59:1 sobre `#EBF0EC`)
- `--vm-text-muted`: `#4A5E53` (contraste > 5.8:1 sobre `#FFFFFF`)
- `--vm-border-subtle`: `#D4DFD8`
- `--vm-border-strong`: `#B2C4B9`

## Tipografía (`Typography`)

Familias admitidas y configurables desde administración:
- Display / Titulares: `Sora`, `Outfit`, `Manrope`
- Cuerpo e Interfaz: `Manrope`, `DM Sans`
- Datos técnicos / Monospace: `IBM Plex Mono`

Escala tipográfica (`Type Ramp`):
- `0.75rem` (`12px`) — Etiquetas técnicas y metadatos compactos (piso mínimo estricto: nunca inferior a `12px`).
- `0.875rem` (`14px`) — Controles secundarios, celdas de tabla y ayudas de formulario.
- `1rem` (`16px`) — Texto base de lectura y campos de entrada (`line-height: 1.6`).
- `1.125rem` (`18px`) — Subtítulos y precios en tarjetas.
- `1.375rem` (`22px`) — Títulos de sección secundaria (`h3`).
- `1.75rem` (`28px`) — Títulos de bloque y precio en ficha (`h2`).
- `2.5rem` (`40px`) / `clamp(2rem, 3.6vw, 3.25rem)` — Titular principal (`h1`, `line-height: 1.12`, `text-wrap: balance`).

## Radios, espaciado y movimiento

- Escala de radios (`Border Radius`): `4px`, `8px`, `12px`, `16px`, `9999px` (configurable entre perfiles `sharp`, `precision` y `soft`).
- Escala espacial: `4px`, `8px`, `12px`, `16px`, `24px`, `32px`, `48px`, `64px`, `96px`.
- Movimiento: curvas `cubic-bezier(0.22, 1, 0.36, 1)` de `160ms`–`240ms` únicamente en respuesta a interacción del usuario; desactivación automática bajo `@media (prefers-reduced-motion: reduce)`.
