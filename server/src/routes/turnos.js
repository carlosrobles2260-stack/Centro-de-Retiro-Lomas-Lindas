// Turnos del personal de seguridad: automáticos (12 h día/noche según la
// rotación de cada persona) y cambios del supervisor. Todo cambio o
// cancelación exige la razón y queda en el historial; luego la rotación
// sigue generando los turnos siguientes sola.
import { Router } from 'express';
import db, { SQL, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { olvidarServicio } from '../servicio.js';
import { generarTurnos, limpiarFuturos, codigos, HORARIO } from '../turnosAuto.js';

const router = Router();

// Cualquier cambio en turnos o rotaciones actualiza al instante quién está de
// servicio (acceso solo en turno, ver servicio.js).
router.use((req, res, next) => {
  if (req.method !== 'GET') res.on('finish', () => olvidarServicio());
  next();
});
const PUESTOS = ['supervisor', 'jefe_garita', 'patrulla', 'otro'];
const NOMBRE_PUESTO = { supervisor: 'Supervisor', jefe_garita: 'Jefe de garita', patrulla: 'Patrulla', otro: 'Otro puesto' };
const FECHA = /^\d{4}-\d{2}-\d{2}$/; const HORA = /^\d{2}:\d{2}$/;
const iso = (v) => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v || '').slice(0, 10));
// Textos del historial fáciles de leer: íconos en vez de códigos y fechas cortas.
const ICONO = { D: '☀️', N: '🌙', L: '💤' };
const patronLegible = (p) => codigos(p).map((c) => ICONO[c]).join('');
const fechaCorta = (v) => new Date(iso(v) + 'T12:00:00Z').toLocaleDateString('es-DO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(/\./g, '');
const horas = (a, b) => `${a}–${b}`;
const motivoDe = (b) => String(b?.motivo || '').trim().slice(0, 300);
const SEL = `SELECT t.*, ${SQL.conAlias('e')} AS empleado_nombre, e.departamento, ${SQL.conAlias('u')} AS modificado_por_nombre
  FROM turnos t LEFT JOIN empleados e ON e.id = t.empleado_id LEFT JOIN usuarios u ON u.id = t.modificado_por`;

async function nombreEmpleado(id) {
  const e = await db.get(`SELECT ${SQL.conAlias('e')} AS n FROM empleados e WHERE e.id = ?`, [id]);
  return e?.n || '—';
}
async function registrar({ turno_id = null, rotacion_id = null, accion, detalle, motivo, req }) {
  await db.run('INSERT INTO turnos_cambios (turno_id, rotacion_id, accion, detalle, motivo, usuario_id) VALUES (?, ?, ?, ?, ?, ?)',
    [turno_id, rotacion_id, accion, detalle || null, motivo || null, req.usuario?.id ?? null]);
}

// Turnos de la misma persona en el mismo día y la misma tanda (día o noche),
// sin contar el turno t. Incluye los cancelados («no puede»).
const esNoche = (t) => t.tipo === 'nocturno' || String(t.hora_inicio || '') >= '18:00';
async function gemelosDe(empleadoId, fecha, noche, sinId = 0) {
  return (await db.all('SELECT * FROM turnos WHERE fecha = ? AND empleado_id = ? AND id <> ?', [iso(fecha), empleadoId, sinId]))
    .filter((o) => esNoche(o) === noche);
}
// Si la persona figura en esa tanda como que no puede (turno cancelado), no se
// la vuelve a poner: saldría dos veces, una «sin cubrir» y otra trabajando
// (pasó con Jhon, 14-dic-2026). Devuelve el mensaje con qué hacer, o null.
async function figuraComoNoPuede(empleadoId, fecha, noche, sinId = 0) {
  const c = (await gemelosDe(empleadoId, fecha, noche, sinId)).find((o) => o.estado === 'cancelado');
  if (!c) return null;
  return `${await nombreEmpleado(empleadoId)} ya figura en el turno ${noche ? 'de noche' : 'de día'} de ese día como que no puede${c.motivo ? ` («${String(c.motivo).slice(0, 80)}»)` : ''}. Si ahora sí puede, toca «👤 Poner a alguien» en ese puesto sin cubrir y elígelo a él.`;
}

// Borra un turno repetido (la misma persona ya sale en esa tanda). El que queda
// pasa a ser el de la rotación, así la rotación no vuelve a crear el borrado.
async function borrarRepetido(t, gemelos, req, motivo = 'Estaba repetido en el mismo turno') {
  if (t.rotacion_id && !gemelos.some((o) => o.rotacion_id === t.rotacion_id)) {
    const queda = gemelos.find((o) => !o.rotacion_id);
    if (queda) await db.run('UPDATE turnos SET rotacion_id = ? WHERE id = ?', [t.rotacion_id, queda.id]);
  }
  await db.run('DELETE FROM turnos WHERE id = ?', [t.id]);
  await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'quitado', detalle: `${fechaCorta(t.fecha)} · ${t.empleado_nombre || await nombreEmpleado(t.empleado_id)} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo, req });
}
// Si la persona ya figura «sin cubrir» en esa tanda, marcarla otra vez dejaría
// dos huecos suyos (pasó con Jhon, 13-dic-2026): se borra el repetido.
async function yaFiguraSinCubrir(t) {
  return (await gemelosDe(t.empleado_id, t.fecha, esNoche(t), t.id)).filter((o) => o.estado === 'cancelado');
}

// GET /api/turnos?desde=yyyy-mm-dd&hasta=yyyy-mm-dd (por defecto: hoy y 4 semanas)
// Compatibilidad: ?fecha=yyyy-mm-dd devuelve los de ese día.
router.get('/', ah(async (req, res) => {
  if (FECHA.test(req.query.fecha || '')) {
    return res.json(await db.all(`${SEL} WHERE t.fecha = ? ORDER BY t.hora_inicio`, [req.query.fecha]));
  }
  const desde = FECHA.test(req.query.desde || '') ? req.query.desde : hoyRD();
  const hasta = FECHA.test(req.query.hasta || '') ? req.query.hasta : null;
  const filas = await db.all(`${SEL} WHERE t.fecha >= ?${hasta ? ' AND t.fecha <= ?' : ''} ORDER BY t.fecha, t.hora_inicio, e.nombre`, hasta ? [desde, hasta] : [desde]);
  res.json(filas.map((t) => ({ ...t, fecha: iso(t.fecha) })));
}));

// Historial de cambios (los más recientes primero).
router.get('/historial', ah(async (req, res) => {
  res.json(await db.all(
    `SELECT c.*, ${SQL.conAlias('u')} AS usuario_nombre FROM turnos_cambios c LEFT JOIN usuarios u ON u.id = c.usuario_id ORDER BY c.id DESC LIMIT 200`
  ));
}));

// ===== Rotaciones (quién trabaja, con qué patrón y desde cuándo) =====
router.get('/rotaciones', ah(async (req, res) => {
  const filas = await db.all(
    `SELECT r.*, ${SQL.conAlias('e')} AS empleado_nombre FROM rotaciones_turno r JOIN empleados e ON e.id = r.empleado_id ORDER BY r.activo DESC, e.nombre`
  );
  res.json(filas.map((r) => ({ ...r, inicio: iso(r.inicio) })));
}));

function datosRotacion(b) {
  const pat = codigos(b?.patron);
  const d = { empleado_id: Number(b?.empleado_id), puesto: PUESTOS.includes(b?.puesto) ? b.puesto : 'patrulla', patron: pat.join(','), inicio: String(b?.inicio || ''), notas: String(b?.notas || '').trim().slice(0, 300) || null };
  if (!d.empleado_id) return { error: 'Elige a la persona.' };
  if (!pat.length || !pat.some((c) => c !== 'L')) return { error: 'El patrón debe tener al menos un día o una noche de trabajo.' };
  if (pat.length > 28) return { error: 'El patrón puede tener hasta 28 días.' };
  if (!FECHA.test(d.inicio)) return { error: 'Indica desde qué fecha empieza el ciclo.' };
  return { d };
}

router.post('/rotaciones', ah(async (req, res) => {
  const { d, error } = datosRotacion(req.body);
  if (error) return res.status(400).json({ error });
  if (await db.get('SELECT id FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [d.empleado_id])) {
    return res.status(400).json({ error: 'Esta persona ya tiene una rotación activa: edítala en lugar de crear otra.' });
  }
  const info = await db.run('INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, notas, actualizado_por) VALUES (?, ?, ?, ?, ?, ?)',
    [d.empleado_id, d.puesto, d.patron, d.inicio, d.notas, req.usuario?.id ?? null]);
  await registrar({ rotacion_id: info.lastID, accion: 'rotacion_nueva', detalle: `${await nombreEmpleado(d.empleado_id)} · ${NOMBRE_PUESTO[d.puesto]} · ${patronLegible(d.patron)} desde el ${fechaCorta(d.inicio)}`, motivo: motivoDe(req.body) || null, req });
  const creados = await generarTurnos({ rotacionId: info.lastID });
  res.status(201).json({ id: info.lastID, creados });
}));

router.put('/rotaciones/:id', ah(async (req, res) => {
  const r = await db.get('SELECT * FROM rotaciones_turno WHERE id = ?', [req.params.id]);
  if (!r) return res.status(404).json({ error: 'Rotación no encontrada.' });
  const motivo = motivoDe(req.body);
  if (!motivo) return res.status(400).json({ error: 'Escribe la razón del cambio: queda en el historial.' });
  const { d, error } = datosRotacion({ ...req.body, empleado_id: req.body?.empleado_id ?? r.empleado_id });
  if (error) return res.status(400).json({ error });
  const activo = req.body?.activo === 0 || req.body?.activo === false ? 0 : 1;
  await db.run('UPDATE rotaciones_turno SET empleado_id = ?, puesto = ?, patron = ?, inicio = ?, notas = ?, activo = ?, actualizado_por = ? WHERE id = ?',
    [d.empleado_id, d.puesto, d.patron, d.inicio, d.notas, activo, req.usuario?.id ?? null, r.id]);
  const quitados = await limpiarFuturos(r.id);
  const antes = `${NOMBRE_PUESTO[r.puesto] || r.puesto} ${patronLegible(r.patron)} (desde el ${fechaCorta(r.inicio)})`;
  const despues = activo ? `${NOMBRE_PUESTO[d.puesto]} ${patronLegible(d.patron)} (desde el ${fechaCorta(d.inicio)})` : 'pausada';
  await registrar({ rotacion_id: r.id, accion: activo ? 'rotacion_cambiada' : 'rotacion_pausada', detalle: `${await nombreEmpleado(d.empleado_id)}: ${antes} → ${despues}`, motivo, req });
  const creados = activo ? await generarTurnos({ rotacionId: r.id }) : 0;
  res.json({ ok: true, quitados, creados });
}));

// ===== Turnos =====
router.post('/', ah(async (req, res) => {
  const b = req.body || {};
  if (!b.empleado_id || !FECHA.test(b.fecha || '')) return res.status(400).json({ error: 'Elige la persona y la fecha.' });
  const cod = b.tipo === 'nocturno' ? 'N' : 'D';
  const ini = HORA.test(b.hora_inicio || '') ? b.hora_inicio : HORARIO[cod][0];
  const fin = HORA.test(b.hora_fin || '') ? b.hora_fin : HORARIO[cod][1];
  const puesto = PUESTOS.includes(b.puesto) ? b.puesto : 'patrulla';
  const motivo = motivoDe(b) || null;
  // La misma persona no puede estar dos veces en el mismo turno (p. ej. por
  // tocar dos veces el botón).
  const noche = cod === 'N' || ini >= '18:00';
  const mismos = await db.all("SELECT * FROM turnos WHERE fecha = ? AND empleado_id = ? AND estado <> 'cancelado'", [b.fecha, Number(b.empleado_id)]);
  if (mismos.some((o) => esNocturno(o) === noche)) {
    return res.status(409).json({ error: `${await nombreEmpleado(b.empleado_id)} ya está en el turno ${noche ? 'de noche' : 'de día'} de ese día. No hace falta agregarlo otra vez.` });
  }
  const noPuede = await figuraComoNoPuede(Number(b.empleado_id), b.fecha, noche);
  if (noPuede) return res.status(409).json({ error: noPuede });
  const info = await db.run(
    "INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, notas, origen, estado, modificado_por, motivo) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'programado', ?, ?)",
    [b.empleado_id, b.fecha, puesto, ini, fin, HORARIO[cod][2], String(b.notas || '').trim() || null, req.usuario?.id ?? null, motivo]
  );
  await registrar({ turno_id: info.lastID, accion: 'agregado', detalle: `${await nombreEmpleado(b.empleado_id)} · ${fechaCorta(b.fecha)} · ${NOMBRE_PUESTO[puesto]} ${horas(ini, fin)}`, motivo, req });
  // Día extra que se compensa: se libera a la persona el día indicado (sus turnos de ese día quedan cancelados con la razón).
  let compensados = 0;
  if (FECHA.test(b.compensar_fecha || '') && b.compensar_fecha !== b.fecha) {
    const delDia = await db.all("SELECT * FROM turnos WHERE empleado_id = ? AND fecha = ? AND estado <> 'cancelado'", [b.empleado_id, b.compensar_fecha]);
    const razon = `Día libre compensado por trabajar el ${fechaCorta(b.fecha)}`;
    for (const t of delDia) {
      await db.run("UPDATE turnos SET estado = 'cancelado', modificado_por = ?, motivo = ? WHERE id = ?", [req.usuario?.id ?? null, razon, t.id]);
      await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cancelado', detalle: `${fechaCorta(t.fecha)} · ${await nombreEmpleado(b.empleado_id)} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo: razon, req });
      compensados += 1;
    }
    if (!delDia.length) await registrar({ turno_id: info.lastID, accion: 'agregado', detalle: `Compensación pendiente: ${fechaCorta(b.compensar_fecha)} (ese día no tenía turno)`, motivo: razon, req });
  }
  res.status(201).json({ ...(await db.get(`${SEL} WHERE t.id = ?`, [info.lastID])), compensados });
}));

