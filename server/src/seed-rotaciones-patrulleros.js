// Rotaciones de los patrulleros. Cada jefe de garita trabaja con una pareja
// fija de patrulleros: los mismos días y en el mismo turno (día o noche).
// Wilson se lo va diciendo a Carlos y se agregan aquí:
//  - 13-dic-2026: Fernando Reynoso Santos va con Teodoro de los Santos.
// Para cada patrullero copia la rotación activa de su jefe (patrón y día de
// inicio) con el puesto «Patrulla», y crea sus turnos de las próximas 4
// semanas (sin repetir días en que ya tenga un turno puesto a mano).
// - Una sola vez por patrullero (marca propia): si después el supervisor la
//   cambia o la pausa en la app, este seed no la vuelve a tocar.
// - No crea nada si el patrullero ya tiene una rotación activa.
// No envía notificaciones.
// Uso: docker compose exec -T server node src/seed-rotaciones-patrulleros.js
import db from './db.js';
import { generarTurnos } from './turnosAuto.js';
import { isoFecha } from './fechaIso.js';

const PAREJAS = [
  { patrullero: 'fernando.reynoso@personal.lomaslindas', jefe: 'teodoro.delossantos@personal.lomaslindas', dicho: '13-dic-2026' },
];

const empleadoDe = (email) => db.get(
  'SELECT e.id, e.nombre FROM empleados e JOIN usuarios u ON u.id = e.usuario_id WHERE LOWER(u.email) = ? AND e.activo = 1', [email]
);

for (const p of PAREJAS) {
  const marca = `rotacion_patrullero_${p.patrullero}`;
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [marca])) {
    console.log('• rotación ya cargada antes:', p.patrullero);
    continue;
  }
  const pat = await empleadoDe(p.patrullero);
  const jefe = await empleadoDe(p.jefe);
  if (!pat || !jefe) { console.log('⚠ no se encontró la ficha de', !pat ? p.patrullero : p.jefe); continue; }
  const rj = await db.get('SELECT patron, inicio FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1 ORDER BY id DESC', [jefe.id]);
  if (!rj) { console.log('⚠ el jefe no tiene rotación activa:', jefe.nombre); continue; }
  if (await db.get('SELECT id FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [pat.id])) {
    console.log('• ya tenía rotación activa (no se toca):', pat.nombre);
  } else {
    const inicio = isoFecha(rj.inicio);
    const info = await db.run(
      "INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, notas) VALUES (?, 'patrulla', ?, ?, ?)",
      [pat.id, rj.patron, inicio, `Va con ${jefe.nombre} (según Wilson, ${p.dicho})`]
    );
    await db.run('INSERT INTO turnos_cambios (rotacion_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
      [info.lastID, 'rotacion_nueva', `${pat.nombre} · Patrulla · mismos días y turno que ${jefe.nombre} (${rj.patron} desde el ${inicio})`,
        `Pareja indicada por el supervisor Wilson a Carlos el ${p.dicho}.`]);
    const creados = await generarTurnos({ rotacionId: info.lastID });
    console.log(`✓ rotación: ${pat.nombre} con ${jefe.nombre} (${creados} turnos)`);
  }
  await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [marca, new Date().toISOString()]);
}
process.exit(0);
