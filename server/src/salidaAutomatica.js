// Salida automática de invitados al VENCER su invitación (propuesta de Henry
// García en la Directiva, 14-dic-2026; Carlos, 22-dic-2026: «no es 24 horas,
// es la hora de vencimiento de la invitación», porque un invitado puede venir
// un fin de semana).
// Algunos invitados se van sin que la garita registre su salida y se quedan
// «dentro» días después. Si un INVITADO (no familiares, servicio ni empleados)
// sigue dentro cuando termina el último día de su invitación —«Hasta» si se
// queda varios días, o el día de la visita—, se le marca la salida, a él y a
// sus acompañantes, a las 11:59 p. m. de ese día. Nunca antes de que termine
// el día en que entró.
// La salida queda marcada como «automática» (barrera = 'auto', sin nadie que
// la registre), aparte de las que valida la garita (pedido de María Isabel: la
// garita debe validar todas las salidas). Si después escanea en el carril de
// salida, esa salida la confirma (ver acceso.js). No manda notificaciones.
import db from './db.js';
import { visitantesDentro, ms } from './presencia.js';
import { saldosRecientes, diaRDde } from './acompanantes.js';
import { registrarSalidaManual } from './acceso.js';
import { ultimoDiaVisita } from './reglasInvitacion.js';

export const BARRERA_AUTO = 'auto';
const NOTA = 'Salida automática: venció su invitación y la garita no había marcado su salida.';

// Fin del día en República Dominicana (UTC-4, sin horario de verano): 11:59:59 p. m.
export const finDelDiaRD = (dia) => Date.parse(`${dia}T23:59:59-04:00`);

// Cuándo vence la invitación de un invitado que entró en `desdeMs`.
export function venceEn(v, desdeMs) {
  const entro = diaRDde(new Date(desdeMs).toISOString());
  const ultimo = ultimoDiaVisita(v);
  return finDelDiaRD(ultimo && ultimo > entro ? ultimo : entro);
}

// → [{ visitante_id, nombre, desde, salida, acompanantes }]
export async function cerrarInvitadosVencidos(ahora = Date.now()) {
  const dentro = await visitantesDentro();
  const candidatos = new Map(); // id -> desde (ms)
  for (const [id, info] of dentro) candidatos.set(id, ms(info.desde));
  // Acompañantes que se quedaron aunque el invitado ya salió.
  for (const [id, s] of await saldosRecientes()) {
    if (s.saldo > 0 && !candidatos.has(id)) candidatos.set(id, ms(s.desde));
  }
  // Solo los que entraron antes de que terminara el día de hoy (ya vencidos o por vencer).
  const posibles = [...candidatos].filter(([, desde]) => desde && desde < ahora);
  if (!posibles.length) return [];

  const ids = posibles.map(([id]) => id);
  const fichas = new Map((await db.all(
    `SELECT id, nombre, tipo, fecha_visita, fecha_hasta FROM visitantes WHERE id IN (${ids.map(() => '?').join(', ')})`, ids,
  )).map((v) => [Number(v.id), v]));

  const cerrados = [];
  for (const [id, desde] of posibles) {
    const v = fichas.get(Number(id));
    if (!v || (v.tipo || 'invitado') !== 'invitado') continue;
    const salida = venceEn(v, desde);
    if (salida > ahora) continue; // su invitación todavía vale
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
    if (c.length) console.log(`🕛 Salida automática (invitación vencida): ${c.length} invitado(s).`);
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