// Sustituir a alguien que no puede venir (pedido de Carlos, 13-dic-2026: John
// tuvo un accidente y Wilson no encontraba dónde ponerle un sustituto).
// { ausente_id, cubre_id, fecha, tipo: 'diurno'|'nocturno', motivo, puesto? }
// Si el ausente tiene turno ese día y en esa tanda, pasa a nombre de quien lo
// cubre; si no lo tiene (p. ej. sin rotación cargada), se agrega el turno de
// quien cubre. Todo queda en el historial con la razón.
const esNocturno = (t) => t.tipo === 'nocturno' || String(t.hora_inicio || '') >= '18:00';
router.post('/sustituir', ah(async (req, res) => {
  const b = req.body || {};
  const ausente = Number(b.ausente_id), cubre = Number(b.cubre_id);
  const noche = b.tipo === 'nocturno';
  const motivo = motivoDe(b);
  if (!ausente) return res.status(400).json({ error: 'Elige quién no puede venir.' });
  if (!cubre) return res.status(400).json({ error: 'Elige quién lo va a cubrir.' });
  if (ausente === cubre) return res.status(400).json({ error: 'Quien cubre tiene que ser otra persona. Si nadie puede cubrirlo, cancela el turno con la razón (toca el turno en el calendario → «Cancelar turno»).' });
  if (!FECHA.test(b.fecha || '')) return res.status(400).json({ error: 'Elige el día del turno.' });
  if (!motivo) return res.status(400).json({ error: 'Escribe la razón (por ejemplo: «tuvo un accidente»). Queda en el historial.' });
  const delDia = (await db.all(`${SEL} WHERE t.fecha = ? AND t.estado <> 'cancelado'`, [b.fecha])).filter((t) => esNocturno(t) === noche);
  const tanda = noche ? 'de noche' : 'de día';
  const nombreCubre = await nombreEmpleado(cubre);
  if (delDia.some((t) => t.empleado_id === cubre)) {
    return res.status(409).json({ error: `${nombreCubre} ya trabaja en ese turno ${tanda}. Elige a otra persona que esté libre.` });
  }
  const nombreAusente = await nombreEmpleado(ausente);
  const razon = `No viene ${nombreAusente}: ${motivo}. Lo cubre ${nombreCubre}.`.slice(0, 300);
  const suyos = delDia.filter((t) => t.empleado_id === ausente);
  if (suyos.length) {
    for (const t of suyos) {
      await db.run("UPDATE turnos SET empleado_id = ?, estado = 'programado', modificado_por = ?, motivo = ? WHERE id = ?",
        [cubre, req.usuario?.id ?? null, razon, t.id]);
      await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cambio', detalle: `${fechaCorta(t.fecha)}: ${nombreAusente} → ${nombreCubre} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo: razon, req });
    }
    return res.json({ accion: 'cambiado', turnos: await db.all(`${SEL} WHERE t.id IN (${suyos.map(() => '?').join(', ')})`, suyos.map((t) => t.id)) });
  }
  // El ausente no tenía turno cargado ese día: se agrega el de quien cubre,
  // con el puesto indicado o el de la rotación del ausente.
  const rot = await db.get('SELECT puesto FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [ausente]);
  const puesto = PUESTOS.includes(b.puesto) ? b.puesto : (rot?.puesto || 'patrulla');
  const [ini, fin, tipo] = HORARIO[noche ? 'N' : 'D'];
  const info = await db.run(
    "INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado, modificado_por, motivo) VALUES (?, ?, ?, ?, ?, ?, 'manual', 'programado', ?, ?)",
    [cubre, b.fecha, puesto, ini, fin, tipo, req.usuario?.id ?? null, razon]);
  await registrar({ turno_id: info.lastID, accion: 'agregado', detalle: `${nombreCubre} · ${fechaCorta(b.fecha)} · ${NOMBRE_PUESTO[puesto]} ${horas(ini, fin)} (cubre a ${nombreAusente})`, motivo: razon, req });
  res.status(201).json({ accion: 'agregado', turnos: [await db.get(`${SEL} WHERE t.id = ?`, [info.lastID])] });
}));

// ===== Ausencia de varios días (accidente, enfermedad, licencia) =====
// Decisión de Carlos (13-dic-2026): la app propone quién cubre cada turno del
// ausente y el supervisor confirma o cambia. Quien cubre debe estar libre ese
// día y descansado: nadie queda con un turno pegado a otro (noche y luego día
// siguiente, o día y luego noche del mismo día). La rotación del ausente
// sigue igual: al volver, le tocan sus turnos de siempre.
const DIAS_MAX = 28;
const sumarDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// ¿La persona tiene turno ese día, o uno pegado que no le deja descanso?
function ocupado(lista, empId, fecha, noche) {
  return lista.some((t) => t.empleado_id === empId && (
    t.fecha === fecha
    || (noche && t.fecha === sumarDias(fecha, 1) && !esNocturno(t))
    || (!noche && t.fecha === sumarDias(fecha, -1) && esNocturno(t))));
}

async function datosAusencia(b) {
  const empleado = Number(b?.empleado_id);
  const desde = String(b?.desde || ''); const hasta = String(b?.hasta || '');
  const hoy = hoyRD();
  if (!empleado) return { error: 'Elige quién no va a poder trabajar.' };
  if (!FECHA.test(desde) || !FECHA.test(hasta)) return { error: 'Elige desde qué día y hasta qué día no puede trabajar.' };
  if (desde < hoy) return { error: 'La fecha «desde» no puede ser de días pasados: empieza hoy o después.' };
  if (hasta < desde) return { error: 'La fecha «hasta» tiene que ser igual o después de «desde».' };
  const max = sumarDias(hoy, DIAS_MAX - 1);
  if (hasta > max) return { error: `Los turnos están hechos solo hasta el ${fechaCorta(max)} (4 semanas). Pon esa fecha como «hasta»; si sigue sin poder trabajar, repite esto más adelante.` };
  const lista = (await db.all(`${SEL} WHERE t.fecha >= ? AND t.fecha <= ? AND t.estado <> 'cancelado'`, [sumarDias(desde, -1), sumarDias(hasta, 1)]))
    .map((t) => ({ ...t, fecha: iso(t.fecha) }));
  const suyos = lista.filter((t) => t.empleado_id === empleado && t.fecha >= desde && t.fecha <= hasta)
    .sort((a, c) => a.fecha.localeCompare(c.fecha) || (esNocturno(a) ? 1 : 0) - (esNocturno(c) ? 1 : 0));
  return { empleado, desde, hasta, lista, suyos };
}

async function equipo() {
  const filas = await db.all(
    `SELECT e.id, ${SQL.conAlias('e')} AS nombre, r.puesto AS puesto_rot FROM empleados e
       LEFT JOIN rotaciones_turno r ON r.empleado_id = e.id AND r.activo = 1
      WHERE e.activo = 1 AND e.departamento = 'seguridad' ORDER BY e.nombre`);
  return filas;
}

// GET /turnos/ausencia?empleado_id&desde&hasta -> sus turnos y, para cada uno,
// a quién se propone y quiénes más están libres.
router.get('/ausencia', ah(async (req, res) => {
  const d = await datosAusencia(req.query);
  if (d.error) return res.status(400).json({ error: d.error });
  const gente = (await equipo()).filter((e) => e.id !== d.empleado);
  const simulada = d.lista.filter((t) => t.empleado_id !== d.empleado);
  const cuenta = (id) => simulada.filter((t) => t.empleado_id === id).length;
  const turnos = d.suyos.map((t) => {
    const noche = esNocturno(t);
    const libres = gente.filter((e) => !ocupado(simulada, e.id, t.fecha, noche))
      .map((e) => ({ ...e, mismo: e.puesto_rot === t.puesto, carga: cuenta(e.id) }))
      .sort((a, c) => (c.mismo ? 1 : 0) - (a.mismo ? 1 : 0) || a.carga - c.carga || a.nombre.localeCompare(c.nombre));
    const propuesto = libres[0] || null;
    if (propuesto) simulada.push({ empleado_id: propuesto.id, fecha: t.fecha, tipo: t.tipo, hora_inicio: t.hora_inicio });
    return {
      id: t.id, fecha: t.fecha, tipo: noche ? 'nocturno' : 'diurno', puesto: t.puesto, hora_inicio: t.hora_inicio, hora_fin: t.hora_fin,
      propuesto_id: propuesto?.id ?? null,
      opciones: libres.map(({ id, nombre, puesto_rot }) => ({ id, nombre, puesto_rot })),
    };
  });
  res.json({ empleado: await nombreEmpleado(d.empleado), turnos });
}));

// GET /turnos/dia?fecha= -> lo que el supervisor ve al tocar un día del
// calendario: los turnos de ese día (también los cancelados, para ver lo que
// falta) y quiénes del equipo están libres, y si están descansados para el
// turno de día o de noche (pedido de Carlos, 13-dic-2026: «más visual, que
// haya que escribir menos»).
router.get('/dia', ah(async (req, res) => {
  const fecha = String(req.query.fecha || '');
  if (!FECHA.test(fecha)) return res.status(400).json({ error: 'Elige un día del calendario.' });
  const cerca = (await db.all(`${SEL} WHERE t.fecha >= ? AND t.fecha <= ? AND t.estado <> 'cancelado'`, [sumarDias(fecha, -3), sumarDias(fecha, 3)]))
    .map((t) => ({ ...t, fecha: iso(t.fecha) }));
  const delDia = (await db.all(`${SEL} WHERE t.fecha = ? ORDER BY t.hora_inicio, e.nombre`, [fecha])).map((t) => ({ ...t, fecha: iso(t.fecha), noche: esNocturno(t) }));
  const trabajan = new Set(delDia.filter((t) => t.estado !== 'cancelado').map((t) => t.empleado_id));
  // Quien no puede venir ese día (lo sustituyeron o su turno quedó sin
  // cubrir) sale marcado, para que nadie lo vuelva a poner por error.
  const ausenteDe = (e) => {
    const t = delDia.find((x) => String(x.motivo || '').startsWith(`No viene ${e.nombre}:`)
      || (x.empleado_id === e.id && x.estado === 'cancelado'));
    if (!t) return null;
    const m = /^No viene [^:]+: (.+?)\. Lo cubre/.exec(t.motivo || '') || /\(([^)]+)\)\.?$/.exec(t.motivo || '');
    return m ? m[1] : (t.motivo || 'no puede');
  };
  const disponibles = (await equipo()).filter((e) => !trabajan.has(e.id)).map((e) => ({
    ...e,
    ausente: ausenteDe(e),
    puede_dia: !ocupado(cerca, e.id, fecha, false),
    puede_noche: !ocupado(cerca, e.id, fecha, true),
    carga: cerca.filter((t) => t.empleado_id === e.id).length,
  }));
  res.json({ fecha, turnos: delDia, disponibles });
}));

