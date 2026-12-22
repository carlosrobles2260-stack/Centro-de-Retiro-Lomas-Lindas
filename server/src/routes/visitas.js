import { Router } from 'express';
import db, { SQL, generarCodigo } from '../db.js';
import { ah } from '../async.js';
import { avisarLlegadaVisita } from '../avisoVisita.js';
import { abrirBarreraPara, normalizarPlaca } from '../acceso.js';
import { normalizarDocumento, esPasaporte } from '../documento.js';
import { responderLista } from '../paginar.js';
import { filtrarFilas, paginarEnMemoria } from '../buscar.js';
import { filasPorton, ordenarVisitas, resumenDia } from '../visitasPorton.js';
import { diaRDde } from '../acompanantes.js';
import { invitadosEsperadosHoy } from '../esperados.js';
import { leerHoraReal } from '../horaReal.js';
import { revisarEntradaManual, revisarDoble, SOLO_DEL_PROPIETARIO } from '../reglasInvitacion.js';
import { requiereRol } from '../auth.js';
import { gruposOficina, crearGrupoOficina, cambiarGrupoOficina } from '../grupoOficina.js';

const router = Router();

const SELECT_VISITA = `
  SELECT vi.*,
         v.nombre AS visitante_nombre, COALESCE(vi.documento, v.documento) AS visitante_documento,
         v.tipo AS visitante_tipo, COALESCE(vi.placa, v.placa_vehiculo) AS placa_vehiculo,
         p.nombre AS propietario_nombre, p.propiedad,
         CASE WHEN vi.propietario_id IS NULL THEN ig.anfitrion_texto END AS institucion,
         ${SQL.conAlias('u')} AS registrado_por_nombre
  FROM visitas vi
  LEFT JOIN visitantes v   ON v.id = vi.visitante_id
  LEFT JOIN propietarios p ON p.id = vi.propietario_id
  LEFT JOIN usuarios u     ON u.id = vi.registrado_por
  LEFT JOIN invitaciones_grupo ig ON ig.id = v.grupo_id AND ig.propietario_id IS NULL
`;

// Aviso al propietario cuando la garita verifica la ENTRADA de la visita
// (campanita + celular; ya no por correo). No bloquea la respuesta.
async function avisarIngreso(visitaId) {
  const v = await db.get('SELECT id, visitante_id, propietario_id, placa FROM visitas WHERE id = ?', [visitaId]);
  if (!v?.visitante_id || !v.propietario_id) return;
  avisarLlegadaVisita({ visitante_id: v.visitante_id, propietario_id: v.propietario_id, placa: v.placa, clave: `visita:${v.id}:entrada` });
}

// GET /api/visitas  (filtros: estado, fecha, buscar)
router.get('/', ah(async (req, res) => {
  const cond = [];
  const params = [];
  if (req.query.estado) {
    cond.push('vi.estado = ?');
    params.push(req.query.estado);
  }
  if (req.query.fecha) {
    cond.push(`${SQL.diaRD('vi.creado_en')} = ?`);
    params.push(req.query.fecha);
  }
  if (req.query.tipo) {
    cond.push('v.tipo = ?');
    params.push(req.query.tipo);
  }
  // ?buscar lo filtra responderLista en todos los datos de la fila, sin
  // mayúsculas ni tildes (en PostgreSQL, LIKE sí distinguía «carlos» de
  // «Carlos»). Nombre, cédula (con o sin guiones), placa («a 123» encuentra
  // A123456), propietario o casa.
  const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
  const conDigitos = (filas) => filas.map((f) => ({ ...f, documento_digitos: String(f.visitante_documento || '').replace(/-/g, '') }));
  // «Todos», «Dentro» y «Finalizada» suman también las entradas y salidas con
  // el QR del Portón (ver visitasPorton.js): así cuadra con el portal del
  // propietario y con «Personas dentro».
  const estado = req.query.estado || '';
  if (!estado || estado === 'dentro' || estado === 'finalizada') {
    const garita = (await db.all(SELECT_VISITA + where, params)).map((f) => ({ ...f, origen: 'garita' }));
    const porton = (await filasPorton()).filter((f) => (!estado || f.estado === estado)
      && (!req.query.tipo || f.visitante_tipo === req.query.tipo)
      && (!req.query.fecha || diaRDde(f.creado_en) === req.query.fecha));
    const filas = filtrarFilas(conDigitos(ordenarVisitas([...garita, ...porton])), req.query.buscar);
    return res.json(req.query.pagina === undefined ? filas : paginarEnMemoria(req, filas));
  }
  // Lo más reciente primero, y cada día agrupado por propietario (los «sin
  // propietario», p. ej. empresas de servicio, al final de su día).
  await responderLista(req, res, SELECT_VISITA + where +
    ` ORDER BY ${SQL.diaRD('vi.creado_en')} DESC, CASE WHEN p.nombre IS NULL THEN 1 ELSE 0 END, p.nombre, vi.creado_en DESC`, params,
    (filas) => filas.map((f) => ({ ...f, documento_digitos: String(f.visitante_documento || '').replace(/-/g, '') })));
}));

