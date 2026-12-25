#!/bin/sh
# Loop leve de agendamento diário dentro do container vessal-backup (sem exigir cron no host).
set -eu

HOUR="${BACKUP_HOUR:-03}"
MIN="${BACKUP_MIN:-30}"
LAST_RUN_FILE="/tmp/vessal_last_backup_date"

echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) INFO: agendador de backup ativo (diário às ${HOUR}:${MIN} UTC, retenção ${RETENTION_DAYS:-14} dias)" >> /backups/backup.log

while true; do
  NOW_HM="$(date -u +%H%M)"
  TODAY="$(date -u +%Y-%m-%d)"
  LAST="$(cat "${LAST_RUN_FILE}" 2>/dev/null || echo '')"
  if [ "${NOW_HM}" = "${HOUR}${MIN}" ] && [ "${LAST}" != "${TODAY}" ]; then
    /bin/sh /scripts/backup.sh || true
    echo "${TODAY}" > "${LAST_RUN_FILE}"
  fi
  sleep 30
done
