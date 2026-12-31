// Domingo 6-dic-2026, turno de noche (6 p. m. – 7 a. m.): le tocaba a
// Frandivel según su rotación, pero está libre (vacaciones) hasta el domingo y
// vuelve el lunes 7. Wilson lo cubre con alguien disponible, o él mismo, y
// todavía no sabe con quién. Carlos pidió marcarlo «sin cubrir» (4-dic-2026).
// Se cancela el turno de Frandivel con el motivo: en Turnos ese bloque sale
// «⚠️ Sin jefe de garita» y Wilson pone a quien lo cubra con «＋ Agregar a este
// turno» (el puesto ya sale «Jefe de garita»).
// No envía notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-domingo-noche-sin-cubrir-2026-12-06.js
import db from './db.js';

const MARCA = 'domingo_noche_sin_cubrir_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• domingo 6-dic de noche ya marcado antes. No se hace nada.');
  process.exit(0);
}

const MOTIVO = 'SIN CUBRIR: Frandivel está de vacaciones (vuelve el lunes 7). Falta asignar quién cubre.';
const fr = await db.get(
  "SELECT e.id, e.nombre FROM empleados e JOIN usuarios u ON u.id = e.usuario_id WHERE LOWER(u.email) = 'frandivel.silva@personal.lomaslindas'"
);
const t = fr && await db.get(
  "SELECT id FROM turnos WHERE empleado_id = ? AND fecha = '2026-12-06' AND hora_inicio = '18:00' AND COALESCE(estado, 'programado') <> 'cancelado'",
  [fr.id]
);
if (t) {
  await db.run("UPDATE turnos SET estado = 'cancelado', motivo = ? WHERE id = ?", [MOTIVO, t.id]);
  await db.run('INSERT INTO turnos_cambios (turno_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
    [t.id, 'cancelado', `${fr.nombre} · dom 6-dic · turno de noche (vacaciones; sin cubrir)`, MOTIVO]);
  console.log('↻ domingo 6-dic de noche: sin cubrir (Frandivel de vacaciones)');
} else {
  console.log('• Frandivel no tenía turno el domingo 6-dic de noche: no se cambia nada');
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
