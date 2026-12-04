// Personas que están DENTRO del residencial ahora mismo, agrupadas por el
// propietario que las recibe. Une las dos vías de entrada:
// - Portón (QR en vivo): tabla accesos; está dentro quien tiene como último
//   movimiento una «entrada». Los invitados suman los acompañantes que el
//   guardia confirmó al entrar.
// - Registro de visitas (garita): visitas con estado «dentro» y entradas de
//   empleados del propietario (accesos_empleado, con sus dependientes).
// Una misma persona nunca se cuenta dos veces aunque figure en las dos vías.
import db from './db.js';

// Fecha → milisegundos (SQLite guarda «AAAA-MM-DD HH:MM:SS» en UTC; Postgres da Date).
function ms(f) {
  if (!f) return 0;
  if (f instanceof Date) return f.getTime();
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? 0 : t;
}

// Último movimiento de cada sujeto de un tipo en la bitácora del Portón.
async function ultimosAccesos(tipo) {
  return db.all(
    `SELECT a.sujeto_id, a.direccion, a.acompanantes, a.fecha
       FROM accesos a
      WHERE a.tipo_sujeto = ?
        AND a.id = (SELECT MAX(b.id) FROM accesos b WHERE b.tipo_sujeto = a.tipo_sujeto AND b.sujeto_id = a.sujeto_id)`,
    [tipo]
  );
}

const enLista = (ids) => ids.map(() => '?').join(', ');

/**
 * Devuelve { total, grupos } donde cada grupo es un propietario (o null =
 * sin propietario, p. ej. empresas de servicio) con sus contadores y la lista
 * de personas. Con `propietarioId` se limita a ese propietario.
 */
