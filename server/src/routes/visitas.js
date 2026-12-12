import { Router } from 'express';
import db, { SQL, generarCodigo } from '../db.js';
import { ah } from '../async.js';
import { avisarLlegadaVisita } from '../avisoVisita.js';
import { abrirBarreraPara, normalizarPlaca } from '../acceso.js';
import { normalizarDocumento, esPasaporte } from '../documento.js';
import { responderLista } from '../paginar.js';
import { revisarEntradaManual, revisarDoble, SOLO_DEL_PROPIETARIO } from '../reglasInvitacion.js';

const router = Router();

const SELECT_VISITA = `
  SELECT vi.*,
         v.nombre AS visitante_nombre, COALESCE(vi.documento, v.documento) AS visitante_documento,
         v.tipo AS visitante_tipo, COALESCE(vi.placa, v.placa_vehiculo) AS placa_vehiculo,
         p.nombre AS propietario_nombre, p.propiedad,
         ${SQL.conAlias('u')} AS registrado_por_nombre
  FROM visitas vi
  LEFT JOIN visitantes v   ON v.id = vi.visitante_id
  LEFT JOIN propietarios p ON p.id = vi.propietario_id
  LEFT JOIN usuarios u     ON u.id = vi.registrado_por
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
  if (req.query.buscar) {
    // También por placa (la garita busca el auto): «a 123» encuentra A123456.
    // También por placa (la garita busca el auto): «a 123» encuentra A123456,
    // y por cédula con o sin guiones: «00112345» encuentra 001-1234567-3.
    cond.push(`(v.nombre LIKE ? OR v.documento LIKE ? OR p.nombre LIKE ? OR vi.placa LIKE ? OR v.placa_vehiculo LIKE ?
                OR REPLACE(COALESCE(vi.documento, v.documento, ''), '-', '') LIKE ?)`);
    const q = `%${req.query.buscar}%`;
    const qp = `%${normalizarPlaca(req.query.buscar) || req.query.buscar}%`;
    const qd = `%${String(req.query.buscar).replace(/-/g, '').toUpperCase()}%`;
    params.push(q, q, q, qp, qp, qd);
  }
  const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
  await responderLista(req, res, SELECT_VISITA + where + ' ORDER BY vi.creado_en DESC', params);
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

  // Solo se registra a quien el propietario invitó (y para hoy); la garita
  // no inventa visitas de un propietario. La visita queda a nombre de quien
  // invitó, no de otro propietario.
  if (!servicioNuevo) {
    const v = await db.get('SELECT id, nombre, tipo, propietario_id, fecha_visita, nombre_pendiente, documento FROM visitantes WHERE id = ?', [visitante_id]);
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
      (estado ?? 'pendiente') === 'dentro' ? new Date().toISOString() : null,
    ]
  );
  // Si la visita entra directamente (escaneo en el portón), abre el brazo y
  // avisa al propietario de que su visita llegó.
  const entroDirecto = (estado ?? 'pendiente') === 'dentro';
  if (entroDirecto) avisarIngreso(info.lastID);
  const barrera = entroDirecto ? await abrirBarreraPara('entrada') : null;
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
    return res.status(409).json({ error: 'Esta visita ya estaba así: no se registra dos veces. Actualiza la página para ver la lista al día.' });
  }
  if (estado === 'dentro') {
    const v = await db.get('SELECT id, nombre, documento FROM visitantes WHERE id = ?', [visita.visitante_id]);
    const doble = v ? await revisarDoble(v, { excluirVisita: visita.id, soloDentro: true }) : null;
    if (doble) return res.status(409).json({ error: doble });
  }

  // Sellos de tiempo automáticos según el estado.
  let fecha_entrada = visita.fecha_entrada;
  let fecha_salida = visita.fecha_salida;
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
  if (estado === 'dentro' && visita.estado !== 'dentro') barrera = await abrirBarreraPara('entrada');
  else if (estado === 'finalizada' && visita.estado !== 'finalizada') barrera = await abrirBarreraPara('salida');
  const actualizada = await db.get(SELECT_VISITA + ' WHERE vi.id = ?', [req.params.id]);
  res.json({ ...actualizada, barrera });
}));

// DELETE /api/visitas/:id
router.delete('/:id', ah(async (req, res) => {
  const info = await db.run('DELETE FROM visitas WHERE id = ?', [req.params.id]);
  if (info.changes === 0) return res.status(404).json({ error: 'No encontrada' });
  res.json({ ok: true });
}));

export default router;
