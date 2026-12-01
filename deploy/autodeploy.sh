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
docker compose up -d --build >> "$LOG" 2>&1
echo "$(date '+%F %T') ✓ Desplegado $REMOTO" >> "$LOG"

# Seeds idempotentes: crean/actualizan cuentas base sin duplicar.
# Se corren en cada despliegue; si una cuenta ya existe, el seed la omite.
echo "$(date '+%F %T') Ejecutando seeds..." >> "$LOG"
sleep 10   # da un primer margen a que arranquen los contenedores
# Espera activa a que el servidor y su base de datos estén listos (hasta ~60s),
# para que los seeds no fallen por correr demasiado pronto.
for intento in $(seq 1 20); do
  if docker compose exec -T server node -e "import('./src/db.js').then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "$(date '+%F %T')   servidor y BD listos (intento $intento)" >> "$LOG"; break
  fi
  sleep 3
done
for SEED in seed-directiva.js seed-practica-propietarios.js seed-galeria-directiva.js seed-fotos-directiva.js seed-directiva-2026.js seed-directiva-profesiones.js seed-directiva-arreglo.js seed-bancos.js seed-propietarios-morosos.js seed-propietarios-datos.js seed-propietarios-faltantes.js seed-propietarios-conflictos.js seed-contenido-portal.js seed-contactos-interes.js seed-contactos-oficina.js seed-directiva-contacto.js seed-actividad-juramentacion.js seed-documento-votacion.js limpiar-datos-prueba.js limpiar-notificaciones-huerfanas.js forzar-cambio-password.js restablecer-admin.js restablecer-admin-2.js seed-acceso-carlos.js; do
  ok=0
  for intento in 1 2 3; do
    if docker compose exec -T server node "src/$SEED" >> "$LOG" 2>&1; then ok=1; break; fi
    echo "$(date '+%F %T')   … reintentando seed $SEED (intento $intento)" >> "$LOG"
    sleep 5
  done
  if [ "$ok" = 1 ]; then
    echo "$(date '+%F %T')   ✓ seed $SEED" >> "$LOG"
  else
    echo "$(date '+%F %T')   ⚠ seed $SEED falló tras 3 intentos" >> "$LOG"
  fi
done
echo "$(date '+%F %T') ✓ Despliegue completo" >> "$LOG"

# Re-disparo 2026-11-30b: aplicar la limpieza de notificaciones con la lógica nueva.
