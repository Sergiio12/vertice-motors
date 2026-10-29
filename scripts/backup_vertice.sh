#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# VÉRTICE Motors — Copia de seguridad verificable (PostgreSQL + Media)
# Uso: BACKUP_DIR=/ruta/segura ./scripts/backup_vertice.sh
# Opcional: GPG_RECIPIENT=seguridad@cliente.es para cifrado asimétrico en reposo
# ==============================================================================

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
POSTGRES_HOST="${POSTGRES_HOST:-127.0.0.1}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
POSTGRES_DB="${POSTGRES_DB:-vertice_motors_prod}"
POSTGRES_USER="${POSTGRES_USER:-vertice_prod_user}"
MEDIA_DIR="${MEDIA_DIR:-./backend/media}"

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

DB_DUMP_FILE="${BACKUP_DIR}/vertice_db_${TIMESTAMP}.dump"
MEDIA_TAR_FILE="${BACKUP_DIR}/vertice_media_${TIMESTAMP}.tar.gz"
MANIFEST_FILE="${BACKUP_DIR}/vertice_manifest_${TIMESTAMP}.sha256"

echo "[1/3] Exportando base de datos PostgreSQL (${POSTGRES_DB})..."
pg_dump \
  --host="${POSTGRES_HOST}" \
  --port="${POSTGRES_PORT}" \
  --username="${POSTGRES_USER}" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="${DB_DUMP_FILE}" \
  "${POSTGRES_DB}"

echo "[2/3] Empaquetando almacenamiento multimedia (${MEDIA_DIR})..."
if [ -d "${MEDIA_DIR}" ]; then
  tar -czf "${MEDIA_TAR_FILE}" -C "$(dirname "${MEDIA_DIR}")" "$(basename "${MEDIA_DIR}")"
else
  tar -czf "${MEDIA_TAR_FILE}" --files-from /dev/null
fi

echo "[3/3] Generando sumas de verificación SHA-256..."
sha256sum "${DB_DUMP_FILE}" "${MEDIA_TAR_FILE}" > "${MANIFEST_FILE}"

if [ -n "${GPG_RECIPIENT:-}" ]; then
  echo "[Opcional] Cifrando artefactos con GPG para ${GPG_RECIPIENT}..."
  gpg --batch --yes --trust-model always -r "${GPG_RECIPIENT}" -e "${DB_DUMP_FILE}"
  gpg --batch --yes --trust-model always -r "${GPG_RECIPIENT}" -e "${MEDIA_TAR_FILE}"
  rm -f "${DB_DUMP_FILE}" "${MEDIA_TAR_FILE}"
fi

echo "Copia completada satisfactoriamente: ${MANIFEST_FILE}"
