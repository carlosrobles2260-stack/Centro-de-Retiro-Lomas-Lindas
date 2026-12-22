// Rotación del supervisor Wilson (Francisco Victorino Marte): trabaja de día
// lunes, martes, viernes, sábado y domingo; libra miércoles y jueves. Las
// excepciones se registran en Turnos (día extra con día compensado). El ciclo
// arranca el lunes 30-nov-2026. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-rotacion-wilson.js
import db from './db.js';
import { generarTurnos } from './turnosAuto.js';

const MARCA = 'rotacion_wilson_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• rotación de Wilson ya creada antes. No se hace nada.');
  process.exit(0);
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const e = (await db.all('SELECT id, nombre FROM empleados')).find((x) => norm(x.nombre) === norm('Francisco Victorino Marte'));
if (!e) { console.log('⚠ no se encontró la ficha de Francisco Victorino Marte'); process.exit(0); }
if (await db.get('SELECT id FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [e.id])) {
  console.log('• Wilson ya tiene una rotación activa. No se cambia.');
} else {
  const info = await db.run(
    "INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, notas) VALUES (?, 'supervisor', 'D,D,L,L,D,D,D', '2026-11-30', 'Libra miércoles y jueves; las excepciones se compensan.')",
    [e.id]
  );
  await db.run("INSERT INTO turnos_cambios (rotacion_id, accion, detalle, motivo) VALUES (?, 'rotacion_nueva', 'Francisco Victorino Marte (Wilson) · Supervisor · lun, mar, vie, sáb y dom de día; libra mié y jue', 'Horario indicado por Carlos (2-dic-2026)')", [info.lastID]);
  console.log(`✓ rotación de Wilson creada; turnos generados: ${await generarTurnos({ rotacionId: info.lastID })}`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
