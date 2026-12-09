import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { responderLista } from '../paginar.js';
import { isoFecha } from '../fechaIso.js';

const router = Router();

const SELECT_FACTURA = `
  SELECT f.*, p.nombre AS propietario_nombre, p.propiedad,
         COALESCE((SELECT SUM(pg.monto) FROM pagos pg WHERE pg.factura_id = f.id), 0) AS pagado
  FROM facturas f
  LEFT JOIN propietarios p ON p.id = f.propietario_id
`;

// Monto adeudado de la cuota (no se aplican descuentos a la deuda).
const efectivo = (f) => Number(f.monto);

// Cuotas abiertas de un propietario, con saldo, ordenadas de la más antigua a la más nueva.
async function abiertasOrdenadas(propietarioId) {
  const filas = await db.all(
    `SELECT f.*, COALESCE((SELECT SUM(monto) FROM pagos WHERE factura_id = f.id), 0) AS pagado
     FROM facturas f WHERE f.propietario_id = ? AND f.estado IN ('pendiente', 'vencida')`,
    [propietarioId]
  );
  return filas
    .map((f) => ({ ...f, saldo: efectivo(f) - Number(f.pagado), orden: String(f.fecha_vencimiento || f.fecha_emision || '') }))
    .filter((f) => f.saldo > 0.001)
    .sort((a, b) => a.orden.localeCompare(b.orden) || a.id - b.id);
}

// GET /api/facturas  (filtros: estado, propietario_id)
router.get('/', ah(async (req, res) => {
  const cond = [];
  const params = [];
  if (req.query.estado) {
    cond.push('f.estado = ?');
    params.push(req.query.estado);
  }
  if (req.query.propietario_id) {
    cond.push('f.propietario_id = ?');
    params.push(req.query.propietario_id);
  }
  const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
  await responderLista(req, res, SELECT_FACTURA + where + ' ORDER BY f.fecha_emision DESC', params);
}));

// GET /api/facturas/:id  (incluye pagos)
// GET /api/facturas/eliminadas  Registro de cuotas eliminadas (las más recientes primero).
router.get('/eliminadas', ah(async (req, res) => {
  res.json(await db.all('SELECT * FROM cuotas_eliminadas ORDER BY eliminado_en DESC, id DESC LIMIT 200'));
}));

router.get('/:id', ah(async (req, res) => {
  const factura = await db.get(SELECT_FACTURA + ' WHERE f.id = ?', [req.params.id]);
  if (!factura) return res.status(404).json({ error: 'No encontrada' });
  factura.pagos = await db.all('SELECT * FROM pagos WHERE factura_id = ? ORDER BY fecha DESC', [req.params.id]);
  res.json(factura);
}));

// POST /api/facturas
router.post('/', ah(async (req, res) => {
  const { propietario_id, concepto, monto, fecha_emision, fecha_vencimiento, notas } = req.body || {};
  if (!propietario_id || !concepto) {
    return res.status(400).json({ error: 'Propietario y concepto son obligatorios' });
  }
  const info = await db.run(
    `INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, fecha_vencimiento, notas)
     VALUES (?, ?, ?, ?, ?, ?)`,
    // Sin fecha de emisión: la de hoy en RD (no la de UTC, que de noche ya es mañana).
    [propietario_id, concepto, Number(monto) || 0, fecha_emision || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }), fecha_vencimiento || null, notas || null]
  );
  res.status(201).json(await db.get(SELECT_FACTURA + ' WHERE f.id = ?', [info.lastID]));
}));