export async function personasDentro({ propietarioId = null } = {}) {
  // ---- Visitantes (invitados, familiares, servicio) ----
  const vis = new Map(); // visitante_id -> { desde, acompanantes, propietario_id }
  for (const a of await ultimosAccesos('visitante')) {
    if (a.direccion !== 'entrada') continue;
    vis.set(Number(a.sujeto_id), { desde: a.fecha, acompanantes: Number(a.acompanantes) || 0, propietario_id: null, via: 'porton' });
  }
  const visitasDentro = await db.all("SELECT visitante_id, propietario_id, fecha_entrada, creado_en FROM visitas WHERE estado = 'dentro'");
  for (const v of visitasDentro) {
    const id = Number(v.visitante_id);
    const previo = vis.get(id);
    if (previo) { previo.propietario_id = previo.propietario_id ?? v.propietario_id; continue; }
    vis.set(id, { desde: v.fecha_entrada || v.creado_en, acompanantes: 0, propietario_id: v.propietario_id, via: 'garita' });
  }
  const idsVis = [...vis.keys()];
  const datosVis = idsVis.length
    ? await db.all(`SELECT id, nombre, tipo, propietario_id FROM visitantes WHERE id IN (${enLista(idsVis)})`, idsVis)
    : [];

  // ---- Empleados del propietario (Portón y garita: gana el movimiento más reciente) ----
  const emp = new Map(); // empleado_id -> { direccion, fecha, dependientes }
  for (const a of await ultimosAccesos('empleado')) {
    emp.set(Number(a.sujeto_id), { direccion: a.direccion, fecha: a.fecha, dependientes: 0 });
  }
  const garitaEmp = await db.all(
    `SELECT ae.empleado_id, ae.tipo, ae.fecha_hora, ae.acompanantes
       FROM accesos_empleado ae
      WHERE ae.id = (SELECT MAX(b.id) FROM accesos_empleado b WHERE b.empleado_id = ae.empleado_id)`
  );
  for (const g of garitaEmp) {
    const id = Number(g.empleado_id);
    const previo = emp.get(id);
    if (previo && ms(previo.fecha) >= ms(g.fecha_hora)) continue;
    const dependientes = g.acompanantes ? String(g.acompanantes).split(',').filter((n) => n.trim()).length : 0;
    emp.set(id, { direccion: g.tipo, fecha: g.fecha_hora, dependientes });
  }
  const idsEmp = [...emp.entries()].filter(([, e]) => e.direccion === 'entrada').map(([id]) => id);
  const datosEmp = idsEmp.length
    ? await db.all(`SELECT id, nombre, puesto, propietario_id FROM empleados_propietario WHERE id IN (${enLista(idsEmp)})`, idsEmp)
    : [];

  // ---- Agrupar por propietario ----
  const grupos = new Map();
  const grupo = (pid) => {
    const k = pid == null ? 'sin' : Number(pid);
    if (!grupos.has(k)) {
      grupos.set(k, { propietario_id: pid == null ? null : Number(pid), invitados: 0, acompanantes: 0, familiares: 0, servicio: 0, empleados: 0, dependientes: 0, total: 0, personas: [] });
    }
    return grupos.get(k);
  };
  for (const v of datosVis) {
    const info = vis.get(Number(v.id));
    const g = grupo(info.propietario_id ?? v.propietario_id);
    const clase = v.tipo === 'familiar' ? 'familiares' : v.tipo === 'servicio' ? 'servicio' : 'invitados';
    g[clase] += 1;
    g.acompanantes += info.acompanantes;
    g.total += 1 + info.acompanantes;
    g.personas.push({ tipo: v.tipo || 'invitado', nombre: v.nombre, extra: info.acompanantes, desde: info.desde, via: info.via });
  }
  for (const e of datosEmp) {
    const info = emp.get(Number(e.id));
    const g = grupo(e.propietario_id);
    g.empleados += 1;
    g.dependientes += info.dependientes;
    g.total += 1 + info.dependientes;
    g.personas.push({ tipo: 'empleado', nombre: e.nombre, puesto: e.puesto, extra: info.dependientes, desde: info.fecha });
  }

  let lista = [...grupos.values()];
  if (propietarioId != null) lista = lista.filter((g) => g.propietario_id === Number(propietarioId));

  // Nombre y propiedad de cada propietario.
  const idsProp = lista.map((g) => g.propietario_id).filter((x) => x != null);
  const props = idsProp.length
    ? await db.all(`SELECT id, nombre, propiedad FROM propietarios WHERE id IN (${enLista(idsProp)})`, idsProp)
    : [];
  const porId = new Map(props.map((p) => [Number(p.id), p]));
  for (const g of lista) {
    const p = porId.get(g.propietario_id);
    g.propietario_nombre = p?.nombre || null;
    g.propiedad = p?.propiedad || null;
    g.personas.sort((a, b) => ms(b.desde) - ms(a.desde));
  }
  // Los que tienen más gente primero; «sin propietario» al final.
  lista.sort((a, b) => (a.propietario_id == null) - (b.propietario_id == null) || b.total - a.total);
  return { total: lista.reduce((s, g) => s + g.total, 0), grupos: lista };
}

// Para el portal del propietario: ¿qué invitados suyos están dentro y con cuántos?
// Devuelve Map visitante_id -> { desde, acompanantes }.
export async function invitadosDentro(ids) {
  const res = new Map();
  if (!ids.length) return res;
  const filas = await db.all(
    `SELECT a.sujeto_id, a.direccion, a.acompanantes, a.fecha
       FROM accesos a
      WHERE a.tipo_sujeto = 'visitante' AND a.sujeto_id IN (${enLista(ids)})
        AND a.id = (SELECT MAX(b.id) FROM accesos b WHERE b.tipo_sujeto = 'visitante' AND b.sujeto_id = a.sujeto_id)`,
    ids
  );
  for (const a of filas) {
    if (a.direccion === 'entrada') res.set(Number(a.sujeto_id), { desde: a.fecha, acompanantes: Number(a.acompanantes) || 0 });
  }
  const garita = await db.all(
    `SELECT visitante_id, fecha_entrada, creado_en FROM visitas WHERE estado = 'dentro' AND visitante_id IN (${enLista(ids)})`,
    ids
  );
  for (const v of garita) {
    const id = Number(v.visitante_id);
    if (!res.has(id)) res.set(id, { desde: v.fecha_entrada || v.creado_en, acompanantes: 0 });
  }
  return res;
}
