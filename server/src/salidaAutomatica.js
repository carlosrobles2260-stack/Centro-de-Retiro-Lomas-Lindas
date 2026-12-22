// Salida automática de invitados a las 24 horas (propuesta de Henry García en
// la Directiva, 14-dic-2026; Carlos pidió prepararla el 22-dic-2026).
// Algunos invitados se van sin que la garita registre su salida y se quedan
// «dentro» días después. Si un INVITADO (no familiares, servicio ni empleados)
// lleva 24 horas dentro, se le marca la salida —a él y a sus acompañantes— a
// la hora en que cumplió las 24 horas.
// La salida queda marcada como «automática» (barrera = 'auto24', sin nadie que
// la registre), aparte de las que valida la garita, para que el supervisor vea
// cuáles no se validaron (pedido de María Isabel: la garita debe validar todas
// las salidas). No manda notificaciones.
import db from './db.js';
import { visitantesDentro, ms } from './presencia.js';
import { saldosRecientes } from './acompanantes.js';
import { registrarSalidaManual } from './acceso.js';

export const HORAS_SALIDA_AUTO = 24;
export const BARRERA_AUTO = 'auto24';
const LIMITE_MS = HORAS_SALIDA_AUTO * 60 * 60 * 1000;
const NOTA = 'Salida automática: cumplió 24 horas dentro sin que la garita marcara su salida.';

// → [{ visitante_id, nombre, desde, salida, acompanantes }]
export async function cerrarInvitadosVencidos(ahora = Date.now()) {
  const dentro = await visitantesDentro();
  const candidatos = new Map(); // id -> desde (ms)
  for (const [id, info] of dentro) candidatos.set(id, ms(info.desde));
  // Acompañantes que se quedaron aunque el invitado ya salió.
  for (const [id, s] of await saldosRecientes()) {
    if (s.saldo > 0 && !candidatos.has(id)) candidatos.set(id, ms(s.desde));
  }
  const vencidos = [...candidatos].filter(([, desde]) => desde && desde + LIMITE_MS <= ahora);
  if (!vencidos.length) return [];

  const ids = vencidos.map(([id]) => id);
  const fichas = new Map((await db.all(
    `SELECT id, nombre, tipo FROM visitantes WHERE id IN (${ids.map(() => '?').join(', ')})`, ids,
  )).map((v) => [Number(v.id), v]));

  const cerrados = [];
  for (const [id, desde] of vencidos) {
    const v = fichas.get(Number(id));
    if (!v || (v.tipo || 'invitado') !== 'invitado') continue;
    const salida = desde + LIMITE_MS;
    const r = await registrarSalidaManual(id, null, salida, { barrera: BARRERA_AUTO, nota: NOTA });
    if (r) cerrados.push({ visitante_id: Number(id), nombre: v.nombre, desde, salida, acompanantes: r.acompanantes });
  }
  return cerrados;
}

let corriendo = false;
async function revisar() {
  if (corriendo) return;
  corriendo = true;
  try {
    const c = await cerrarInvitadosVencidos();
    if (c.length) console.log(`🕛 Salida automática (24 h): ${c.length} invitado(s).`);
  } catch (e) {
    console.warn('Salida automática de invitados:', e.message);
  } finally {
    corriendo = false;
  }
}

// Cada 10 minutos (y al arrancar).
export function iniciarSalidaAutomatica() {
  revisar();
  setInterval(revisar, 10 * 60 * 1000);
}
