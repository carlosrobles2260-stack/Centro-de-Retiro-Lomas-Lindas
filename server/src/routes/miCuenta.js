import { Router } from 'express';
import db, { generarCodigo, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { datosCuenta } from '../cuenta.js';
import { revisarFechaVisita, revisarFechaHasta } from '../reglasInvitacion.js';
import { invitadosDentro, invitadosMovimientos, ms, bloqueoBorrarDentro } from '../presencia.js';
import { normalizarPlaca } from '../acceso.js';
import { normalizarDocumento, esPasaporte } from '../documento.js';
import { NOMBRE_PENDIENTE, normalizarNombre, normalizarParaQuien } from '../datosInvitado.js';
import { normalizarTelefono, ERROR_TEL_PROPIETARIO } from '../telefono.js';

const router = Router();

// Máximo de acompañantes por invitación.
// Máximo de acompañantes por invitación (alcanza para un autobús de 50).
// El portal usa el mismo número: client/src/lib/limites.js.
const MAX_ACOMPANANTES = 60;
// Cada aviso dice qué hacer, para que el propietario lo resuelva solo
// (sin llamar a la administración).
const DEMASIADOS = `El máximo por invitación es ${MAX_ACOMPANANTES} acompañantes. ¿Son más (un autobús grande)? Pon ${MAX_ACOMPANANTES} en esta invitación y crea otra para el resto, por ejemplo a nombre del chofer o de otro responsable del grupo.`;
const SIN_PROPIEDAD = 'Tu cuenta todavía no está unida a tu casa, por eso no puedes hacer esto aún. Escríbele a la administración para que la una (sus datos están en el menú ☰, en «Contactos de interés»).';

// GET /api/mi-cuenta  -> portal del residente (propietario o inquilino).
router.get('/', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });

  const propietario = await db.get('SELECT id, nombre, propiedad, tipo_propiedad, carnet, documento, telefono, movil, email, direccion, token_cuenta, fotos_propiedad FROM propietarios WHERE id = ?', [propId]);
  if (!propietario) return res.status(404).json({ error: SIN_PROPIEDAD });
  // Las fotos van como arreglo para el cliente (foto del carnet/frente).
  try { propietario.fotos = propietario.fotos_propiedad ? JSON.parse(propietario.fotos_propiedad) : []; } catch { propietario.fotos = []; }
  delete propietario.fotos_propiedad;

  const esInquilino = req.usuario.rol === 'inquilino';
  // El inquilino solo ve de la propiedad lo necesario: nombre del propietario,
  // propiedad y tipo. Sin cédula, teléfonos, correo, fotos ni el enlace privado
  // del estado de cuenta (son datos del propietario).
  if (esInquilino) {
    for (const k of Object.keys(propietario)) {
      if (!['id', 'nombre', 'propiedad', 'tipo_propiedad'].includes(k)) delete propietario[k];
    }
    propietario.fotos = [];
  }
  const datos = await datosCuenta(propId);
  // El inquilino no ve las cuotas ni los empleados del propietario (son del dueño).
  if (esInquilino) {
    datos.facturas = []; datos.saldo = 0; datos.pagado = 0; datos.pendientes = 0;
    datos.ultimo_pago = null; datos.pagado_hasta = null;
  }
  const empleados = esInquilino ? [] : await db.all(
    'SELECT id, nombre, puesto, carnet, telefono, codigo, activo, foto FROM empleados_propietario WHERE propietario_id = ? ORDER BY nombre',
    [propId]
  );

  for (const e of empleados) {
    e.dependientes = await db.all('SELECT nombre, parentesco FROM dependientes_empleado WHERE empleado_id = ? AND activo = 1 ORDER BY nombre', [e.id]);
  }

  // Cómo pagar la cuota: cuentas marcadas "para pago" + instrucciones configurables.
  const cuentasPago = await db.all(
    "SELECT nombre, numero, titular, tipo_cuenta FROM cuentas_bancarias WHERE activo = 1 AND COALESCE(para_pago, 1) = 1 ORDER BY orden ASC, id ASC"
  );
  const cfgFilas = await db.all("SELECT clave, valor FROM configuracion WHERE clave IN ('pago_titular','pago_instrucciones','pago_whatsapp','pago_correo','garita_telefono')");
  const cfg = {};
  for (const f of cfgFilas) cfg[f.clave] = f.valor;
  const pago = {
    cuentas: cuentasPago,
    titular: cfg.pago_titular || '',
    instrucciones: cfg.pago_instrucciones || '',
    whatsapp: cfg.pago_whatsapp || '',
    correo: cfg.pago_correo || '',
  };

  // Directiva vigente (la del período más reciente). Solo cargo, nombre,
  // profesión y foto: los teléfonos de los miembros son datos personales.
  const miembros = await db.all(
    "SELECT cargo, nombre, profesion, foto, periodo, anio_desde, anio_hasta FROM directiva WHERE tipo = 'directiva' ORDER BY orden ASC, id ASC"
  );
  const ultimo = Math.max(0, ...miembros.map((m) => Number(m.anio_hasta) || 0));
  const vigentes = ultimo ? miembros.filter((m) => Number(m.anio_hasta) === ultimo) : miembros;
  const directiva = {
    periodo: vigentes[0]?.anio_desde && ultimo ? `${vigentes[0].anio_desde}–${ultimo}` : (vigentes[0]?.periodo || ''),
    miembros: vigentes.map(({ cargo, nombre, profesion, foto }) => ({ cargo, nombre, profesion, foto })),
  };

  // Línea de la garita para reportar incidentes (llamada y WhatsApp).
  const garita = cfg.garita_telefono || '809-350-4505';

  res.json({ propietario, ...datos, empleados, pago, directiva, garita, es_inquilino: esInquilino });
}));