// GET /api/visitas/resumen-dia?fecha=aaaa-mm-dd (hoy por defecto)
// De los visitantes que entraron ese día (Portón + garita): cuántos salieron,
// quiénes salieron y quiénes siguen dentro.
// ===== Invitación de grupo desde la oficina (ver grupoOficina.js) =====
// La crea la administración para una institución (iglesia, escuela…), sin
// propietario. Ven y cambian: administración y supervisor (y admin).
const OFICINA = requiereRol('administracion', 'supervisor');
router.get('/grupos', OFICINA, ah(async (req, res) => {
  res.json(await gruposOficina());
}));
router.post('/grupos', OFICINA, ah(async (req, res) => {
  const { status, ...r } = await crearGrupoOficina(req.body, req.usuario?.id);
  res.status(status).json(r.ok ? r : { error: r.error });
}));
router.put('/grupos/:id', OFICINA, ah(async (req, res) => {
  const { status, ...r } = await cambiarGrupoOficina(req.params.id, req.body || {});
  res.status(status).json(r.ok ? r : { error: r.error });
}));

router.get('/resumen-dia', ah(async (req, res) => {
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.fecha || '')) ? req.query.fecha : hoy;
  const garita = (await db.all(SELECT_VISITA + " WHERE vi.estado IN ('dentro', 'finalizada')", [])).map((f) => ({ ...f, origen: 'garita' }));
  const porton = await filasPorton();
  const r = resumenDia([...garita, ...porton], dia);
  // Los que tenían invitación (o visita anotada) para ese día y no han entrado:
  // la misma lista que «Invitados esperados hoy». Total = entraron + no ingresaron.
  const esperados = await invitadosEsperadosHoy({ hoy: dia });
  const noIngresaron = esperados.personas.map((p) => ({
    visitante_id: p.id, nombre: p.nombre || 'Invitación sin abrir (aún no escribe su nombre)',
    propietario: p.institucion ? null : p.propietario_nombre, institucion: p.institucion || null, propiedad: p.propiedad, datos_completos: p.datos_completos, via: p.via, acompanantes: p.acompanantes,
  }));
  res.json({ ...r, no_ingresaron: noIngresaron.length, no_ingresaron_lista: noIngresaron, total: r.entraron + noIngresaron.length });
}));

// GET /api/visitas/:id
router.get('/:id', ah(async (req, res) => {
  const fila = await db.get(SELECT_VISITA + ' WHERE vi.id = ?', [req.params.id]);
  if (!fila) return res.status(404).json({ error: 'No encontrada' });
  res.json(fila);
}));

