#!/bin/sh
# Script de restauração do Vessal (Postgres + Storage).
# Uso no home lab:
#   sh /home/umbrel/vessal-supabase/scripts/restore.sh <postgres-arquivo.sql.gz> <storage-arquivo.tar.gz>
#
# Para testar sem tocar na produção, use variáveis RESTORE_CONTAINER e RESTORE_STORAGE_DIR:
#   RESTORE_CONTAINER=vessal-restore-test RESTORE_STORAGE_DIR=/tmp/vessal-st-test \
#     sh scripts/restore.sh backup.sql.gz storage.tar.gz
set -eu

DB_ARCHIVE="${1:-}"
STORAGE_ARCHIVE="${2:-}"
CONTAINER="${RESTORE_CONTAINER:-vessal-db}"
STORAGE_VOLUME="${RESTORE_STORAGE_VOLUME:-vessal_storage_data}"
STORAGE_DIR="${RESTORE_STORAGE_DIR:-}"

if [ -z "${DB_ARCHIVE}" ] || [ -z "${STORAGE_ARCHIVE}" ]; then
  echo "Uso: $0 <postgres-YYYY-MM-DD_HHMMSS.sql.gz> <storage-YYYY-MM-DD_HHMMSS.tar.gz>"
  exit 1
fi

if [ ! -f "${DB_ARCHIVE}" ] || [ ! -f "${STORAGE_ARCHIVE}" ]; then
  echo "Erro: arquivo de backup não encontrado."
  exit 1
fi

echo "Restaurando banco em ${CONTAINER} a partir de ${DB_ARCHIVE}..."
gunzip -c "${DB_ARCHIVE}" | docker exec -i "${CONTAINER}" psql -v ON_ERROR_STOP=1 -U supabase_admin -d postgres >/dev/null

if [ -n "${STORAGE_DIR}" ]; then
  echo "Restaurando Storage em diretório temporário ${STORAGE_DIR}..."
  mkdir -p "${STORAGE_DIR}"
  tar -xzf "${STORAGE_ARCHIVE}" -C "${STORAGE_DIR}"
else
  echo "Restaurando Storage no volume Docker ${STORAGE_VOLUME}..."
  docker run --rm -v "${STORAGE_VOLUME}:/target" -v "$(cd "$(dirname "${STORAGE_ARCHIVE}")" && pwd):/src:ro" alpine:3.20 \
    sh -c "rm -rf /target/* && tar -xzf /src/$(basename "${STORAGE_ARCHIVE}") -C /target"
fi

echo "OK: restauração concluída."
