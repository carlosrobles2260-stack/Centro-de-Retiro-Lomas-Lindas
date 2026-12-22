// Regla de Lomas Lindas: a los invitados y familiares de un propietario los
// invita SOLO el propietario, desde su cuenta. La garita y la oficina no los
// crean ni los cambian de propietario: solo registran la entrada de quien ya
// está invitado para hoy. Los proveedores y contratistas sí los puede
// registrar la garita.
import db, { hoyRD } from './db.js';
import { fechaLarga } from './paseOffline.js';
import { estaDentro } from './acceso.js';
import { horaRD, diaRDde } from './acompanantes.js';

export const SOLO_DEL_PROPIETARIO = ['invitado', 'familiar'];

export const SOLO_PROPIETARIO_CREA =
  'Los invitados y familiares los agrega solo el propietario desde su cuenta (Mi cuenta › Invitados o Familia). ' +
  'Si la persona está en la garita, llama al propietario para que le envíe la invitación; cuando le llegue, escanea su QR. ' +
  'Si es un proveedor o contratista, elige el tipo «Proveedor».';

// ¿Se puede registrar a mano la entrada de este visitante hoy?
// Devuelve el aviso (que dice qué hacer) o null si puede entrar.
export function revisarEntradaManual(v, hoy = hoyRD()) {
  if (!v) return 'Ese visitante ya no existe. Toca «Cancelar», vuelve a abrir el formulario y búscalo otra vez.';
  if (!SOLO_DEL_PROPIETARIO.includes(v.tipo)) return null;
  if (Number(v.nombre_pendiente) === 1) {
    return 'Esta invitación todavía no se ha abierto: el invitado no ha escrito su nombre. Pídele que abra el enlace que le envió el propietario y complete sus datos; después escanea su QR.';
  }
  const dia = v.fecha_visita ? String(v.fecha_visita).slice(0, 10) : null;
  if (v.tipo === 'invitado' && dia && !valeElDia(v, hoy)) {
    const fin = ultimoDiaVisita(v);
    const cuando = fin !== dia ? `del ${fechaLarga(dia)} al ${fechaLarga(fin)}` : `para el ${fechaLarga(dia)}`;
    return `La invitación de ${v.nombre} es ${cuando}, no para hoy. ` +
      'Llama al propietario: él puede cambiar el día desde su cuenta (Invitados › «Cambiar día»). Después búscalo aquí otra vez o escanea su QR.';
  }
  return null;
}

// Último día de la invitación (aaaa-mm-dd): «fecha_hasta» si se queda varios
// días; si no, el día de la visita. null = invitación vieja sin día fijo.
export function ultimoDiaVisita(v) {
  const d = v?.fecha_visita ? String(v.fecha_visita).slice(0, 10) : null;
  const h = v?.fecha_hasta ? String(v.fecha_hasta).slice(0, 10) : null;
  return d && h && h > d ? h : d;
}
// ¿La invitación vale ese día? (del día de la visita al último día).
export function valeElDia(v, dia = hoyRD()) {
  const d = v?.fecha_visita ? String(v.fecha_visita).slice(0, 10) : null;
  if (!d) return true;
  return dia >= d && dia <= ultimoDiaVisita(v);
}

// ── Nadie se registra dos veces ─────────────────────────────────────────────
// La misma persona puede tener dos fichas (p. ej., la de su invitación y otra
// vieja de la garita): se reconocen por la cédula.
async function mismaPersona(v) {
  const doc = String(v.documento || '').trim();
  if (!doc) return [Number(v.id)];
  const filas = await db.all('SELECT id FROM visitantes WHERE id = ? OR documento = ?', [v.id, doc]);
  return [...new Set([Number(v.id), ...filas.map((f) => Number(f.id))])];
}

const ESTADO = { pendiente: 'Pendiente', autorizada: 'Autorizada', dentro: 'Dentro', finalizada: 'Finalizada', rechazada: 'Rechazada' };