// POST /turnos/ausencia { empleado_id, desde, hasta, motivo, asignaciones: { turno_id: cubre_id | null } }
// Primero revisa todo; si algo no cuadra, no cambia nada.
router.post('/ausencia', ah(async (req, res) => {
  const d = await datosAusencia(req.body);
  if (d.error) return res.status(400).json({ error: d.error });
  const motivo = motivoDe(req.body);
  if (!motivo) return res.status(400).json({ error: 'Escribe la razón (por ejemplo: «tuvo un accidente»). Queda en el historial.' });
  if (!d.suyos.length) return res.status(400).json({ error: 'Esa persona no tiene turnos en esos días: no hay nada que cubrir.' });
  const asig = req.body?.asignaciones || {};
  const nombreAus = await nombreEmpleado(d.empleado);
  const simulada = d.lista.filter((t) => t.empleado_id !== d.empleado);
  const plan = [];
  for (const t of d.suyos) {
    const cubre = Number(asig[t.id]) || null;
    const noche = esNocturno(t);
    if (cubre) {
      if (cubre === d.empleado) return res.status(400).json({ error: `En el turno del ${fechaCorta(t.fecha)} elegiste a la misma persona que falta. Elige a otra o déjalo sin cubrir.` });
      if (ocupado(simulada, cubre, t.fecha, noche)) {
        return res.status(409).json({ error: `${await nombreEmpleado(cubre)} no puede cubrir el turno ${noche ? 'de noche' : 'de día'} del ${fechaCorta(t.fecha)}: ya trabaja ese día o le queda pegado a otro turno, sin descanso. Elige a otra persona.` });
      }
      simulada.push({ empleado_id: cubre, fecha: t.fecha, tipo: t.tipo, hora_inicio: t.hora_inicio });
    }
    plan.push({ t, cubre });
  }
  let cubiertos = 0;
  for (const { t, cubre } of plan) {
    if (cubre) {
      const n = await nombreEmpleado(cubre);
      const razon = `No viene ${nombreAus}: ${motivo}. Lo cubre ${n}.`.slice(0, 300);
      await db.run("UPDATE turnos SET empleado_id = ?, estado = 'programado', modificado_por = ?, motivo = ? WHERE id = ?", [cubre, req.usuario?.id ?? null, razon, t.id]);
      await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cambio', detalle: `${fechaCorta(t.fecha)}: ${nombreAus} → ${n} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo: razon, req });
      cubiertos += 1;
    } else {
      const huecos = await yaFiguraSinCubrir(t);
      if (huecos.length) { await borrarRepetido(t, huecos, req, `Repetido: ya figuraba sin cubrir en ese turno (${motivo})`); continue; }
      const razon = `SIN CUBRIR: ${nombreAus} no viene (${motivo}).`.slice(0, 300);
      await db.run("UPDATE turnos SET estado = 'cancelado', modificado_por = ?, motivo = ? WHERE id = ?", [req.usuario?.id ?? null, razon, t.id]);
      await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cancelado', detalle: `${fechaCorta(t.fecha)} · ${nombreAus} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo: razon, req });
    }
  }
  await registrar({ accion: 'ausencia', detalle: `${nombreAus} no trabaja del ${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}: ${cubiertos} de ${plan.length} turnos cubiertos`, motivo, req });
  res.json({ ok: true, cubiertos, sin_cubrir: plan.length - cubiertos });
}));