// POST /api/visitas  (registrar una nueva visita)
router.post('/', ah(async (req, res) => {
  let { visitante_id, propietario_id, motivo, autorizado_por, notas, estado } = req.body || {};
  const servicio = req.body?.servicio;
  let servicioNuevo = false; // empresa de servicio creada aquí mismo

  // Visita de EMPRESA DE SERVICIO / INSTITUCIÓN (Edesur, Claro, Ayuntamiento…):
  // no va donde un propietario; se crea el registro al vuelo, sin propietario.
  if (!visitante_id && servicio && String(servicio.empresa || '').trim()) {
    const docServ = normalizarDocumento(servicio.documento, { pasaporte: esPasaporte(servicio) });
    if (docServ.error) return res.status(400).json({ error: docServ.error });
    const empresa = String(servicio.empresa).trim();
    const persona = String(servicio.persona || '').trim();
    const nombre = persona ? `${empresa} — ${persona}` : empresa;
    const nuevo = await db.run(
      `INSERT INTO visitantes (nombre, documento, telefono, tipo, placa_vehiculo, notas, codigo)
       VALUES (?, ?, ?, 'servicio', ?, ?, ?)`,
      [nombre, docServ.valor || null, servicio.telefono || null, normalizarPlaca(servicio.placa), servicio.notas || null, generarCodigo()]
    );
    visitante_id = nuevo.lastID;
    servicioNuevo = true;
    propietario_id = null;
    if (!motivo) motivo = servicio.motivo || null;
  }

  if (!visitante_id) return res.status(400).json({ error: 'El visitante es obligatorio' });
  // Entrada anotada después (p. ej., la garita estuvo sin sistema): hora REAL.
  const horaEntrada = (estado ?? 'pendiente') === 'dentro' ? leerHoraReal(req.body?.hora, { que: 'entrada' }) : { ms: null };
  if (horaEntrada.error) return res.status(400).json({ error: horaEntrada.error });

  // Solo se registra a quien el propietario invitó (y para hoy); la garita
  // no inventa visitas de un propietario. La visita queda a nombre de quien
  // invitó, no de otro propietario.
  if (!servicioNuevo) {
    const v = await db.get('SELECT id, nombre, tipo, propietario_id, fecha_visita, fecha_hasta, nombre_pendiente, documento FROM visitantes WHERE id = ?', [visitante_id]);
    const aviso = revisarEntradaManual(v);
    if (aviso) return res.status(v ? 409 : 404).json({ error: aviso });
    // Nadie entra dos veces (ni por el Portón y la garita a la vez).
    const doble = await revisarDoble(v);
    if (doble) return res.status(409).json({ error: doble });
    if (SOLO_DEL_PROPIETARIO.includes(v.tipo) && v.propietario_id) propietario_id = v.propietario_id;
  }

  // Cédula / pasaporte (recomendada): se guarda en la visita y, si la ficha no
  // la tenía, también en la ficha del visitante.
  let documento = null;
  const docEntrada = req.body?.documento;
  if (docEntrada != null && String(docEntrada).trim()) {
    const d = normalizarDocumento(docEntrada, { pasaporte: esPasaporte(req.body) });
    if (d.error) return res.status(400).json({ error: d.error });
    documento = d.valor;
    await db.run("UPDATE visitantes SET documento = ? WHERE id = ? AND (documento IS NULL OR documento = '')", [documento, visitante_id]);
  }

  // Placa del auto en que llegó (la de la ficha si no se indica otra).
  const placa = normalizarPlaca(req.body?.placa ?? servicio?.placa);
  if (placa) {
    await db.run("UPDATE visitantes SET placa_vehiculo = ? WHERE id = ? AND (placa_vehiculo IS NULL OR placa_vehiculo = '')", [placa, visitante_id]);
  }

  const info = await db.run(
    `INSERT INTO visitas (visitante_id, propietario_id, motivo, autorizado_por, notas, estado, registrado_por, placa, documento, fecha_entrada)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      visitante_id,
      propietario_id ?? null,
      motivo ?? null,
      autorizado_por ?? null,
      notas ?? null,
      estado ?? 'pendiente',
      req.usuario?.id ?? null,
      placa,
      documento,
      (estado ?? 'pendiente') === 'dentro' ? new Date(horaEntrada.ms || Date.now()).toISOString() : null,
    ]
  );
  // Si la visita entra directamente (escaneo en el portón), abre el brazo y
  // avisa al propietario de que su visita llegó.
  const entroDirecto = (estado ?? 'pendiente') === 'dentro';
  if (entroDirecto) avisarIngreso(info.lastID);
  const atrasada = !!horaEntrada.ms && Date.now() - horaEntrada.ms > 2 * 60 * 1000; // ya pasó: sin barrera
  const barrera = entroDirecto && !atrasada ? await abrirBarreraPara('entrada') : null;
  const visita = await db.get(SELECT_VISITA + ' WHERE vi.id = ?', [info.lastID]);
  res.status(201).json({ ...visita, barrera });
}));

// PATCH /api/visitas/:id/estado  (cambiar estado del flujo de acceso)
router.patch('/:id/estado', ah(async (req, res) => {
  const { estado, autorizado_por, notas } = req.body || {};
  const permitidos = ['pendiente', 'autorizada', 'dentro', 'finalizada', 'rechazada'];
  if (!permitidos.includes(estado)) {
    return res.status(400).json({ error: 'Estado no válido' });
  }
  const visita = await db.get('SELECT * FROM visitas WHERE id = ?', [req.params.id]);
  if (!visita) return res.status(404).json({ error: 'No encontrada' });
  // Dos guardias (o dos toques) sobre la misma visita: no se repite.
  if (visita.estado === estado) {
    return res.status(409).json({ error: 'Esta visita ya estaba así (quizás se registró desde otra pantalla o en la garita): no se registra dos veces. No hace falta hacer nada más.' });
  }
  if (estado === 'dentro') {
    const v = await db.get('SELECT id, nombre, documento FROM visitantes WHERE id = ?', [visita.visitante_id]);
    const doble = v ? await revisarDoble(v, { excluirVisita: visita.id, soloDentro: true }) : null;
    if (doble) return res.status(409).json({ error: doble });
  }

  // Sellos de tiempo automáticos según el estado.
  let fecha_entrada = visita.fecha_entrada;
  let fecha_salida = visita.fecha_salida;
  // Con { hora }: la hora REAL (se marca después de que pasó). Ver horaReal.js.
  let atrasada = false; // ya pasó: no se abre la barrera
  if (estado === 'dentro' || estado === 'finalizada') {
    const h = leerHoraReal(req.body?.hora, { noAntesDe: estado === 'finalizada' ? visita.fecha_entrada : null, que: estado === 'dentro' ? 'entrada' : 'salida' });
    if (h.error) return res.status(400).json({ error: h.error });
    if (h.ms && estado === 'dentro') fecha_entrada = new Date(h.ms).toISOString();
    if (h.ms && estado === 'finalizada') fecha_salida = new Date(h.ms).toISOString();
    atrasada = !!h.ms && Date.now() - h.ms > 2 * 60 * 1000;
  }
  if (estado === 'dentro' && !fecha_entrada) fecha_entrada = new Date().toISOString();
  if (estado === 'finalizada' && !fecha_salida) fecha_salida = new Date().toISOString();

  await db.run(
    `UPDATE visitas SET estado = ?, autorizado_por = ?, notas = ?, fecha_entrada = ?, fecha_salida = ?
     WHERE id = ?`,
    [
      estado,
      autorizado_por ?? visita.autorizado_por,
      notas ?? visita.notas,
      fecha_entrada,
      fecha_salida,
      req.params.id,
    ]
  );
  if (estado === 'dentro' && visita.estado !== 'dentro') {
    avisarIngreso(Number(req.params.id));
  }
  // Abre el brazo del portón al registrar entrada (y salida según configuración).
  let barrera = null;
  if (atrasada) barrera = null;
  else if (estado === 'dentro' && visita.estado !== 'dentro') barrera = await abrirBarreraPara('entrada');
  else if (estado === 'finalizada' && visita.estado !== 'finalizada') barrera = await abrirBarreraPara('salida');
  const actualizada = await db.get(SELECT_VISITA + ' WHERE vi.id = ?', [req.params.id]);
  res.json({ ...actualizada, barrera });
}));

// DELETE /api/visitas/:id
// Solo para corregir errores del mismo día, y nunca con la persona dentro: si
// no, se pierde del historial una visita que sí ocurrió o alguien que sigue
// en el residencial desaparece del control de la garita.
router.delete('/:id', ah(async (req, res) => {
  const v = await db.get(
    `SELECT vi.estado, vi.creado_en, vi.fecha_entrada, vs.nombre
       FROM visitas vi LEFT JOIN visitantes vs ON vs.id = vi.visitante_id WHERE vi.id = ?`,
    [req.params.id]
  );
  if (!v) return res.status(404).json({ error: 'Esta visita ya no existe (quizás ya se eliminó). La lista se pone al día sola.' });
  const nombre = v.nombre || 'Esta persona';
  if (v.estado === 'dentro') {
    return res.status(409).json({ error: `${nombre} figura dentro del residencial. Si se elimina, desaparecería del control de la garita. Si ya se fue, toca primero «Registrar salida» (puedes poner la hora real); si fue un error del día de hoy, después podrás eliminarla.` });
  }
  const dia = diaRDde(v.creado_en);
  if (dia && dia !== diaRDde(new Date())) {
    const fecha = new Date(`${dia}T12:00:00Z`).toLocaleDateString('es-DO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return res.status(409).json({ error: `Esta visita es del ${fecha}: las de días anteriores quedan en el historial y no se eliminan. «Eliminar» es solo para corregir errores el mismo día (p. ej., una visita repetida o con la persona equivocada). No hace falta hacer nada más.` });
  }
  const info = await db.run('DELETE FROM visitas WHERE id = ?', [req.params.id]);
  if (info.changes === 0) return res.status(404).json({ error: 'No encontrada' });
  res.json({ ok: true });
}));

export default router;
