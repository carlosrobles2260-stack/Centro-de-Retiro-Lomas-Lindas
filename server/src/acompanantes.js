// Acompañantes de un invitado que siguen DENTRO (12-dic-2026).
//
// Problema que cierra: un invitado con 2 acompañantes entraba con ellos, salía
// solo y volvía a entrar con otros 2; como la salida «sacaba» a todos, el
// sistema contaba 3 personas dentro cuando había 5.
//
// Ahora cada movimiento del Portón lleva cuántos acompañantes se mueven:
//   - entrada (tipo visitante): los que ENTRAN con él esta vez (la garita lo confirma).
//   - salida  (tipo visitante): los que SALEN con él (la garita lo confirma).
//     Una salida vieja sin número (antes de este cambio) cuenta como «salieron todos».
//   - salida  (tipo 'acompanantes', sujeto_id = invitado): acompañantes que
//     salieron por su cuenta («Ya salieron» en Personas dentro).
// El saldo es lo que entró menos lo que salió. Al volver a entrar, su cupo es
// lo autorizado menos los que siguen dentro.
import db from './db.js';

// Fecha → milisegundos (SQLite la da sin zona: es UTC; Postgres da Date).
export function ms(f) {
  if (!f) return 0;
  if (f instanceof Date) return f.getTime();
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? 0 : t;
}

// «10:15 a. m.» en hora de República Dominicana.
export function horaRD(f) {
  const t = ms(f);
  if (!t) return '';
  return new Date(t).toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit', hour12: true });
}

// «2026-12-12»: el día en República Dominicana de una fecha del servidor.
export function diaRDde(f) {
  const t = ms(f);
  return t ? new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }) : null;
}

// Aplica un movimiento al saldo.
function aplicar(saldo, fila) {
  const n = fila.acompanantes == null ? null : Math.max(0, Number(fila.acompanantes) || 0);
  if (fila.tipo_sujeto === 'acompanantes') return Math.max(0, saldo - (n || 0));
  if (fila.direccion === 'entrada') return saldo + (n || 0);
  return n == null ? 0 : Math.max(0, saldo - n); // salida del invitado
}

// Saldo de un invitado. Con `antesDe` (id de un acceso) no cuenta ese
// movimiento ni los siguientes: sirve para saber el cupo al confirmarlo.
export async function saldoAcompanantes(visitanteId, { antesDe = null } = {}) {
  const filas = await db.all(
    `SELECT id, tipo_sujeto, direccion, acompanantes FROM accesos
      WHERE tipo_sujeto IN ('visitante', 'acompanantes') AND sujeto_id = ?${antesDe ? ' AND id < ?' : ''}
      ORDER BY id`,
    antesDe ? [visitanteId, antesDe] : [visitanteId]
  );
  return filas.reduce(aplicar, 0);
}

// Saldos de todos los invitados con movimientos en los últimos 30 días
// (para «Personas dentro»). → Map visitante_id -> { saldo, ultima: fila }
export async function saldosRecientes() {
  const desde = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  const filas = await db.all(
    `SELECT id, tipo_sujeto, sujeto_id, direccion, acompanantes, fecha FROM accesos
      WHERE tipo_sujeto IN ('visitante', 'acompanantes') AND fecha >= ?
      ORDER BY id`,
    [desde]
  );
  const mapa = new Map();
  for (const f of filas) {
    const id = Number(f.sujeto_id);
    const previo = mapa.get(id) || { saldo: 0, ultima: null, desde: null };
    const saldo = aplicar(previo.saldo, f);
    // Desde cuándo hay acompañantes dentro (la primera entrada con saldo > 0).
    const desdeFila = saldo > 0 ? (previo.saldo > 0 ? previo.desde : f.fecha) : null;
    mapa.set(id, { saldo, ultima: f.tipo_sujeto === 'visitante' ? f : previo.ultima, desde: desdeFila });
  }
  return mapa;
}
