// «Entró con…» (13-dic-2026): invitados que llegan en el carro de otro.
//
// Problema que cierra: la garita confirmaba solo CUÁNTOS acompañantes entraban
// con un invitado, no quiénes. Si en el carro venía otra persona con su propia
// invitación (p. ej., Yeraldin en el carro de otro invitado), su invitación
// seguía «pendiente» y aparecía en «Aún no llegan hoy» aunque estaba dentro.
//
// Ahora cada una queda con SU entrada (tabla accesos) y `entro_con` = el
// invitado con quien llegó:
//   - En el Portón, al confirmar la entrada: «¿Vienen otros invitados de este
//     propietario?» (pendientesDelAnfitrion) y, al salir, «¿Salen también los
//     que entraron con él?» (entraronConEl).
//   - Después, desde «Aún no llegan hoy» › «Ya está dentro» (companerosDentro
//     + registrarEntradaCon), también con la hora real.
import db from './db.js';
import { estaDentroTodo } from './acceso.js';
import { visitantesDentro } from './presencia.js';
import { invitadosEsperadosHoy } from './esperados.js';
import { saldoAcompanantes, horaRD } from './acompanantes.js';
import { fechaAccesos } from './horaReal.js';

const enLista = (ids) => ids.map(() => '?').join(', ');

// Invitados del mismo propietario con invitación para hoy que aún no llegan
// (la misma lista que «Aún no llegan hoy»), sin contar al propio invitado.
export async function pendientesDelAnfitrion(visitanteId) {
  const v = await db.get('SELECT id, propietario_id FROM visitantes WHERE id = ?', [visitanteId]);
  if (!v?.propietario_id) return [];
  const { personas } = await invitadosEsperadosHoy();
  return personas
    .filter((p) => p.via === 'invitacion' && p.nombre && Number(p.propietario_id) === Number(v.propietario_id) && Number(p.id) !== Number(v.id))
    .map((p) => ({ id: p.id, nombre: p.nombre, acompanantes: p.acompanantes || 0, grupo: p.grupo || null }));
}

// Quienes entraron en el carro de este invitado y siguen dentro.
export async function entraronConEl(visitanteId) {
  const filas = await db.all(
    `SELECT a.sujeto_id AS id, v.nombre FROM accesos a JOIN visitantes v ON v.id = a.sujeto_id
      WHERE a.tipo_sujeto = 'visitante' AND a.direccion = 'entrada' AND a.entro_con = ?
        AND a.id = (SELECT MAX(b.id) FROM accesos b WHERE b.tipo_sujeto = 'visitante' AND b.sujeto_id = a.sujeto_id AND b.direccion = 'entrada')`,
    [visitanteId]
  );
  if (!filas.length) return [];
  const dentro = await visitantesDentro(filas.map((f) => Number(f.id)));
  return filas.filter((f) => dentro.get(Number(f.id))?.via === 'porton').map((f) => ({ id: Number(f.id), nombre: f.nombre }));
}

// Invitados del mismo propietario que están dentro ahora (para elegir «con quién entró»).
export async function companerosDentro(visitanteId) {
  const v = await db.get('SELECT id, propietario_id FROM visitantes WHERE id = ?', [visitanteId]);
  if (!v?.propietario_id) return [];
  const otros = await db.all("SELECT id, nombre FROM visitantes WHERE propietario_id = ? AND id <> ? AND tipo IN ('invitado', 'familiar')", [v.propietario_id, v.id]);
  if (!otros.length) return [];
  const dentro = await visitantesDentro(otros.map((o) => Number(o.id)));
  return otros
    .filter((o) => dentro.has(Number(o.id)))
    .map((o) => ({ id: Number(o.id), nombre: o.nombre, entrada: dentro.get(Number(o.id)).desde, entro_a: horaRD(dentro.get(Number(o.id)).desde) }))
    .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre), 'es'));
}

// Registra la entrada de un invitado que llegó con otro (o sin registrarse).
// Lanza un Error con un mensaje que dice qué hacer. → { id, nombre, acceso_id }
export async function registrarEntradaCon({ visitanteId, conId = null, acompanantes = 0, fechaMs = null, usuarioId = null, placa = null, barrera = 'manual' }) {
  const v = await db.get('SELECT id, nombre, tipo, codigo, propietario_id, acompanantes, nombre_pendiente FROM visitantes WHERE id = ?', [visitanteId]);
  if (!v || !['invitado', 'familiar'].includes(v.tipo)) throw new Error('No se encontró esa invitación. Toca «Actualizar» para ver la lista al día.');
  if (Number(v.nombre_pendiente) === 1) {
    throw new Error('Esta invitación todavía no tiene nombre. Pídele al propietario que la complete, o registra a la persona con «+ Registrar visita».');
  }
  if (await estaDentroTodo('visitante', v.id)) throw new Error(`${v.nombre} ya figura dentro. Toca «Actualizar» para ver la lista al día.`);
  let con = null;
  if (conId) {
    con = await db.get('SELECT id, nombre, propietario_id FROM visitantes WHERE id = ?', [conId]);
    if (!con || Number(con.propietario_id) !== Number(v.propietario_id)) {
      throw new Error('Solo se puede marcar que entró con un invitado del mismo propietario. Elige otro, o «Entró sin registrarse».');
    }
    if (!(await visitantesDentro([Number(con.id)])).has(Number(con.id))) {
      throw new Error(`${con.nombre} ya no figura dentro. Elige otro, o «Entró sin registrarse».`);
    }
  }
  const autorizados = Math.max(0, Number(v.acompanantes) || 0);
  const cupo = Math.max(0, autorizados - (await saldoAcompanantes(v.id)));
  const n = Math.trunc(Number(acompanantes) || 0);
  if (n < 0 || n > cupo) {
    throw new Error(autorizados
      ? `${v.nombre} tiene ${cupo} acompañante${cupo === 1 ? '' : 's'} autorizado${cupo === 1 ? '' : 's'}: elige de 0 a ${cupo}. Si vinieron más, el propietario debe aumentar el número en su invitación.`
      : `${v.nombre} no tiene acompañantes autorizados. Si vino alguien más, el propietario debe agregarlo en su invitación.`);
  }
  const ins = await db.run(
    `INSERT INTO accesos (tipo_sujeto, sujeto_id, codigo, direccion, barrera, registrado_por, acompanantes, placa, entro_con, fecha)
     VALUES ('visitante', ?, ?, 'entrada', ?, ?, ?, ?, ?, ?)`,
    [v.id, v.codigo, barrera, usuarioId, autorizados > 0 ? n : null, placa, con ? con.id : null, fechaAccesos(fechaMs || Date.now())]
  );
  return { id: v.id, nombre: v.nombre, acceso_id: ins.lastID, con: con ? con.nombre : null };
}

// Nombres de «entró con» de varias entradas (para mostrarlos en las listas).
export async function nombresDe(ids) {
  const u = [...new Set(ids.filter((x) => x != null).map(Number))];
  if (!u.length) return new Map();
  return new Map((await db.all(`SELECT id, nombre FROM visitantes WHERE id IN (${enLista(u)})`, u)).map((r) => [Number(r.id), r.nombre]));
}
