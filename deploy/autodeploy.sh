#!/bin/bash
# Auto-despliegue del ERP Lomas Lindas.
# Revisa si hay cambios nuevos en GitHub y, si los hay, actualiza y reconstruye.
# Pensado para correr cada pocos minutos desde cron (ver deploy/README.md).
# (Re-disparo 2026-11-30: forzar un despliegue para re-ejecutar los seeds.)
set -e

PROYECTO="/opt/lomaslindas"
RAMA="${DEPLOY_BRANCH:-ccr-ad5a08cf-4fdooo}"
LOG="/opt/autodeploy.log"

cd "$PROYECTO" || { echo "$(date '+%F %T') ERROR: no existe $PROYECTO" >> "$LOG"; exit 1; }

# Evita dos despliegues simultáneos.
exec 9>/tmp/autodeploy.lock
flock -n 9 || exit 0

git fetch --quiet origin "$RAMA" || { echo "$(date '+%F %T') ERROR: git fetch" >> "$LOG"; exit 1; }
LOCAL=$(git rev-parse HEAD)
REMOTO=$(git rev-parse "origin/$RAMA")

if [ "$LOCAL" = "$REMOTO" ]; then
  exit 0   # sin cambios, no hace nada
fi

echo "$(date '+%F %T') Cambios detectados ($LOCAL -> $REMOTO). Actualizando..." >> "$LOG"
git pull --quiet origin "$RAMA"
# (No cambiar nada ANTES de esta línea: bash sigue leyendo este archivo después
# del git pull por posición de bytes.)
# Libera imágenes viejas de despliegues anteriores (si no, el disco se llena).
docker image prune -f >> "$LOG" 2>&1 || true
# Si la construcción falla, se vuelve al commit anterior para que el próximo
# ciclo lo reintente (antes quedaba marcado como "ya desplegado" y no reintentaba).
if ! docker compose up -d --build >> "$LOG" 2>&1; then
  echo "$(date '+%F %T') ERROR: falló docker compose build/up; se reintentará" >> "$LOG"
  git reset --quiet --hard "$LOCAL"
  sleep 60
  exit 1
fi
echo "$(date '+%F %T') ✓ Desplegado $REMOTO" >> "$LOG"

# Los seeds viven en deploy/seeds.sh y se leen DESPUÉS del git pull, así que
# siempre corre la lista más reciente (incluidos los seeds del commit nuevo).
export LOG
bash "$PROYECTO/deploy/seeds.sh"