// POST /api/facturas/generar-mensuales  -> emite una cuota a cada propietario activo
// Body: { concepto, monto, fecha_vencimiento? }. Evita duplicar la misma cuota en el mes.
router.post('/generar-mensuales', ah(async (req, res) => {
  const { concepto, fecha_vencimiento } = req.body || {};
  if (!concepto) return res.status(400).json({ error: 'El concepto es obligatorio' });
  // Fecha de hoy en RD (no en UTC: el último día del mes, después de las
  // 8:00 p. m., la hora UTC ya es del mes siguiente).
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
  const mesActual = hoy.slice(0, 7);

  // El monto de la cuota depende del tipo de propiedad (solar vs edificado).
  const cfg = {};
  for (const f of await db.all("SELECT clave, valor FROM configuracion WHERE clave IN ('cuota_solar','cuota_edificado')")) cfg[f.clave] = f.valor;
  const montoSolar = Number(cfg.cuota_solar) || 0;
  const montoEdificado = Number(cfg.cuota_edificado) || 0;

  const props = await db.all('SELECT id, tipo_propiedad FROM propietarios WHERE activo = 1');
  let creadas = 0, omitidas = 0;
  for (const p of props) {
    // Ya tiene la cuota de este mes (con este nombre u otro: cargada por la
    // oficina, pagada según el Excel…): no se repite.
    const existe = await db.get(
      `SELECT id FROM facturas WHERE propietario_id = ? AND ${SQL.anioMes('fecha_emision')} = ?
         AND (concepto = ? OR ((LOWER(concepto) LIKE '%cuota%' OR LOWER(concepto) LIKE '%mantenimiento%')
           AND LOWER(concepto) NOT LIKE '%extraordinaria%' AND LOWER(concepto) NOT LIKE '%balance%'))`,
      [p.id, mesActual, concepto]
    );
    if (existe) { omitidas += 1; continue; }
    const monto = p.tipo_propiedad === 'solar' ? montoSolar : montoEdificado;
    await db.run(
      `INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, fecha_vencimiento)
       VALUES (?, ?, ?, ?, ?)`,
      [p.id, concepto, monto, hoy, fecha_vencimiento || null]
    );
    creadas += 1;
  }
  res.status(201).json({ creadas, omitidas, total: props.length });
}));

// PUT /api/facturas/:id
router.put('/:id', ah(async (req, res) => {
  const factura = await db.get('SELECT * FROM facturas WHERE id = ?', [req.params.id]);
  if (!factura) return res.status(404).json({ error: 'No encontrada' });
  const { concepto, monto, fecha_emision, fecha_vencimiento, estado, notas } = req.body || {};

  // No se permite condonar: el estado 'anulada' no es válido y no se marca como
  // pagada manualmente (eso lo decide el pago). Solo se aceptan 'pendiente'/'vencida'.
  if (estado === 'anulada') {
    return res.status(403).json({ error: 'No se permite anular (condonar) una cuota.' });
  }
  const estadoFinal = (estado === 'pendiente' || estado === 'vencida') ? estado : factura.estado;

  // El monto no puede quedar por debajo de lo ya pagado (evita saldos negativos / condonación encubierta).
  const pagadoRow = await db.get('SELECT COALESCE(SUM(monto),0) AS pagado FROM pagos WHERE factura_id = ?', [req.params.id]);
  const montoFinal = monto !== undefined ? Number(monto) : Number(factura.monto);
  if (montoFinal < Number(pagadoRow.pagado) - 0.001) {
    return res.status(400).json({ error: 'El monto no puede ser menor a lo ya pagado.' });
  }

  await db.run(
    `UPDATE facturas SET concepto = ?, monto = ?, fecha_emision = ?, fecha_vencimiento = ?, estado = ?, notas = ?
     WHERE id = ?`,
    [
      concepto ?? factura.concepto,
      montoFinal,
      fecha_emision ?? factura.fecha_emision,
      fecha_vencimiento ?? factura.fecha_vencimiento,
      estadoFinal,
      notas ?? factura.notas,
      req.params.id,
    ]
  );
  res.json(await db.get(SELECT_FACTURA + ' WHERE f.id = ?', [req.params.id]));
}));

