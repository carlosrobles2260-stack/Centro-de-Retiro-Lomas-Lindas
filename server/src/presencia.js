// Personas que están DENTRO del residencial ahora mismo, agrupadas por el
// propietario que las recibe. Une las dos vías de entrada:
// - Portón (QR en vivo): tabla accesos; está dentro quien tiene como último
//   movimiento una «entrada». Los invitados suman los acompañantes que el
//   guardia confirmó al entrar.
// - Registro de visitas (garita): visitas con estado «dentro» y entradas de
//   empleados del propietario (accesos_empleado, con sus dependientes).
// Una misma persona nunca se cuenta dos veces aunque figure en las dos vías.
import db from './db.js';
import { saldosRecientes, horaRD, diaRDde } from './acompanantes.js';

// Fecha → milisegundos (SQLite guarda «AAAA-MM-DD HH:MM:SS» en UTC; Postgres da Date).
export function ms(f) {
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
  const vis = await visitantesDentro();
  const sueltos = await acompanantesSueltos(vis);
  const idsVis = [...new Set([...vis.keys(), ...sueltos.map((x) => x.visitante_id)])];
  const datosVis = idsVis.length
    ? await db.all(`SELECT id, nombre, tipo, telefono, propietario_id, placa_vehiculo, grupo_id FROM visitantes WHERE id IN (${enLista(idsVis)})`, idsVis)
    : [];
  // Invitados de un grupo de la oficina (sin propietario): se agrupan con el
  // nombre de la institución (p. ej., la iglesia del bautizo).
  const idsGrupo = [...new Set(datosVis.filter((v) => v.propietario_id == null && v.grupo_id != null).map((v) => Number(v.grupo_id)))];
  const institucion = new Map(idsGrupo.length
    ? (await db.all(`SELECT id, anfitrion_texto FROM invitaciones_grupo WHERE propietario_id IS NULL AND id IN (${enLista(idsGrupo)})`, idsGrupo))
      .filter((g) => g.anfitrion_texto).map((g) => [Number(g.id), g.anfitrion_texto])
    : []);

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
    ? await db.all(`SELECT id, nombre, puesto, telefono, propietario_id FROM empleados_propietario WHERE id IN (${enLista(idsEmp)})`, idsEmp)
    : [];

  // ---- Agrupar por propietario ----
  const grupos = new Map();
  const grupo = (pid, inst = null) => {
    const k = pid != null ? Number(pid) : inst ? `inst:${inst}` : 'sin';
    if (!grupos.has(k)) {
      grupos.set(k, { clave: String(k), institucion: pid == null ? inst : null, propietario_id: pid == null ? null : Number(pid), invitados: 0, acompanantes: 0, familiares: 0, servicio: 0, empleados: 0, dependientes: 0, total: 0, personas: [] });
    }
    return grupos.get(k);
  };
  for (const x of sueltos) {
    const v = datosVis.find((d) => Number(d.id) === x.visitante_id);
    if (!v) continue;
    const g = grupo(v.propietario_id, institucion.get(Number(v.grupo_id)) || null);
    g.acompanantes += x.cantidad;
    g.total += x.cantidad;
    g.personas.push({ tipo: 'sueltos', visitante_id: x.visitante_id, nombre: v.nombre, telefono: v.telefono || null, cantidad: x.cantidad, desde: x.desde });
  }
  for (const v of datosVis) {
    const info = vis.get(Number(v.id));
    if (!info) continue; // solo quedan sus acompañantes (ver arriba)
    const pid = info.propietario_id ?? v.propietario_id;
    const g = grupo(pid, pid == null ? institucion.get(Number(v.grupo_id)) || null : null);
    const clase = v.tipo === 'familiar' ? 'familiares' : v.tipo === 'servicio' ? 'servicio' : 'invitados';
    g[clase] += 1;
    g.acompanantes += info.acompanantes;
    g.total += 1 + info.acompanantes;
    // Placa: la confirmada al entrar; si entró por la garita sin indicarla, la de su ficha.
    const placa = info.via === 'porton' ? info.placa : (info.placa || v.placa_vehiculo || null);
    g.personas.push({ tipo: v.tipo || 'invitado', visitante_id: Number(v.id), nombre: v.nombre, telefono: v.telefono || null, extra: info.acompanantes, placa, cedula: info.cedula, desde: info.desde, via: info.via });
  }
  for (const e of datosEmp) {
    const info = emp.get(Number(e.id));
    const g = grupo(e.propietario_id);
    g.empleados += 1;
    g.dependientes += info.dependientes;
    g.total += 1 + info.dependientes;
    g.personas.push({ tipo: 'empleado', nombre: e.nombre, puesto: e.puesto, telefono: e.telefono || null, extra: info.dependientes, desde: info.fecha });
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
    g.propietario_nombre = p?.nombre || g.institucion || null;
    g.propiedad = p?.propiedad || null;
    // Por nombre (como las demás listas de invitados).
    g.personas.sort((a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
    g.vehiculos = new Set(g.personas.map((x) => x.placa).filter(Boolean)).size;
  }
  // Los que tienen más gente primero; «sin propietario» al final.
  // Por propietario en orden alfabético (los «sin propietario» al final).
  lista.sort((a, b) => (a.propietario_id == null) - (b.propietario_id == null)
    || String(a.propietario_nombre || '').localeCompare(String(b.propietario_nombre || ''), 'es'));
  return { total: lista.reduce((s, g) => s + g.total, 0), vehiculos: lista.reduce((s, g) => s + g.vehiculos, 0), grupos: lista };
}

// Visitantes que están dentro ahora. Cada uno puede entrar y salir por el
// Portón (QR, tabla accesos) o por Registro de visitas (garita, tabla
// visitas), incluso mezclando: entrar por un lado y salir por el otro. Vale
// siempre su movimiento MÁS RECIENTE, así que al salir por cualquiera de las
// dos vías deja de contarse (con sus acompañantes).
// Con `ids` se limita a esos visitantes.
// Devuelve Map visitante_id -> { desde, acompanantes, propietario_id, via }.
export async function visitantesDentro(ids = null) {
  if (ids && !ids.length) return new Map();
  const filtroA = ids ? ` AND a.sujeto_id IN (${enLista(ids)})` : '';
  const filtroV = ids ? ` AND v.visitante_id IN (${enLista(ids)})` : '';
  const porton = await db.all(
    `SELECT a.sujeto_id, a.direccion, a.acompanantes, a.placa, a.documento_verificado, a.fecha
       FROM accesos a
      WHERE a.tipo_sujeto = 'visitante'${filtroA}
        AND a.id = (SELECT MAX(b.id) FROM accesos b WHERE b.tipo_sujeto = 'visitante' AND b.sujeto_id = a.sujeto_id)`,
    ids || []
  );
  // Última visita de garita de cada visitante que entró (dentro) o ya salió (finalizada).
  const garita = await db.all(
    `SELECT v.visitante_id, v.propietario_id, v.estado, v.placa, v.documento, v.fecha_entrada, v.fecha_salida, v.creado_en
       FROM visitas v
      WHERE v.estado IN ('dentro', 'finalizada')${filtroV}
        AND v.id = (SELECT MAX(b.id) FROM visitas b WHERE b.visitante_id = v.visitante_id AND b.estado IN ('dentro', 'finalizada'))`,
    ids || []
  );
  const ultimo = new Map(); // id -> { dir, fecha, acompanantes, propietario_id, via }
  for (const a of porton) {
    ultimo.set(Number(a.sujeto_id), { dir: a.direccion, fecha: a.fecha, acompanantes: Number(a.acompanantes) || 0, placa: a.placa || null, cedula: Number(a.documento_verificado) === 1, propietario_id: null, via: 'porton' });
  }
  for (const v of garita) {
    const id = Number(v.visitante_id);
    const ev = v.estado === 'dentro'
      ? { dir: 'entrada', fecha: v.fecha_entrada || v.creado_en }
      : { dir: 'salida', fecha: v.fecha_salida || v.fecha_entrada || v.creado_en };
    const previo = ultimo.get(id);
    if (previo && ms(previo.fecha) >= ms(ev.fecha)) {
      previo.propietario_id = v.propietario_id; // la visita dice a quién visita
      continue;
    }
    // Si entró por el Portón y la garita también lo marcó dentro, conserva los acompañantes.
    const mismaEntrada = ev.dir === 'entrada' && previo?.dir === 'entrada';
    const acompanantes = mismaEntrada ? previo.acompanantes : 0;
    ultimo.set(id, { ...ev, acompanantes, placa: v.placa || (mismaEntrada ? previo.placa : null), cedula: !!v.documento || (mismaEntrada && previo.cedula), propietario_id: v.propietario_id, via: 'garita' });
  }
  // Acompañantes dentro = lo que entró menos lo que salió (ver acompanantes.js):
  // si volvió a entrar, suma a los que se quedaron de la vez anterior.
  const saldos = await saldosRecientes();
  const res = new Map();
  for (const [id, u] of ultimo) {
    if (u.dir !== 'entrada') continue;
    const s = u.via === 'porton' ? saldos.get(id) : null;
    res.set(id, { desde: u.fecha, acompanantes: s ? s.saldo : u.acompanantes, placa: u.placa, cedula: !!u.cedula, propietario_id: u.propietario_id, via: u.via });
  }
  return res;
}

// Acompañantes que siguen dentro aunque el invitado ya salió (la garita
// confirmó que salió con menos de los que entraron).
// → [{ visitante_id, cantidad, desde }]
async function acompanantesSueltos(dentro) {
  const saldos = await saldosRecientes();
  const sueltos = [];
  for (const [id, s] of saldos) {
    if (s.saldo > 0 && !dentro.has(id)) sueltos.push({ visitante_id: id, cantidad: s.saldo, desde: s.desde });
  }
  return sueltos;
}

// Para el portal del propietario: última entrada y última salida de cada
// invitado, por el Portón (QR) o por la garita (Registro de visitas).
// → Map visitante_id -> { entrada, salida }
export async function invitadosMovimientos(ids) {
  if (!ids.length) return new Map();
  const porton = await db.all(
    `SELECT sujeto_id AS id, direccion, MAX(fecha) AS fecha FROM accesos
      WHERE tipo_sujeto = 'visitante' AND sujeto_id IN (${enLista(ids)}) GROUP BY sujeto_id, direccion`, ids);
  const garita = await db.all(
    `SELECT visitante_id AS id, MAX(fecha_entrada) AS entrada, MAX(fecha_salida) AS salida FROM visitas
      WHERE visitante_id IN (${enLista(ids)}) AND estado IN ('dentro', 'finalizada') GROUP BY visitante_id`, ids);
  const res = new Map();
  const poner = (id, cual, f) => {
    if (!f) return;
    const x = res.get(id) || { entrada: null, salida: null };
    if (!x[cual] || ms(f) > ms(x[cual])) x[cual] = f;
    res.set(id, x);
  };
  for (const a of porton) poner(Number(a.id), a.direccion === 'salida' ? 'salida' : 'entrada', a.fecha);
  for (const g of garita) { poner(Number(g.id), 'entrada', g.entrada); poner(Number(g.id), 'salida', g.salida); }
  return res;
}

// Para el portal del propietario: ¿qué invitados suyos están dentro y con cuántos?
export async function invitadosDentro(ids) {
  return visitantesDentro(ids);
}

// Antes de borrar una invitación o un familiar: si la persona (o alguno de sus
// acompañantes) sigue dentro, no se borra. Si se borrara, desaparecería del
// control de la garita aunque siga en el residencial.
// `para`: 'propietario' (portal) o 'oficina' (ERP). → mensaje con la solución, o null.
export async function bloqueoBorrarDentro(visitanteId, para = 'oficina') {
  const id = Number(visitanteId);
  const v = await db.get('SELECT nombre, tipo FROM visitantes WHERE id = ?', [id]);
  if (!v) return null;
  const dentro = (await visitantesDentro([id])).get(id);
  const sueltos = dentro ? 0 : ((await saldosRecientes()).get(id)?.saldo || 0);
  if (!dentro && !(sueltos > 0)) return null;
  const nombre = v.nombre || (v.tipo === 'familiar' ? 'Este familiar' : 'Este invitado');
  const cuando = dentro?.desde ? `${diaRDde(dentro.desde) === diaRDde(new Date()) ? 'hoy' : `el ${new Date(ms(dentro.desde)).toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short' })}`} a las ${horaRD(dentro.desde)}` : '';
  const quien = dentro
    ? `${nombre} está dentro del residencial${cuando ? ` (entró ${cuando})` : ''}${dentro.acompanantes > 0 ? ` con ${dentro.acompanantes} ${dentro.acompanantes === 1 ? 'acompañante' : 'acompañantes'}` : ''}`
    : `${sueltos === 1 ? 'Un acompañante' : `${sueltos} acompañantes`} de ${nombre} ${sueltos === 1 ? 'sigue' : 'siguen'} dentro del residencial`;
  const solucion = para === 'propietario'
    ? 'Si ya se fue, avisa a la garita para que registre su salida y luego podrás borrar la invitación. Si sigue dentro, bórrala cuando salga.'
    : 'Si ya se fue, registra primero su salida en Visitas → «👥 Personas dentro ahora» → «Marcar salida» (puedes poner la hora real) y luego borra la ficha.';
  return `${quien}. Si se borra ahora, desaparecería del control de la garita. ${solucion}`;
}