// Cada quien ve solo su lista: el propietario, los que registró él
// (inquilino_id vacío); el inquilino, los que registró él mismo.
function deQuien(req) {
  return req.usuario.rol === 'inquilino'
    ? { sql: ' AND inquilino_id = ?', params: [req.usuario.id], valor: req.usuario.id }
    : { sql: ' AND inquilino_id IS NULL', params: [], valor: null };
}

// ===== Invitados: el propietario genera la autorización (credencial QR) =====

// GET /api/mi-cuenta/invitados -> invitados que el propietario ha autorizado.
router.get('/invitados', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const invitados = await db.all(
    `SELECT id, nombre, documento, telefono, placa_vehiculo, acompanantes, codigo, creado_en, datos_invitado_en, nombre_pendiente, fecha_visita, fecha_hasta, no_viene_en,
            para_quien, nombre_borrador, abierto_en, grupo_id, (SELECT g.titulo FROM invitaciones_grupo g WHERE g.id = visitantes.grupo_id) AS grupo_titulo
       FROM visitantes
      WHERE propietario_id = ? AND tipo = 'invitado'${deQuien(req).sql}
      ORDER BY id DESC`,
    [propId, ...deQuien(req).params]
  );
  // ¿Cuáles están dentro ahora y con cuántos acompañantes entraron?
  const dentro = await invitadosDentro(invitados.map((i) => Number(i.id)));
  // ¿Cuáles ya entraron alguna vez? (para no pedirles datos que ya no hacen falta)
  const ids = invitados.map((i) => Number(i.id));
  const entraron = new Set(ids.length ? (await db.all(
    `SELECT DISTINCT sujeto_id FROM accesos WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND sujeto_id IN (${ids.map(() => '?').join(',')})`,
    ids
  )).map((r) => Number(r.sujeto_id)) : []);
  // Cuándo entró y cuándo salió la última vez (Portón o garita).
  const movs = await invitadosMovimientos(ids);
  // «Entró con…»: en el carro de qué invitado llegó (su última entrada).
  const conQuien = new Map(ids.length ? (await db.all(
    `SELECT a.sujeto_id AS id, v.nombre FROM accesos a JOIN visitantes v ON v.id = a.entro_con
      WHERE a.tipo_sujeto = 'visitante' AND a.direccion = 'entrada' AND a.sujeto_id IN (${ids.map(() => '?').join(',')})
        AND a.id = (SELECT MAX(b.id) FROM accesos b WHERE b.tipo_sujeto = 'visitante' AND b.direccion = 'entrada' AND b.sujeto_id = a.sujeto_id)`,
    ids
  )).map((r) => [Number(r.id), r.nombre]) : []);
  // Días (hora de RD) en que entró cada invitado: para «Otro día» (¿vino ese día?).
  const diasEntrada = new Map();
  if (ids.length) {
    const marcas = ids.map(() => '?').join(',');
    const filas = await db.all(
      `SELECT sujeto_id AS id, fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND sujeto_id IN (${marcas})
       UNION ALL
       SELECT visitante_id AS id, fecha_entrada AS fecha FROM visitas WHERE fecha_entrada IS NOT NULL AND estado IN ('dentro', 'finalizada') AND visitante_id IN (${marcas})`,
      [...ids, ...ids]
    );
    for (const f of filas) {
      const t = ms(f.fecha);
      if (!t) continue;
      const dia = new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
      if (!diasEntrada.has(Number(f.id))) diasEntrada.set(Number(f.id), new Set());
      diasEntrada.get(Number(f.id)).add(dia);
    }
  }
  res.json(invitados.map((i) => {
    const d = dentro.get(Number(i.id));
    const m = movs.get(Number(i.id)) || {};
    // Solo cuenta la salida si es posterior a su última entrada (si volvió a entrar, está dentro).
    const salida = !d && m.salida && ms(m.salida) >= ms(m.entrada) ? m.salida : null;
    return {
      ...i, dentro: !!d, ya_entro: entraron.has(Number(i.id)) || !!m.entrada, dentro_desde: d?.desde || null, acompanantes_dentro: d ? d.acompanantes : 0,
      ultima_entrada: m.entrada || null, ultima_salida: salida, entro_con: conQuien.get(Number(i.id)) || null,
      dias_entrada: [...(diasEntrada.get(Number(i.id)) || [])].sort(),
    };
  }));
}));

