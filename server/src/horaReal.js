// Hora REAL de un registro atrasado (13-dic-2026).
//
// Problema que cierra: el guardia no pudo entrar a la plataforma durante su
// turno y, al volver, marcó las salidas: quedaban con la hora en que las
// marcó, no con la hora en que la persona se fue. Ahora «Marcar salida»,
// «Registrar salida», «Registrar visita» y «Ya está dentro» aceptan
// «¿A qué hora?» (por defecto, la hora actual).
import { client } from './db.js';
import { ms, horaRD } from './acompanantes.js';

const HORAS_ATRAS = 48;

// valor: fecha ISO (la pantalla ya la calcula en hora de RD). Vacío = ahora.
// → { ms } (null = usar la hora actual) o { error } con qué hacer.
export function leerHoraReal(valor, { noAntesDe = null, que = 'salida' } = {}) {
  if (valor == null || valor === '') return { ms: null };
  const t = Date.parse(String(valor));
  if (Number.isNaN(t)) return { error: `La hora de ${que} no es válida. Elígela de nuevo en el reloj, o déjala como está para usar la hora actual.` };
  const ahora = Date.now();
  if (t > ahora + 2 * 60 * 1000) return { error: `La hora de ${que} no puede ser más tarde que ahora. Elige una hora que ya pasó.` };
  if (t < ahora - HORAS_ATRAS * 3600 * 1000) {
    return { error: `Solo se pueden anotar horas de los últimos 2 días. Si fue antes, anótala con la hora actual y escribe la hora real en las notas, o avisa a la oficina.` };
  }
  if (noAntesDe && t < ms(noAntesDe)) {
    return { error: `La hora de ${que} no puede ser antes de su entrada (${horaRD(noAntesDe)}). Elige una hora posterior.` };
  }
  return { ms: Math.min(t, ahora) };
}

// Para la columna accesos.fecha: PostgreSQL (TIMESTAMPTZ) con zona; SQLite
// en el mismo formato que su datetime('now') (hora universal, sin zona).
export function fechaAccesos(t) {
  const iso = new Date(t).toISOString();
  return client === 'postgres' ? iso : iso.slice(0, 19).replace('T', ' ');
}
