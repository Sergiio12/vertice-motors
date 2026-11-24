# VÉRTICE Motors — Plataforma Empresarial de Compraventa de Coches y Motocicletas

**VÉRTICE Motors** es una plataforma web corporativa lista para transferencia a cliente final, diseñada para operar un mercado digital especializado en automóviles y motocicletas con configuración inicial para España, arquitectura preparada para expansión multirregional, configurabilidad administrativa versionada en 14 áreas, diseño accesible (`WCAG 2.2 AA`) y controles de seguridad alineados con OWASP ASVS / Top 10.

---

## 1. Arquitectura de alto nivel

| Capa | Tecnología verificada | Responsabilidad |
| :--- | :--- | :--- |
| **Frontend** | React 19 + TypeScript 5.8 + Vite 8 | Showroom público, catálogo con facetas en tiempo real y alertas guardadas, ficha con historial de precios, simulador financiero TIN/TAE, calculadora autonómica ITP+DGT, reserva de citas/pruebas y reportes antifraude, portal de cuenta con portabilidad RGPD y consola administrativa funcional independiente. |
| **Backend API & Worker** | Python 3.11 + Django 5.2 + Django REST Framework 3.18 | Lógica de negocio, RBAC jerárquico, MFA TOTP + códigos de respaldo Argon2id, reautenticación step-up, portabilidad RGPD Art. 15/20, idempotencia transaccional HTTP (`X-Idempotency-Key`), cuarentena antifraude automática, motor versionado de configuración (`borrador -> diff -> vista previa -> publicación -> reversión`) con `ETag`/`304`, cola transaccional `OutboxEvent` (`process_outbox`), webhooks firmados HMAC-SHA256 con protección anti-SSRF y cadena criptográfica de auditoría SHA-256. |
| **Persistencia** | PostgreSQL 16 (producción / CI) · SQLite 3 (entorno local sin demonio PostgreSQL) | Almacenamiento relacional transaccional con índices compuestos de lectura O(1), historial de precios y atributos dinámicos validados en JSON. |
| **Infraestructura** | Docker Compose (`db`, `api`, `worker`, `web`) + Gunicorn + Nginx sin privilegios + GitHub Actions | Contenedores endurecidos sin ejecución `root`, worker asíncrono escalable horizontalmente, sonda `/api/v1/health/ready/`, red interna aislada para base de datos, cabeceras CSP/HSTS y pipeline CI/SecOps automatizado. |

---

## 2. Puesta en marcha rápida (Desarrollo local)

### 2.0. Arranque automatizado en Windows (PowerShell)
Desde dos ventanas de PowerShell en la raíz del proyecto:
```powershell
# Consola 1 — Backend (crea/activa .venv, sincroniza pip, migraciones, seed y arranca API en 127.0.0.1:8000)
.\arrancar-backend.ps1

# Consola 2 — Frontend (sincroniza npm, limpia caché si cambió config y arranca Vite en localhost:5173)
.\arrancar-frontend.ps1
```
Opciones útiles: `-Pull` (ejecuta `git pull --ff-only`), `-ResetLocalDb` (en backend, regenera limpia `db.sqlite3` si cambiaste claves de `.env`), `-Check` (ejecuta tests/tipado/auditoría antes de levantar), `-ForceInstall` (reinstala paquetes) y `-OpenBrowser` (en frontend).

### 2.1. Backend manual (Django + DRF)
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements-dev.txt

cp .env.example .env
cd backend
python manage.py migrate
# Inicializa roles, configuración v1, aviso interno restringido y catálogo de demostración local:
python manage.py seed_vertice --with-demo-data
python manage.py runserver 127.0.0.1:8000
```

> **Salvaguarda de producción**: el modificador `--with-demo-data` está bloqueado por código cuando `DJANGO_ENV=production` para impedir cuentas de demostración en entornos reales.

### 2.2. Frontend (React + TypeScript + Vite)
```bash
cd frontend
npm ci
npm run dev
```
La aplicación queda accesible en `http://localhost:5173` con proxy automático hacia `/api`, `/media/uploads`, `/robots.txt` y `/sitemap.xml`.

---

## 3. Despliegue empresarial con Docker y PostgreSQL 16