// POST /api/mi-cuenta/invitados -> crea la credencial de acceso de un invitado.
router.post('/invitados', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const { nombre, documento, telefono, placa_vehiculo, notas } = req.body || {};
  // «Invitar por WhatsApp»: el propietario no escribe nada; el invitado pone
  // su nombre (y cédula y placa) al abrir el enlace.
  const porWhatsapp = !!req.body?.por_whatsapp;
  if (!porWhatsapp && (!nombre || !String(nombre).trim())) {
    return res.status(400).json({ error: 'Falta el nombre del invitado: escríbelo arriba. Si no lo sabes, usa «Invitar por WhatsApp» y él mismo lo escribe.' });
  }
  const doc = normalizarDocumento(documento, { pasaporte: esPasaporte(req.body) });
  if (doc.error) return res.status(400).json({ error: doc.error });
  // Personas que vienen con el invitado (sin contarlo a él). Si pasa del tope
  // se avisa (antes se recortaba en silencio y el invitado quedaba con menos).
  const acompanantes = Math.max(0, Math.trunc(Number(req.body?.acompanantes) || 0));
  if (acompanantes > MAX_ACOMPANANTES) {
    return res.status(400).json({ error: DEMASIADOS });
  }
  const fecha = revisarFechaVisita(req.body?.fecha_visita);
  if (fecha.error) return res.status(400).json({ error: fecha.error });
  // Se queda varios días (p. ej., un fin de semana): hasta qué día vale.
  const hasta = revisarFechaHasta(req.body?.fecha_hasta, fecha.valor);
  if (hasta.error) return res.status(400).json({ error: hasta.error });
  // «Invitar por WhatsApp»: a quién se la manda y su WhatsApp (opcionales), para
  // saber a quién llamar si no completa sus datos.
  const para = porWhatsapp ? normalizarParaQuien(req.body?.para_quien) : { valor: null };
  if (para.error) return res.status(400).json({ error: para.error });
  const telWa = porWhatsapp ? normalizarTelefono(req.body?.telefono, ERROR_TEL_PROPIETARIO) : { valor: null };
  if (telWa.error) return res.status(400).json({ error: telWa.error });
  const codigo = generarCodigo();
  const info = await db.run(
    `INSERT INTO visitantes (nombre, documento, telefono, tipo, propietario_id, placa_vehiculo, notas, codigo, inquilino_id, acompanantes, nombre_pendiente, fecha_visita, fecha_hasta, invitado_por, para_quien)
     VALUES (?, ?, ?, 'invitado', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [porWhatsapp ? NOMBRE_PENDIENTE : String(nombre).trim(), porWhatsapp ? null : doc.valor, porWhatsapp ? telWa.valor : (telefono || null), propId,
      porWhatsapp ? null : normalizarPlaca(placa_vehiculo), notas || null, codigo, deQuien(req).valor, acompanantes, porWhatsapp ? 1 : 0, fecha.valor,
      hasta.valor, req.usuario.id, para.valor]
  );
  res.status(201).json({ id: info.lastID, codigo, acompanantes, fecha_visita: fecha.valor, fecha_hasta: hasta.valor });
}));

// ===== Invitación para varios (v152, ver invitacionGrupo.js) =====
// Un solo enlace para un grupo: cada persona escribe sus datos y recibe su QR.
const quienGrupo = (req) => (req.usuario.rol === 'inquilino'
  ? { sql: ' AND inquilino_id = ?', params: [req.usuario.id] }
  : { sql: ' AND inquilino_id IS NULL', params: [] });
function revisarCupos(valor, usados = 0) {
  const n = Math.trunc(Number(valor));
  if (!Number.isFinite(n) || n < 1) return { error: 'Escribe cuántas personas pueden registrarse con este enlace (de 1 a 60).' };
  if (n > MAX_ACOMPANANTES) return { error: `Máximo ${MAX_ACOMPANANTES} personas por enlace. ¿Son más? Deja ${MAX_ACOMPANANTES} aquí y crea otro enlace para el resto.` };
  if (n < usados) return { error: `Ya se registraron ${usados} personas con este enlace. Pon ${usados} o más; si quieres menos, primero quita a alguien de tu lista de invitados.` };
  return { valor: n };
}
async function gruposDe(req) {
  const { estadoGrupo } = await import('../invitacionGrupo.js');
  const filas = await db.all(
    'SELECT id, token, titulo, fecha_visita, cupos, activo, creado_en FROM invitaciones_grupo WHERE propietario_id = ?' + quienGrupo(req).sql + ' ORDER BY id DESC',
    [req.usuario.propietario_id, ...quienGrupo(req).params]
  );
  const salida = [];
  for (const g of filas) {
    const est = await estadoGrupo(g);
    salida.push({ ...g, fecha_visita: est.dia, usados: est.usados, restantes: est.restantes, vencida: est.vencida, cerrada: est.cerrada,
      registrados: Number((await db.get('SELECT COUNT(*) AS n FROM visitantes WHERE grupo_id = ?', [g.id]))?.n || 0) });
  }
  return salida;
}

// GET /api/mi-cuenta/invitaciones-grupo -> mis enlaces para varios.
router.get('/invitaciones-grupo', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  if (!req.usuario?.propietario_id) return res.status(403).json({ error: SIN_PROPIEDAD });
  res.json(await gruposDe(req));
}));

// POST /api/mi-cuenta/invitaciones-grupo  { titulo, fecha_visita, cupos }
router.post('/invitaciones-grupo', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const fecha = revisarFechaVisita(req.body?.fecha_visita);
  if (fecha.error) return res.status(400).json({ error: fecha.error });
  const cupos = revisarCupos(req.body?.cupos ?? 10);
  if (cupos.error) return res.status(400).json({ error: cupos.error });
  const titulo = String(req.body?.titulo || '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
  const { nuevoToken } = await import('../invitacionGrupo.js');
  const token = nuevoToken();
  const info = await db.run(
    'INSERT INTO invitaciones_grupo (propietario_id, inquilino_id, creado_por, token, titulo, fecha_visita, cupos) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [propId, deQuien(req).valor, req.usuario.id, token, titulo, fecha.valor, cupos.valor]
  );
  res.status(201).json({ id: info.lastID, token, titulo, fecha_visita: fecha.valor, cupos: cupos.valor });
}));

// PUT /api/mi-cuenta/invitaciones-grupo/:id  { cupos?, activo? } -> cambiar cupos o cerrar/abrir el enlace.
router.put('/invitaciones-grupo/:id', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const g = await db.get('SELECT * FROM invitaciones_grupo WHERE id = ? AND propietario_id = ?' + quienGrupo(req).sql,
    [req.params.id, propId, ...quienGrupo(req).params]);
  if (!g) return res.status(404).json({ error: 'Ese enlace ya no está en tu lista. Cierra y vuelve a abrir «Invitados».' });
  let cupos = Number(g.cupos);
  if (req.body?.cupos !== undefined) {
    const { cuposUsados } = await import('../invitacionGrupo.js');
    const r = revisarCupos(req.body.cupos, await cuposUsados(g.id));
    if (r.error) return res.status(400).json({ error: r.error });
    cupos = r.valor;
  }
  const activo = req.body?.activo === undefined ? Number(g.activo) : (req.body.activo ? 1 : 0);
  await db.run('UPDATE invitaciones_grupo SET cupos = ?, activo = ? WHERE id = ?', [cupos, activo, g.id]);
  res.json({ ok: true, cupos, activo });
}));

// Antes de borrar: solo se mira si es suyo (si no, el DELETE da el 404 de siempre)
// y si sigue dentro del residencial (ver presencia.js).
async function bloqueoDeLosSuyos(req, propId, tipo) {
  const v = await db.get(
    'SELECT id FROM visitantes WHERE id = ? AND propietario_id = ? AND tipo = ?' + deQuien(req).sql,
    [req.params.id, propId, tipo, ...deQuien(req).params]
  );
  return v ? bloqueoBorrarDentro(v.id, 'propietario') : null;
}

// DELETE /api/mi-cuenta/invitados/:id -> el propietario revoca una credencial suya.
router.delete('/invitados/:id', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const bloqueo = await bloqueoDeLosSuyos(req, propId, 'invitado');
  if (bloqueo) return res.status(409).json({ error: bloqueo });
  const info = await db.run(
    "DELETE FROM visitantes WHERE id = ? AND propietario_id = ? AND tipo = 'invitado'" + deQuien(req).sql,
    [req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Ese invitado ya no está en tu lista (quizás lo quitaste). Cierra y vuelve a abrir «Invitados»; si hace falta, invítalo de nuevo.' });
  res.json({ ok: true });
}));

// PUT /api/mi-cuenta/invitados/:id/nombre -> el propietario corrige el nombre
// de su invitado (p. ej., el invitado lo escribió incompleto: «Wilsin ra»).
// No aplica a invitaciones que aún esperan el nombre del invitado.
async function corregirNombre(req, res, tipo, noEncontrado) {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const n = normalizarNombre(req.body?.nombre);
  if (n.error) return res.status(400).json({ error: n.error.replace(/tu nombre y apellido/i, 'el nombre y el apellido') });
  const info = await db.run(
    `UPDATE visitantes SET nombre = ? WHERE id = ? AND propietario_id = ? AND tipo = ? AND COALESCE(nombre_pendiente, 0) = 0` + deQuien(req).sql,
    [n.valor, req.params.id, propId, tipo, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: noEncontrado });
  res.json({ ok: true, nombre: n.valor });
}
router.put('/invitados/:id/nombre', requiereRol('propietario', 'inquilino'),
  ah((req, res) => corregirNombre(req, res, 'invitado', 'Ese invitado ya no está en tu lista (quizás lo quitaste). Cierra y vuelve a abrir «Invitados»; si hace falta, invítalo de nuevo.')));

// PUT /api/mi-cuenta/invitados/:id/telefono  { telefono }
// El propietario agrega o corrige el WhatsApp de su invitado (vacío = quitarlo).
router.put('/invitados/:id/telefono', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const t = normalizarTelefono(req.body?.telefono, ERROR_TEL_PROPIETARIO);
  if (t.error) return res.status(400).json({ error: t.error });
  // En una invitación que espera datos también se anota a quién se le mandó.
  const conPara = req.body && Object.prototype.hasOwnProperty.call(req.body, 'para_quien');
  const para = conPara ? normalizarParaQuien(req.body.para_quien) : { valor: null };
  if (para.error) return res.status(400).json({ error: para.error });
  const info = await db.run(
    "UPDATE visitantes SET telefono = ?" + (conPara ? ', para_quien = ?' : '') + " WHERE id = ? AND propietario_id = ? AND tipo = 'invitado'" + deQuien(req).sql,
    [t.valor, ...(conPara ? [para.valor] : []), req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Ese invitado ya no está en tu lista (quizás lo quitaste). Cierra y vuelve a abrir «Invitados».' });
  res.json({ ok: true, telefono: t.valor, para_quien: para.valor });
}));

// PUT /api/mi-cuenta/invitados/:id/acompanantes  { acompanantes }
// Cambia cuántos acompañantes puede traer (p. ej., eran 4 y ahora son 5). El
// enlace y el QR del invitado no cambian: su credencial y la garita leen el
// número nuevo al momento.
router.put('/invitados/:id/acompanantes', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const n = Math.trunc(Number(req.body?.acompanantes));
  if (!Number.isFinite(n) || n < 0 || n > MAX_ACOMPANANTES) {
    return res.status(400).json({ error: Number(req.body?.acompanantes) > MAX_ACOMPANANTES ? DEMASIADOS : `Escribe cuántos acompañantes vienen: un número de 0 a ${MAX_ACOMPANANTES}.` });
  }
  const info = await db.run(
    `UPDATE visitantes SET acompanantes = ? WHERE id = ? AND propietario_id = ? AND tipo = 'invitado'` + deQuien(req).sql,
    [n, req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Ese invitado ya no está en tu lista (quizás lo quitaste). Cierra y vuelve a abrir «Invitados»; si hace falta, invítalo de nuevo.' });
  res.json({ ok: true, acompanantes: n });
}));

// PUT /api/mi-cuenta/invitados/:id/fecha  { fecha_visita, fecha_hasta }
// fecha_hasta: hasta qué día se queda (vacío = solo ese día).
// Cambia el día de la visita (p. ej., venía el sábado y ahora viene el
// domingo). El enlace es el mismo, pero el QR cambia: hay que reenviárselo
// para que haga una captura nueva (la del día anterior ya no vale).
router.put('/invitados/:id/fecha', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  if (!req.body?.fecha_visita) return res.status(400).json({ error: 'Elige el día de la visita: «Hoy», «Mañana» u otro día en el calendario.' });
  const fecha = revisarFechaVisita(req.body.fecha_visita);
  if (fecha.error) return res.status(400).json({ error: fecha.error });
  const hasta = revisarFechaHasta(req.body.fecha_hasta, fecha.valor);
  if (hasta.error) return res.status(400).json({ error: hasta.error });
  const info = await db.run(
    `UPDATE visitantes SET fecha_visita = ?, fecha_hasta = ? WHERE id = ? AND propietario_id = ? AND tipo = 'invitado'` + deQuien(req).sql,
    [fecha.valor, hasta.valor, req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Ese invitado ya no está en tu lista (quizás lo quitaste). Cierra y vuelve a abrir «Invitados»; si hace falta, invítalo de nuevo.' });
  res.json({ ok: true, fecha_visita: fecha.valor, fecha_hasta: hasta.valor });
}));

// ===== Núcleo familiar: cónyuge e hijos del residente (con credencial de acceso) =====

// GET /api/mi-cuenta/familia -> miembros del núcleo familiar.
router.get('/familia', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const familia = await db.all(
    `SELECT id, nombre, parentesco, documento, telefono, codigo, creado_en
       FROM visitantes
      WHERE propietario_id = ? AND tipo = 'familiar'${deQuien(req).sql}
      ORDER BY id DESC`,
    [propId, ...deQuien(req).params]
  );
  res.json(familia);
}));

// POST /api/mi-cuenta/familia -> agrega un familiar y genera su credencial.
router.post('/familia', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const { nombre, parentesco, documento, telefono } = req.body || {};
  if (!nombre || !String(nombre).trim()) {
    return res.status(400).json({ error: 'Falta el nombre del familiar: escríbelo arriba y vuelve a tocar «Guardar».' });
  }
  const codigo = generarCodigo();
  const info = await db.run(
    `INSERT INTO visitantes (nombre, documento, telefono, tipo, propietario_id, parentesco, codigo, inquilino_id)
     VALUES (?, ?, ?, 'familiar', ?, ?, ?, ?)`,
    [String(nombre).trim(), documento || null, telefono || null, propId, parentesco || null, codigo, deQuien(req).valor]
  );
  res.status(201).json({ id: info.lastID, codigo });
}));

// DELETE /api/mi-cuenta/familia/:id -> quita un familiar.
router.delete('/familia/:id', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: SIN_PROPIEDAD });
  const bloqueo = await bloqueoDeLosSuyos(req, propId, 'familiar');
  if (bloqueo) return res.status(409).json({ error: bloqueo });
  const info = await db.run(
    "DELETE FROM visitantes WHERE id = ? AND propietario_id = ? AND tipo = 'familiar'" + deQuien(req).sql,
    [req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Ese familiar ya no está en tu lista. Cierra y vuelve a abrir «Núcleo familiar»; si hace falta, agrégalo de nuevo.' });
  res.json({ ok: true });
}));

// PUT /api/mi-cuenta/familia/:id/nombre -> corregir el nombre de un familiar.
router.put('/familia/:id/nombre', requiereRol('propietario', 'inquilino'),
  ah((req, res) => corregirNombre(req, res, 'familiar', 'Ese familiar ya no está en tu lista. Cierra y vuelve a abrir «Núcleo familiar»; si hace falta, agrégalo de nuevo.')));

// ===== «La basura va por tu calle» =====
// GET: cómo está el aviso de este residente (y si el GPS de la basura llega).
router.get('/basura', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const { radioBasura, pasoHoy, estadoGpsBasura } = await import('../basura.js');
  const u = await db.get('SELECT casa_lat, casa_lng, aviso_basura FROM usuarios WHERE id = ?', [req.usuario.id]);
  res.json({
    activo: Number(u?.aviso_basura) === 1 && u?.casa_lat != null,
    casa_marcada: u?.casa_lat != null,
    radio_m: await radioBasura(),
    paso_hoy: await pasoHoy(req.usuario.id),
    gps: await estadoGpsBasura(),
  });
}));

// PUT { lat, lng, precision }: el residente marca su casa (estando en ella).
router.put('/basura', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const lat = Number(req.body?.lat), lng = Number(req.body?.lng), precision = Number(req.body?.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'No llegó tu ubicación. Activa la ubicación del celular, permite que la app la use y vuelve a tocar el botón.' });
  }
  // República Dominicana, aproximadamente (evita marcar la casa estando de viaje).
  if (lat < 17.3 || lat > 20.1 || lng < -72.1 || lng > -68.2) {
    return res.status(400).json({ error: 'Tu ubicación no está en República Dominicana. Toca el botón cuando estés en tu casa de Lomas Lindas.' });
  }
  if (Number.isFinite(precision) && precision > 150) {
    return res.status(400).json({ error: `La ubicación salió poco exacta (±${Math.round(precision)} m). Sal al frente de tu casa, espera unos segundos y vuelve a tocar el botón.` });
  }
  await db.run('UPDATE usuarios SET casa_lat = ?, casa_lng = ?, aviso_basura = 1 WHERE id = ?', [lat, lng, req.usuario.id]);
  res.json({ ok: true });
}));

// DELETE: dejar de recibir el aviso (y olvidar la ubicación de la casa).
router.delete('/basura', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  await db.run('UPDATE usuarios SET casa_lat = NULL, casa_lng = NULL, aviso_basura = 0 WHERE id = ?', [req.usuario.id]);
  res.json({ ok: true });
}));

export default router;
