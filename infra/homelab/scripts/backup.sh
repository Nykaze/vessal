#!/bin/sh
# Executa backup completo do Vessal: dump do Postgres + cópia compactada do Storage.
# Retenção padrão: 14 dias. Grava sucesso/falha em /backups/backup.log.
set -eu

BACKUP_DIR="/backups"
LOG_FILE="${BACKUP_DIR}/backup.log"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y-%m-%d_%H%M%S)"
DB_FILE="${BACKUP_DIR}/postgres-${STAMP}.sql.gz"
STORAGE_FILE="${BACKUP_DIR}/storage-${STAMP}.tar.gz"

mkdir -p "${BACKUP_DIR}"

log() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $1" >> "${LOG_FILE}"
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $1"
}

log "INICIO: backup ${STAMP}"

# 1. Dump lógico completo do Postgres (todos os schemas + dados)
if ! pg_dump --clean --if-exists --no-owner --no-privileges -U "${PGUSER:-postgres}" -h "${PGHOST:-db}" -d "${PGDATABASE:-postgres}" | gzip -9 > "${DB_FILE}.tmp"; then
  log "ERRO: falha no pg_dump (${STAMP})."
  rm -f "${DB_FILE}.tmp"
  exit 1
fi
mv "${DB_FILE}.tmp" "${DB_FILE}"

# 2. Cópia dos arquivos do Storage
if ! tar -czf "${STORAGE_FILE}.tmp" -C /storage_data .; then
  log "ERRO: falha ao compactar Storage (${STAMP})."
  rm -f "${STORAGE_FILE}.tmp"
  exit 1
fi
mv "${STORAGE_FILE}.tmp" "${STORAGE_FILE}"

# 3. Retenção (apaga arquivos com mais de RETENTION_DAYS dias)
REMOVED=$(find "${BACKUP_DIR}" -maxdepth 1 \( -name 'postgres-*.sql.gz' -o -name 'storage-*.tar.gz' \) -type f -mtime "+${RETENTION_DAYS}" -print -delete | wc -l)

DB_SIZE=$(du -h "${DB_FILE}" | cut -f1)
ST_SIZE=$(du -h "${STORAGE_FILE}" | cut -f1)
log "OK: ${DB_FILE##*/} (${DB_SIZE}), ${STORAGE_FILE##*/} (${ST_SIZE}), antigos removidos: ${REMOVED}"
