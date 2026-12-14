// Turnos automáticos de 12 horas (día y noche) a partir de la rotación de cada
// persona. Genera las próximas 4 semanas y se repite cada 6 horas, así los
// turnos se van extendiendo solos. Nunca toca un turno que ya existe (ni los
// cambiados ni los cancelados por el supervisor): solo crea los que faltan.
import db, { hoyRD } from './db.js';

export const SEMANAS = 4;
// Primer turno de 7:00 a. m. a 6:00 p. m. y segundo de 6:00 p. m. a 7:00 a. m.
// (confirmado por el supervisor, Wilson, el 4-dic-2026).
export const HORARIO = { D: ['07:00', '18:00', 'diurno'], N: ['18:00', '07:00', 'nocturno'] };
const isoFecha = (v) => (v instanceof Date
  ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  : String(v).slice(0, 10));
const masDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dias = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);

export function codigos(patron) {
  return String(patron || '').toUpperCase().split(/[\s,;-]+/).filter((c) => ['D', 'N', 'L'].includes(c));
}
// Código (D/N/L) que le toca a una rotación en una fecha.
export function codigoEn(rot, fecha) {
  const c = codigos(rot.patron); if (!c.length) return 'L';
  const n = dias(isoFecha(rot.inicio), fecha);
  return c[((n % c.length) + c.length) % c.length];
}

let corriendo = false;
export async function generarTurnos({ rotacionId = null } = {}) {
  if (corriendo) return 0;
  corriendo = true;
  try {
    const hoy = hoyRD(); const hasta = masDias(hoy, SEMANAS * 7 - 1);
    const rots = await db.all(`SELECT * FROM rotaciones_turno WHERE activo = 1${rotacionId ? ' AND id = ?' : ''}`, rotacionId ? [rotacionId] : []);
    let creados = 0;
    for (const r of rots) {
      const existentes = new Set((await db.all('SELECT fecha FROM turnos WHERE rotacion_id = ? AND fecha >= ?', [r.id, hoy])).map((t) => isoFecha(t.fecha)));
      // Si la persona ya tiene otro turno ese día (puesto a mano o cubriendo a
      // alguien), no se le crea otro: no queda repetida ni sin descanso.
      // Tampoco si ese día figura que no puede venir («SIN CUBRIR: …»): estaría
      // ausente y trabajando a la vez.
      for (const t of await db.all(
        "SELECT fecha FROM turnos WHERE empleado_id = ? AND fecha >= ? AND (estado <> 'cancelado' OR motivo LIKE 'SIN CUBRIR%') AND (rotacion_id IS NULL OR rotacion_id <> ?)",
        [r.empleado_id, hoy, r.id])) existentes.add(isoFecha(t.fecha));
      // Días en que el supervisor ya puso a alguien a cubrir a esta persona
      // («No viene X: … Lo cubre Y.»): ese turno pasa a ser el de su rotación
      // en lugar de crearle uno nuevo (si no, saldría trabajando estando ausente).
      const emp = await db.get('SELECT nombre FROM empleados WHERE id = ?', [r.empleado_id]);
      const cubiertos = emp ? await db.all(
        "SELECT id, fecha, tipo, hora_inicio FROM turnos WHERE fecha >= ? AND rotacion_id IS NULL AND estado <> 'cancelado' AND motivo LIKE ?",
        [hoy, `No viene ${emp.nombre}%`]) : [];
      for (let f = (isoFecha(r.inicio) > hoy ? isoFecha(r.inicio) : hoy); f <= hasta; f = masDias(f, 1)) {
        const cod = codigoEn(r, f);
        if (cod === 'L' || existentes.has(f)) continue;
        const cubre = cubiertos.find((t) => isoFecha(t.fecha) === f && (t.tipo === 'nocturno' || String(t.hora_inicio) >= '18:00') === (cod === 'N'));
        if (cubre) {
          await db.run('UPDATE turnos SET rotacion_id = ? WHERE id = ?', [r.id, cubre.id]);
          continue;
        }
        const [ini, fin, tipo] = HORARIO[cod];
        await db.run(
          "INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, rotacion_id, estado) VALUES (?, ?, ?, ?, ?, ?, 'auto', ?, 'programado')",
          [r.empleado_id, f, r.puesto, ini, fin, tipo, r.id]
        );
        creados += 1;
      }
    }
    if (creados) console.log(`🗓️ Turnos automáticos creados: ${creados}`);
    return creados;
  } finally { corriendo = false; }
}

// Al cambiar o pausar una rotación: quita sus turnos FUTUROS que no fueron
// cambiados a mano (sin motivo), para regenerarlos con el patrón nuevo.
export async function limpiarFuturos(rotacionId) {
  const manana = masDias(hoyRD(), 1);
  const r = await db.run("DELETE FROM turnos WHERE rotacion_id = ? AND origen = 'auto' AND motivo IS NULL AND fecha >= ?", [rotacionId, manana]);
  return r.changes || 0;
}

export function iniciarTurnosAutomaticos() {
  setTimeout(() => generarTurnos().catch((e) => console.warn('Turnos automáticos:', e.message)), 20 * 1000);
  setInterval(() => generarTurnos().catch((e) => console.warn('Turnos automáticos:', e.message)), 6 * 3600 * 1000);
}