// DELETE /api/facturas/:id  { motivo }
// Solo cuotas SIN pagos (creadas por error). Con pagos nunca: la base de datos
// se llevaría sus pagos (ON DELETE CASCADE) y se perdería el historial de cobros.
// Como borrar una cuota pendiente equivale a dejar de cobrarla, se exige el motivo
// y queda registrada en cuotas_eliminadas (qué, quién, cuándo y por qué).
router.delete('/:id', ah(async (req, res) => {
  const factura = await db.get(SELECT_FACTURA + ' WHERE f.id = ?', [req.params.id]);
  if (!factura) return res.status(404).json({ error: 'No encontrada' });
  const pagos = await db.get('SELECT COUNT(*) AS n, COALESCE(SUM(monto),0) AS total FROM pagos WHERE factura_id = ?', [factura.id]);
  if (Number(pagos.n) > 0) {
    const total = Number(pagos.total).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return res.status(403).json({
      error: `No se puede eliminar esta cuota: tiene ${pagos.n} ${Number(pagos.n) === 1 ? 'pago registrado' : 'pagos registrados'} (RD$ ${total}). `
        + 'Se conserva para no perder el historial de cobros del propietario.',
    });
  }
  const motivo = String(req.body?.motivo || '').trim();
  if (motivo.length < 5) {
    return res.status(400).json({ error: 'Indica el motivo por el que se elimina la cuota (por ejemplo: «creada por error, duplicada»). Queda registrado.' });
  }
  const prop = factura.propietario_id
    ? await db.get('SELECT carnet FROM propietarios WHERE id = ?', [factura.propietario_id])
    : null;
  await db.run(
    `INSERT INTO cuotas_eliminadas (factura_id, propietario_id, propietario_nombre, carnet, concepto, monto,
       fecha_emision, fecha_vencimiento, motivo, eliminado_por, eliminado_por_nombre)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [factura.id, factura.propietario_id, factura.propietario_nombre || null, prop?.carnet || null, factura.concepto,
      Number(factura.monto), factura.fecha_emision ? isoFecha(factura.fecha_emision) : null,
      factura.fecha_vencimiento ? isoFecha(factura.fecha_vencimiento) : null,
      motivo.slice(0, 500), req.usuario?.id || null, req.usuario?.nombre || null]
  );
  await db.run('DELETE FROM facturas WHERE id = ?', [factura.id]);
  res.json({ ok: true });
}));

// POST /api/facturas/:id/pagos  (registrar un pago y actualizar estado)
router.post('/:id/pagos', ah(async (req, res) => {
  const factura = await db.get('SELECT * FROM facturas WHERE id = ?', [req.params.id]);
  if (!factura) return res.status(404).json({ error: 'Factura no encontrada' });

  const { monto, fecha, metodo, referencia } = req.body || {};
  const montoNum = Number(monto) || 0;
  if (montoNum <= 0) return res.status(400).json({ error: 'El monto debe ser mayor a cero' });

  // Regla: el abono siempre se aplica a la cuota más antigua con saldo.
  const abiertas = await abiertasOrdenadas(factura.propietario_id);
  const masAntigua = abiertas[0];
  if (masAntigua && masAntigua.id !== Number(req.params.id)) {
    return res.status(409).json({
      error: `Primero debe abonarse a la cuota más antigua ("${masAntigua.concepto}").`,
      factura_mas_antigua: masAntigua.id,
    });
  }

  await db.tx(async (q) => {
    await q.run(
      `INSERT INTO pagos (factura_id, monto, fecha, metodo, referencia)
       VALUES (?, ?, COALESCE(?, ${SQL.HOY}), ?, ?)`,
      [req.params.id, montoNum, fecha || null, metodo || 'efectivo', referencia || null]
    );
    const row = await q.get('SELECT COALESCE(SUM(monto), 0) AS total FROM pagos WHERE factura_id = ?', [req.params.id]);
    const nuevoEstado = Number(row.total) >= efectivo(factura) - 0.001 ? 'pagada' : factura.estado === 'vencida' ? 'vencida' : 'pendiente';
    await q.run('UPDATE facturas SET estado = ? WHERE id = ?', [nuevoEstado, req.params.id]);
  });

  res.status(201).json(await db.get(SELECT_FACTURA + ' WHERE f.id = ?', [req.params.id]));
}));

export default router;