```bash
cp .env.production.example .env
# Editar .env con secretos criptográficos reales y dominios del cliente
docker compose up -d --build
```
Consulte el procedimiento completo de endurecimiento TLS, rotación de credenciales y transferencia de propiedad en [`docs/despliegue.md`](docs/despliegue.md).

---

## 4. Verificación de calidad, accesibilidad y seguridad

```bash
# Backend: comprobación del sistema, linter, SAST, SCA y suite de pruebas funcionales/seguridad
cd backend
../.venv/bin/python manage.py check
../.venv/bin/ruff check vertice_config apps tests
../.venv/bin/bandit -r vertice_config apps -ll
../.venv/bin/pip-audit -r requirements.txt
../.venv/bin/pytest

# Frontend: tipado estricto, tests + auditoría WCAG (axe-core), compilación y escaneo de diseño
cd ../frontend
npm audit
npm run typecheck
npm test
npm run build
npx impeccable detect src
```

---

## 5. Cuentas de demostración (exclusivas para entorno local de desarrollo)

| Rol | Correo | Contraseña | Secreto TOTP MFA |
| :--- | :--- | :--- | :--- |
| **Superadministrador** | `superadmin.demo@verticemotors.local` | `VerticeDemo!2026#Sup` | `JBSWY3DPEHPK3PXP` |
| **Administrador** | `admin.demo@verticemotors.local` | `VerticeDemo!2026#Adm` | `JBSWY3DPEHPK3PXQ` |
| **Moderador** | `moderador.demo@verticemotors.local` | `VerticeDemo!2026#Mod` | *(Opcional)* |
| **Vendedor** | `vendedor.demo@verticemotors.local` | `VerticeDemo!2026#Sel` | *(Opcional)* |
| **Comprador** | `comprador.demo@verticemotors.local` | `VerticeDemo!2026#Buy` | *(Opcional)* |

---

## 6. Índice de documentación entregable al cliente

- [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) — Reglas operativas, enrutado de diseño (`Design routing`) e inspiración visual (`Inspiration`).
- [`docs/manual-funcional-usuario.md`](docs/manual-funcional-usuario.md) — **Manual Funcional Completo de Usuario** en lenguaje llano y sin tecnicismos (complementado con la guía interactiva `/ayuda` dentro de la web).
- [`PRODUCT.md`](PRODUCT.md) / [`DESIGN.md`](DESIGN.md) — Definición de producto y sistema de tokens de diseño verificados.
- [`docs/auditoria-inicial.md`](docs/auditoria-inicial.md) — Auditoría inicial del repositorio, entorno y selección crítica de herramientas.
- [`docs/arquitectura.md`](docs/arquitectura.md) — Arquitectura modular de dominio, extensibilidad del catálogo y motor de configurabilidad.
- [`docs/modelo-amenazas.md`](docs/modelo-amenazas.md) — Modelo de amenazas STRIDE / OWASP y controles mitigadores.
- [`docs/seguridad.md`](docs/seguridad.md) — Controles de seguridad implementados (autenticación, MFA, sesiones, subidas, cabeceras y auditoría).
- [`docs/roles-y-permisos.md`](docs/roles-y-permisos.md) — Matriz de roles, jerarquía, permisos granulares y roles personalizados.
- [`docs/api.md`](docs/api.md) — Especificación de endpoints REST v1, autenticación CSRF y límites de tasa.
- [`docs/despliegue.md`](docs/despliegue.md) — Guía de puesta en producción, variables de entorno y checklist de entrega a cliente.
- [`docs/copias-de-seguridad.md`](docs/copias-de-seguridad.md) — Estrategia de copias de seguridad, cifrado GPG y restauración verificada.
- [`docs/incidentes.md`](docs/incidentes.md) — Plan operativo de respuesta ante incidentes de seguridad.
- [`docs/estado-del-proyecto.md`](docs/estado-del-proyecto.md) — Estado verificado, alcance comprobado y tareas propias del entorno productivo del cliente.
- [`docs/design-system.md`](docs/design-system.md) — Guía del sistema visual VÉRTICE Motors, ratios de contraste WCAG 2.2 AA y auditoría UX.
- [`docs/aviso-interno-y-legal.md`](docs/aviso-interno-y-legal.md) — Separación estricta entre textos legales públicos del operador y la nota interna reservada a administradores autorizados.
