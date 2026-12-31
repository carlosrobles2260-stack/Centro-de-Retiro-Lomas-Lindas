// Turnos de seguridad, según lo que Carlos habló con el supervisor (Wilson) el
// 4-dic-2026:
//  1. Horario nuevo: primer turno de 7:00 a. m. a 6:00 p. m. y segundo de
//     6:00 p. m. a 7:00 a. m. Los turnos automáticos que aún no empiezan y
//     tienen el horario viejo (7 a 7) se ajustan; los que el supervisor cambió
//     a mano no se tocan.
//  2. Sábado 5-dic-2026, primer turno (7:00 a. m. a 6:00 p. m.): Jhon Manuel
//     Toledo Florentino (patrullero) cubre la garita como Jefe de garita,
//     porque el titular, Frandivel Silva Victorino, está de vacaciones. Con el
//     puesto «Jefe de garita» la app le abre el Portón durante ese turno.
//     Si Frandivel tiene turno ese día, se cancela con el motivo.
// No envía notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-turno-jhon-garita-2026-12-05.js
import db, { hoyRD } from './db.js';

const MARCA = 'turno_jhon_garita_2026_12_05';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• turno de Jhon en la garita (5-dic-2026) ya cargado antes. No se hace nada.');
  process.exit(0);
}

const FECHA = '2026-12-05';
const MOTIVO = 'Frandivel está de vacaciones; Jhon cubre la garita (indicado por el supervisor Wilson a Carlos el 4-dic-2026).';
const hoy = hoyRD();

// 1. Horario nuevo en los turnos automáticos que aún no empiezan.
const dia = await db.run(
  "UPDATE turnos SET hora_fin = '18:00' WHERE origen = 'auto' AND COALESCE(estado, 'programado') = 'programado' AND hora_inicio = '07:00' AND hora_fin = '19:00' AND fecha > ?",
  [hoy]
);
const noche = await db.run(
  "UPDATE turnos SET hora_inicio = '18:00' WHERE origen = 'auto' AND COALESCE(estado, 'programado') = 'programado' AND hora_inicio = '19:00' AND hora_fin = '07:00' AND fecha >= ?",
  [hoy]
);
console.log(`↻ horario nuevo: ${dia?.changes || 0} turnos de día (hasta 6 p. m.) y ${noche?.changes || 0} de noche (desde 6 p. m.)`);

// 2. Turno de Jhon como Jefe de garita.
const empleadoDe = (email) => db.get(
  'SELECT e.id, e.nombre FROM empleados e JOIN usuarios u ON u.id = e.usuario_id WHERE LOWER(u.email) = ?', [email]
);
const jhon = await empleadoDe('jhon.toledo@personal.lomaslindas');
const frandivel = await empleadoDe('frandivel.silva@personal.lomaslindas');

if (!jhon) {
  console.log('⚠ no se encontró la ficha de empleado de Jhon Toledo: no se registra el turno');
} else {
  const ya = await db.get(
    "SELECT id, puesto, hora_inicio FROM turnos WHERE empleado_id = ? AND fecha = ? AND hora_inicio = '07:00' AND COALESCE(estado, 'programado') <> 'cancelado'",
    [jhon.id, FECHA]
  );
  if (ya) {
    if (ya.puesto !== 'jefe_garita') {
      await db.run("UPDATE turnos SET puesto = 'jefe_garita', hora_fin = '18:00', motivo = ? WHERE id = ?", [MOTIVO, ya.id]);
      console.log('↻ el turno de Jhon del', FECHA, 'pasa a puesto Jefe de garita');
    } else console.log('• Jhon ya tenía su turno de garita el', FECHA);
  } else {
    const info = await db.run(
      `INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, notas, origen, estado, motivo)
       VALUES (?, ?, 'jefe_garita', '07:00', '18:00', 'diurno', ?, 'manual', 'programado', ?)`,
      [jhon.id, FECHA, 'Cubre a Frandivel (vacaciones)', MOTIVO]
    );
    await db.run('INSERT INTO turnos_cambios (turno_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
      [info.lastID, 'agregado', `${jhon.nombre} · sáb 5-dic · Jefe de garita 7:00 a. m. – 6:00 p. m.`, MOTIVO]);
    console.log('✓ turno: Jhon Toledo, Jefe de garita, sábado 5-dic-2026 de 7:00 a. m. a 6:00 p. m.');
  }
}

// El turno de día de Frandivel ese sábado (si lo tenía) se cancela: está de vacaciones.
if (frandivel) {
  const t = await db.get(
    "SELECT id FROM turnos WHERE empleado_id = ? AND fecha = ? AND hora_inicio = '07:00' AND COALESCE(estado, 'programado') <> 'cancelado'",
    [frandivel.id, FECHA]
  );
  if (t) {
    await db.run("UPDATE turnos SET estado = 'cancelado', motivo = ? WHERE id = ?", [MOTIVO, t.id]);
    await db.run('INSERT INTO turnos_cambios (turno_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
      [t.id, 'cancelado', `${frandivel.nombre} · sáb 5-dic · turno de día (vacaciones)`, MOTIVO]);
    console.log('↻ cancelado el turno de día de Frandivel del', FECHA, '(vacaciones)');
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