// Cambiar un turno (otra persona, puesto u horario): la razón es obligatoria.
router.put('/:id', ah(async (req, res) => {
  const t = await db.get(`${SEL} WHERE t.id = ?`, [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Turno no encontrado.' });
  const motivo = motivoDe(req.body);
  if (!motivo) return res.status(400).json({ error: 'Escribe la razón del cambio: queda en el historial.' });
  const b = req.body || {};
  const nuevo = {
    empleado_id: Number(b.empleado_id) || t.empleado_id,
    puesto: PUESTOS.includes(b.puesto) ? b.puesto : t.puesto,
    hora_inicio: HORA.test(b.hora_inicio || '') ? b.hora_inicio : t.hora_inicio,
    hora_fin: HORA.test(b.hora_fin || '') ? b.hora_fin : t.hora_fin,
    notas: b.notas === undefined ? t.notas : (String(b.notas || '').trim() || null),
    tipo: t.tipo,
  };
  // Pasar el turno de día a noche (o al revés) desde el calendario.
  if (['diurno', 'nocturno'].includes(b.tipo) && (b.tipo === 'nocturno') !== esNocturno(t)) {
    [nuevo.hora_inicio, nuevo.hora_fin, nuevo.tipo] = HORARIO[b.tipo === 'nocturno' ? 'N' : 'D'];
  }
  const noche = nuevo.tipo === 'nocturno' || nuevo.hora_inicio >= '18:00';
  const otros = (await db.all("SELECT * FROM turnos WHERE fecha = ? AND estado <> 'cancelado' AND id <> ? AND empleado_id = ?", [iso(t.fecha), t.id, nuevo.empleado_id]));
  if (otros.some((o) => esNocturno(o) === noche)) {
    return res.status(409).json({ error: `${await nombreEmpleado(nuevo.empleado_id)} ya está en el turno ${noche ? 'de noche' : 'de día'} de ese día. Elige a otra persona.` });
  }
  const noPuede = await figuraComoNoPuede(nuevo.empleado_id, t.fecha, noche, t.id);
  if (noPuede) return res.status(409).json({ error: noPuede });
  await db.run("UPDATE turnos SET empleado_id = ?, puesto = ?, hora_inicio = ?, hora_fin = ?, tipo = ?, notas = ?, estado = 'programado', modificado_por = ?, motivo = ? WHERE id = ?",
    [nuevo.empleado_id, nuevo.puesto, nuevo.hora_inicio, nuevo.hora_fin, nuevo.tipo, nuevo.notas, req.usuario?.id ?? null, motivo, t.id]);
  const partes = [];
  if (nuevo.empleado_id !== t.empleado_id) partes.push(`${t.empleado_nombre} → ${await nombreEmpleado(nuevo.empleado_id)}`);
  if (nuevo.puesto !== t.puesto) partes.push(`${NOMBRE_PUESTO[t.puesto] || '—'} → ${NOMBRE_PUESTO[nuevo.puesto]}`);
  if (nuevo.hora_inicio !== t.hora_inicio || nuevo.hora_fin !== t.hora_fin) partes.push(`${t.hora_inicio}–${t.hora_fin} → ${nuevo.hora_inicio}–${nuevo.hora_fin}`);
  await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cambio', detalle: `${fechaCorta(t.fecha)}: ${partes.join(' · ') || 'sin cambios de persona ni horario'}`, motivo, req });
  res.json(await db.get(`${SEL} WHERE t.id = ?`, [t.id]));
}));

// Cancelar un turno (no se borra: queda tachado y en el historial).
router.post('/:id/cancelar', ah(async (req, res) => {
  const t = await db.get(`${SEL} WHERE t.id = ?`, [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Turno no encontrado.' });
  const motivo = motivoDe(req.body);
  if (!motivo) return res.status(400).json({ error: 'Escribe la razón: queda en el historial.' });
  const huecos = await yaFiguraSinCubrir(t);
  if (huecos.length) {
    await borrarRepetido(t, huecos, req, `Repetido: ya figuraba sin cubrir en ese turno (${motivo})`);
    return res.json({ ok: true, repetido_quitado: true });
  }
  await db.run("UPDATE turnos SET estado = 'cancelado', modificado_por = ?, motivo = ? WHERE id = ?", [req.usuario?.id ?? null, motivo, t.id]);
  await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'cancelado', detalle: `${fechaCorta(t.fecha)} · ${t.empleado_nombre} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo, req });
  res.json({ ok: true });
}));

// Quitar un turno puesto por error: los agregados a mano y los repetidos (la
// misma persona dos veces en el mismo turno, aunque uno sea de la rotación:
// pedido de Wilson, 14-dic-2026, con Jhon). Los demás de la rotación se
// cancelan con «No puede» (si se borraran, la rotación los volvería a crear).
// Si el turno solo tenía la nota de «agregado», se borra también esa nota:
// fue un error y no pasó nada (pedido de Wilson, 13-dic-2026). Si ya tenía
// otros cambios, esos se quedan y se anota que se quitó.
router.delete('/:id', ah(async (req, res) => {
  const t = await db.get(`${SEL} WHERE t.id = ?`, [req.params.id]);
  if (!t) return res.status(404).json({ error: 'Turno no encontrado.' });
  const gemelos = await gemelosDe(t.empleado_id, t.fecha, esNoche(t), t.id);
  if (t.origen === 'auto' && !gemelos.length) return res.status(400).json({ error: 'Este turno es de la rotación y no se puede quitar. Si la persona no viene, toca «✕ No puede».' });
  if (gemelos.length) { await borrarRepetido(t, gemelos, req); return res.json({ ok: true }); }
  const notas = await db.all('SELECT accion FROM turnos_cambios WHERE turno_id = ?', [t.id]);
  const soloAgregado = t.origen !== 'auto' && notas.every((n) => n.accion === 'agregado');
  await db.run('DELETE FROM turnos WHERE id = ?', [t.id]);
  if (soloAgregado) {
    await db.run('DELETE FROM turnos_cambios WHERE turno_id = ?', [t.id]);
  } else {
    await registrar({ turno_id: t.id, rotacion_id: t.rotacion_id, accion: 'quitado', detalle: `${fechaCorta(t.fecha)} · ${t.empleado_nombre} · ${NOMBRE_PUESTO[t.puesto] || '—'} ${horas(t.hora_inicio, t.hora_fin)}`, motivo: gemelos.length ? 'Estaba repetido en el mismo turno' : 'Quitado del turno', req });
  }
  res.json({ ok: true, sin_historial: soloAgregado });
}));

router.post('/generar', ah(async (req, res) => { res.json({ creados: await generarTurnos() }); }));

export default router;
