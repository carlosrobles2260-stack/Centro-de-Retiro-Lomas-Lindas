// Rotaciones de los patrulleros. Cada jefe de garita trabaja con una pareja
// fija de patrulleros: los mismos días y en el mismo turno (día o noche).
// Equipos de tres, según Wilson (13-dic-2026, corregido el mismo día):
//  - Teodoro de los Santos: Jhoseth Acevedo y Porfirio de Jesús (Daniel).
//  - Frandivel Silva: Fernando Reynoso y Jhon Toledo Florentino.
//  - Bruno Mejía: Elisandro Reynoso y Fernando Lorenzo.
// (Primero se dijo que Fernando Reynoso iba con Teodoro: si su rotación vino
// de este seed, se corrige a la de Frandivel.)
// Para cada patrullero copia la rotación activa de su jefe (patrón y día de
// inicio) con el puesto «Patrulla», y crea sus turnos de las próximas 4
// semanas. No le crea turno los días que ya tiene uno puesto a mano, y si el
// supervisor ya puso a alguien a cubrirlo, ese turno pasa a ser el suyo.
// - Una sola vez por patrullero y jefe (marca propia): si después el
//   supervisor la cambia o la pausa en la app, este seed no la vuelve a tocar.
// - No toca una rotación que el supervisor haya cargado él mismo.
// No envía notificaciones.
// Uso: docker compose exec -T server node src/seed-rotaciones-patrulleros.js
import db from './db.js';
import { generarTurnos, limpiarFuturos } from './turnosAuto.js';
import { isoFecha } from './fechaIso.js';

const DICHO = '13-dic-2026';
const EQUIPOS = {
  'teodoro.delossantos@personal.lomaslindas': ['jhoseth.acevedo@personal.lomaslindas', 'porfirio.dejesus@personal.lomaslindas'],
  'frandivel.silva@personal.lomaslindas': ['fernando.reynoso@personal.lomaslindas', 'jhon.toledo@personal.lomaslindas'],
  'bruno.mejia@personal.lomaslindas': ['elisandro.reynoso@personal.lomaslindas', 'fernando.lorenzo@personal.lomaslindas'],
};

const empleadoDe = (email) => db.get(
  'SELECT e.id, e.nombre FROM empleados e JOIN usuarios u ON u.id = e.usuario_id WHERE LOWER(u.email) = ? AND e.activo = 1', [email]
);
const anotar = (rotacionId, accion, detalle, motivo) => db.run(
  'INSERT INTO turnos_cambios (rotacion_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)', [rotacionId, accion, detalle, motivo]
);

for (const [jefeEmail, patrulleros] of Object.entries(EQUIPOS)) {
  const jefe = await empleadoDe(jefeEmail);
  if (!jefe) { console.log('⚠ no se encontró la ficha de', jefeEmail); continue; }
  const rj = await db.get('SELECT patron, inicio FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1 ORDER BY id DESC', [jefe.id]);
  if (!rj) { console.log('⚠ el jefe no tiene rotación activa:', jefe.nombre); continue; }
  const inicio = isoFecha(rj.inicio);

  for (const email of patrulleros) {
    const marca = `rotacion_patrullero_${email}_con_${jefeEmail}`;
    if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [marca])) {
      console.log('• rotación ya cargada antes:', email);
      continue;
    }
    const pat = await empleadoDe(email);
    if (!pat) { console.log('⚠ no se encontró la ficha de', email); continue; }
    const notas = `Va con ${jefe.nombre} (según Wilson, ${DICHO})`;
    const motivo = `Equipo indicado por el supervisor Wilson a Carlos el ${DICHO}.`;
    const actual = await db.get('SELECT * FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1 ORDER BY id DESC', [pat.id]);

    if (!actual) {
      const info = await db.run(
        "INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, notas) VALUES (?, 'patrulla', ?, ?, ?)",
        [pat.id, rj.patron, inicio, notas]
      );
      await anotar(info.lastID, 'rotacion_nueva', `${pat.nombre} · Patrulla · mismos días y turno que ${jefe.nombre} (${rj.patron} desde el ${inicio})`, motivo);
      console.log(`✓ rotación: ${pat.nombre} con ${jefe.nombre} (${await generarTurnos({ rotacionId: info.lastID })} turnos)`);
    } else if (String(actual.notas || '').startsWith('Va con ')) {
      // La cargó este seed con otro jefe: se corrige.
      if (actual.patron !== rj.patron || isoFecha(actual.inicio) !== inicio || actual.notas !== notas) {
        await db.run("UPDATE rotaciones_turno SET puesto = 'patrulla', patron = ?, inicio = ?, notas = ? WHERE id = ?", [rj.patron, inicio, notas, actual.id]);
        const quitados = await limpiarFuturos(actual.id);
        await anotar(actual.id, 'rotacion_cambiada', `${pat.nombre}: ahora con ${jefe.nombre} (${rj.patron} desde el ${inicio})`, `Corrección: ${motivo}`);
        console.log(`↻ corregida: ${pat.nombre} ahora con ${jefe.nombre} (quitados ${quitados}, creados ${await generarTurnos({ rotacionId: actual.id })})`);
      }
    } else {
      console.log('• ya tenía una rotación cargada por el supervisor (no se toca):', pat.nombre);
    }
    await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [marca, new Date().toISOString()]);
  }
}
process.exit(0);