// ¿Ya está dentro o ya tiene una visita abierta? Devuelve el aviso (con qué
// hacer) o null. excluirVisita: la visita que se está cambiando de estado.
export async function revisarDoble(v, { excluirVisita = null, soloDentro = false } = {}) {
  const ids = await mismaPersona(v);
  const lista = ids.map(() => '?').join(', ');
  for (const id of ids) {
    if (await estaDentro('visitante', id)) {
      const e = await db.get("SELECT fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' ORDER BY id DESC LIMIT 1", [id]);
      return `${v.nombre} ya está dentro: entró por el Portón ${conPunto(cuando(e?.fecha))} No se registra dos veces. ` +
        'Si ya se fue sin escanear, márcale la salida en «Personas dentro» › «Marcar salida» y vuelve a registrarlo.';
    }
  }
  const otra = await db.get(
    `SELECT id, estado, COALESCE(fecha_entrada, creado_en) AS fecha FROM visitas
      WHERE visitante_id IN (${lista}) AND estado IN (${soloDentro ? "'dentro'" : "'pendiente', 'autorizada', 'dentro'"})
        AND id <> ? ORDER BY id DESC LIMIT 1`,
    [...ids, excluirVisita ?? 0]
  );
  if (!otra) return null;
  if (otra.estado === 'dentro') {
    return `${v.nombre} ya está dentro: la garita registró su entrada ${conPunto(cuando(otra.fecha))} No se registra dos veces. ` +
      'Si ya se fue, búscala en la lista de visitas y toca «Registrar salida».';
  }
  return `${v.nombre} ya tiene una visita registrada ${cuando(otra.fecha)} (estado «${ESTADO[otra.estado]}»). No la registres otra vez: ` +
    `búscala en la lista de visitas y toca «${otra.estado === 'pendiente' ? 'Autorizar' : 'Registrar entrada'}». Si fue un error, la oficina o el supervisor la puede eliminar.`;
}

const conPunto = (t) => (t.endsWith('.') ? t : t + '.');

function cuando(f) {
  if (!f) return 'antes';
  const dia = diaRDde(f);
  return dia === hoyRD() ? `hoy a las ${horaRD(f)}` : `el ${fechaLarga(dia)} a las ${horaRD(f)}`;
}

// Día de la visita del invitado: su QR fijo vale solo ese día. Se puede
// invitar con hasta MAX_DIAS_ANTES de anticipación.
export const MAX_DIAS_ANTES = 90;
export function revisarFechaVisita(valor) {
  if (valor === undefined || valor === null || valor === '') return { valor: hoyRD() };
  const f = String(valor).slice(0, 10);
  const d = new Date(`${f}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f) {
    return { error: 'No se entendió el día de la visita. Elige «Hoy», «Mañana» u otro día en el calendario.' };
  }
  const hoy = hoyRD();
  if (f < hoy) return { error: 'Ese día ya pasó. Elige «Hoy» o un día que venga.' };
  const limite = new Date(Date.parse(`${hoy}T12:00:00Z`) + MAX_DIAS_ANTES * 864e5).toISOString().slice(0, 10);
  if (f > limite) return { error: `Solo se puede invitar con hasta ${MAX_DIAS_ANTES} días de anticipación. Elige un día más cercano; después puedes cambiarlo con «Cambiar día».` };
  return { valor: f };
}

// Hasta qué día se queda (invitado de varios días, p. ej. un fin de semana).
// Vacío o el mismo día de la visita: un solo día (null).
export const MAX_DIAS_ESTADIA = 15;
export function revisarFechaHasta(valor, desde) {
  if (valor === undefined || valor === null || valor === '') return { valor: null };
  const f = String(valor).slice(0, 10);
  const d = new Date(`${f}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== f) {
    return { error: 'No se entendió hasta qué día se queda. Elige el día en el calendario o deja «Solo ese día».' };
  }
  if (f < desde) return { error: 'El día en que se va no puede ser antes del día en que llega. Elige el mismo día o uno después.' };
  if (f === desde) return { valor: null };
  const limite = new Date(Date.parse(`${desde}T12:00:00Z`) + (MAX_DIAS_ESTADIA - 1) * 864e5).toISOString().slice(0, 10);
  if (f > limite) {
    return { error: `Una invitación puede durar hasta ${MAX_DIAS_ESTADIA} días. ¿Se queda más? Invítalo por ${MAX_DIAS_ESTADIA} días y, cuando le falte poco, toca «Cambiar día» para alargarla.` };
  }
  return { valor: f };
}
