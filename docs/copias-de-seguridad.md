# Política de Copias de Seguridad y Recuperación — VÉRTICE Motors

## 1. Alcance de los datos críticos

Para reconstruir íntegramente la plataforma tras un fallo de infraestructura o incidente de seguridad deben respaldarse dos activos sincronizados:

1. **Base de datos PostgreSQL (`vertice_motors_prod`)**: incluye cuentas, roles, sesiones, configuración publicada/borrador e historial de versiones, inventario de vehículos, páginas CMS, aviso interno versionado y registros inmutables de auditoría.
2. **Almacenamiento multimedia (`backend/media/vehicles/`)**: fotografías de vehículos ya validadas y recodificadas.

> Las variables de entorno (`.env`) se custodian por separado en el gestor de secretos corporativo del cliente (Vault, AWS Secrets Manager o almacén cifrado offline).

## 2. Objetivos recomendados (RPO / RTO)

- **RPO (Punto de recuperación objetivo)**: `<= 24 horas` mediante volcado completo diario + `<= 15 minutos` si el cliente habilita archivado continuo WAL en su instancia PostgreSQL gestionada.
- **RTO (Tiempo de recuperación objetivo)**: `<= 45 minutos` levantando contenedores limpios con `docker compose up -d` y ejecutando `scripts/restore_vertice.sh`.

## 3. Procedimiento automatizado de respaldo

El repositorio incluye `scripts/backup_vertice.sh`:

```bash
export BACKUP_DIR=/mnt/backups-aislados/vertice
export POSTGRES_HOST=127.0.0.1
export POSTGRES_DB=vertice_motors_prod
export POSTGRES_USER=vertice_prod_user
export PGPASSWORD="SECRET_FROM_VAULT"
export GPG_RECIPIENT="seguridad@cliente.es"

./scripts/backup_vertice.sh
```

El script:
1. Genera un volcado transaccional consistente en formato nativo comprimido (`pg_dump --format=custom`).
2. Empaqueta el árbol multimedia en `.tar.gz`.
3. Calcula sumas criptográficas `SHA-256` en `vertice_manifest_<timestamp>.sha256`.
4. Si se define `GPG_RECIPIENT`, cifra asimétricamente ambos artefactos con GPG y elimina los ficheros en claro del disco temporal.

## 4. Procedimiento de restauración verificada

```bash
# Si los artefactos están cifrados con GPG, descifrar primero en directorio temporal restringido (chmod 700)
./scripts/restore_vertice.sh \
  /ruta/vertice_manifest_20261029T020000Z.sha256 \
  /ruta/vertice_db_20261029T020000Z.dump \
  /ruta/vertice_media_20261029T020000Z.tar.gz
```

`restore_vertice.sh` aborta de inmediato (`set -euo pipefail`) si la verificación `sha256sum --check` detecta cualquier alteración o corrupción antes de tocar la base de datos.

## 5. Pruebas periódicas de restauración

Se recomienda ejecutar trimestralmente una restauración completa sobre un entorno efímero aislado comprobando:
- Arranque limpio de `manage.py check`.
- Coincidencia del número de versión publicada en `PlatformConfigState` y de anuncios publicados en `VehicleListing`.
- Integridad visual de las fotografías servidas desde `/media/uploads/`.
