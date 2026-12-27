#!/bin/bash
# Seeds del despliegue. Lo invoca autodeploy.sh DESPUÉS de bajar el código y
# reconstruir, así que este archivo siempre se lee en su versión más reciente:
# un seed agregado aquí corre en el MISMO despliegue que lo introduce.
# (Antes la lista vivía dentro de autodeploy.sh, que ya estaba en ejecución con
# su versión vieja, y los seeds nuevos recién corrían en el commit siguiente.)
LOG="${LOG:-/opt/autodeploy.log}"

echo "$(date '+%F %T') Ejecutando seeds..." >> "$LOG"
sleep 10   # primer margen para que arranquen los contenedores
# Espera activa a que el servidor y su base de datos respondan (hasta ~60s).
for intento in $(seq 1 20); do
  if timeout 30 docker compose exec -T server node -e "import('./src/db.js').then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "$(date '+%F %T')   servidor y BD listos (intento $intento)" >> "$LOG"; break
  fi
  sleep 3
done

SEEDS="
seed-directiva.js
seed-practica-propietarios.js
seed-corregir-jansen.js
seed-galeria-directiva.js
seed-fotos-directiva.js
seed-directiva-2026.js
seed-directiva-profesiones.js
seed-directiva-arreglo.js
seed-bancos.js
seed-propietarios-datos.js
seed-propietarios-faltantes.js
seed-propietarios-conflictos.js
seed-contenido-portal.js
seed-contactos-interes.js
seed-contactos-oficina.js
seed-contactos-emergencias.js
seed-directiva-contacto.js
seed-actividad-juramentacion.js
seed-actividades.js
seed-incidentes-wilson.js
seed-incidente-wilson-fotos.js
seed-documento-votacion.js
limpiar-datos-prueba.js
limpiar-notificaciones-huerfanas.js
forzar-cambio-password.js
seed-desactivar-practica.js
seed-rol-seguridad-a-jefe-garita.js
seed-garita-telefono.js
seed-proveedores-servicio.js
seed-proveedores-correcciones.js
seed-proveedor-christian-pizza.js
seed-proveedor-little-caesars.js
seed-proveedor-villa-lola.js
seed-aprobar-villa-lola.js
seed-colmado-agua.js
seed-proveedor-la-jabalera.js
seed-proveedor-masajista.js
seed-aprobar-masajista.js
seed-masajista-servicios.js
seed-masajista-horario.js
seed-personal-seguridad.js
seed-desactivar-garita-compartida.js
seed-salarios-seguridad.js
seed-prestamos-seguridad.js
seed-rotacion-wilson.js
seed-perimetro-residencial.js
seed-aviso-cargar-rotaciones.js
restablecer-admin.js
restablecer-admin-2.js
restablecer-admin-3.js
seed-acceso-carlos.js
seed-acceso-roberto-tineo.js
seed-restablecer-roberto-tineo.js
seed-acceso-directiva.js
seed-claves-directiva.js
seed-cuentas-cargo-directiva.js
seed-convertir-joel.js
seed-convertir-frank.js
seed-clave-meneses.js
seed-clave-orlando.js
seed-energia-circuito.js
seed-agenda-diciembre-2026.js
seed-asoprololi-dic-2026.js
seed-misas-diciembre-2026.js
seed-misa-navidad-2026.js
seed-nacimiento-hora-2026.js
seed-nacimiento-lugar-2026.js
seed-juramentacion-29nov.js
seed-aviso-acueducto-aprobado.js
seed-informes-asoprololi-2026.js
seed-aviso-colecta-bancos-capilla.js
seed-turno-jhon-garita-2026-12-05.js
seed-rotaciones-jefes-garita-2026-12.js
seed-domingo-noche-sin-cubrir-2026-12-06.js
seed-galeria-presidentes-2026-12.js
seed-balances-2026-10.js
seed-unir-ficha-carlos-265.js
seed-pagos-2025-2027.js
seed-cuotas-nov-dic-2026.js
seed-miembros-directiva.js
seed-relacion-titular.js
seed-misa-sabado-12-2026.js
seed-bautismo-2027.js
seed-todos-somos-uno-2026.js
seed-todos-somos-uno-texto.js
seed-salida-omar-reyes.js
seed-aprobar-resuelto-masajista.js
seed-arbolito-nombre-2026.js
seed-arbolito-foto-vinculo.js
seed-rotaciones-patrulleros.js
seed-calles-borrador.js
seed-grupos-21-dic-2026.js
seed-aviso-basura-detenida-2026-12.js
seed-aviso-chapeo-lorie-2026-12.js
seed-balances-2026-12.js
seed-oficina-balances-2026-12.js
seed-agenda-chapeos-2026-12.js
"

for SEED in $SEEDS; do
  ok=0
  for intento in 1 2 3; do
    # Tope de 2 minutos por seed: uno colgado no debe bloquear los despliegues.
    if timeout 120 docker compose exec -T server node "src/$SEED" >> "$LOG" 2>&1; then ok=1; break; fi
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
