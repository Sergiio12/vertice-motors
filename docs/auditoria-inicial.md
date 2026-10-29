# Auditoría Inicial del Repositorio y Evaluación de Herramientas

## 1. Estado inicial del repositorio

Al comienzo de la intervención sobre `Sergiio12/vertice-motors` (rama `arena/d42a0358-vertice-motors`, derivada del commit `b8043cb6e40b1d2fb3f7d956385550f8da168ca4` de `main`):

- El repositorio contenía únicamente un archivo `README.md` de una línea (`# vertice-motors`).
- No existían dependencias previas, deuda técnica heredada, credenciales filtradas en el historial Git ni migraciones antiguas.
- Esto permitió diseñar desde cero una arquitectura limpia de dominio separando `backend/`, `frontend/`, `docs/`, `scripts/` y `.github/workflows/`.

## 2. Diagnóstico verificado del entorno de ejecución

Se auditaron las capacidades reales del entorno antes de tomar decisiones técnicas:

| Componente | Estado en entorno | Decisión de ingeniería adoptada |
| :--- | :--- | :--- |
| **Python** | `3.11.2` disponible | Entorno virtual aislado `.venv` con dependencias fijadas y auditadas (`pip-audit`: 0 vulnerabilidades). |
| **Node.js / npm** | `v22.22.3` / `10.9.8` | Proyecto Vite 8 + React 19 + TypeScript 5.8 + Vitest 5 (`npm audit`: 0 vulnerabilidades). |
| **PostgreSQL / Docker** | Binarios `psql` y `docker` no instalados en el contenedor de trabajo | Se instaló el controlador oficial `psycopg[binary]==3.3.6`, se configuró soporte nativo PostgreSQL en `settings.py`, `docker-compose.yml` y CI (`.github/workflows/ci-secops.yml`), y se habilitó SQLite transaccional como respaldo automático para pruebas y vista previa en el entorno local. |
| **Navegador headless** | Sin binario Chrome/Chromium instalado | Se verificó el código fuente con `npx impeccable detect` y se incorporó `axe-core` sobre Vitest (`jsdom`) para validación automatizada WCAG 2.2 AA, documentando que el escaneo visual sobre motor Chromium corresponde al pipeline externo con navegador. |

## 3. Evaluación selectiva de herramientas y skills de diseño/calidad

Siguiendo el principio de incorporación crítica (necesidad real, licencia, seguridad, mantenimiento y ausencia de telemetría no autorizada):

| Recurso evaluado | Decisión | Justificación técnica y de seguridad |
| :--- | :--- | :--- |
| `anthropics/skills` (`frontend-design`) | **Adoptado** (`.agents/skills/frontend-design/SKILL.md`) | Guía concreta de composición editorial, jerarquía tipográfica y eliminación de patrones genéricos sin introducir dependencias en tiempo de ejecución. |
| `Leonxlnx/taste-skill` (`taste-skill`, MIT) | **Adoptado** (`.agents/skills/taste-skill/SKILL.md`) | Criterios claros para diferenciar superficies de escaparate automovilístico frente a consolas operativas densas. |
| `nextlevelbuilder/ui-ux-pro-max-skill` (MIT) | **Adoptado** (`.agents/skills/ui-ux-pro-max/SKILL.md`) | Priorización explícita de accesibilidad WCAG, objetivos táctiles `>= 44x44px` y estados de carga/error. |
| `pbakaus/impeccable` (`4.8.0`, Apache-2.0) | **Adoptado con telemetría desactivada** | Ejecutado mediante `npx impeccable detect` tras fijar `{"telemetry": false}` en `~/.impeccable/config.json` para evitar cualquier envío externo de datos del cliente. |
| `figma/mcp-server-guide` | **No instalado / No requerido** | No existe archivo ni token de Figma en esta entrega; solicitar credenciales externas sin tarea activa contradiría el criterio de mínima exposición. |
| `Google Fonts CDN` | **Descartado deliberadamente** | Sustituido por paquetes autoalojados `@fontsource/*` para eliminar fugas de dirección IP de visitantes hacia terceros (cumplimiento RGPD y CSP estricta `font-src 'self' data:`). |
| `bandit`, `pip-audit`, `ruff`, `axe-core` | **Adoptados en dev/CI** | Herramientas de código abierto auditables para SAST, SCA, calidad estática y verificación WCAG sin coste operativo ni bloqueo de proveedor. |
