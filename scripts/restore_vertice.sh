#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# VÉRTICE Motors — Restauración verificada desde copia de seguridad
# Uso: ./scripts/restore_vertice.sh <ruta_manifest.sha256> <ruta_db.dump> <ruta_media.tar.gz>
# ==============================================================================

if [ "$#" -lt 3 ]; then
  echo "Uso: $0 <manifest.sha256> <vertice_db.dump> <vertice_media.tar.gz>" >&2
  exit 1
fi

MANIFEST_FILE="$1"
DB_DUMP_FILE="$2"
MEDIA_TAR_FILE="$3"

POSTGRES_HOST="${POSTGRES_HOST:-127.0.0.1}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_DB="${POSTGRES_DB:-vertice_motors_prod}"
POSTGRES_USER="${POSTGRES_USER:-vertice_prod_user}"
MEDIA_PARENT_DIR="${MEDIA_PARENT_DIR:-./backend}"

echo "[1/3] Verificando integridad criptográfica SHA-256 antes de restaurar..."
sha256sum --check "${MANIFEST_FILE}"

echo "[2/3] Restaurando base de datos PostgreSQL (${POSTGRES_DB})..."
pg_restore \
  --host="${POSTGRES_HOST}" \
  --port="${POSTGRES_PORT}" \
  --username="${POSTGRES_USER}" \
  --dbname="${POSTGRES_DB}" \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  "${DB_DUMP_FILE}"

echo "[3/3] Restaurando ficheros multimedia..."
mkdir -p "${MEDIA_PARENT_DIR}"
tar -xzf "${MEDIA_TAR_FILE}" -C "${MEDIA_PARENT_DIR}"

echo "Restauración completada y verificada."
