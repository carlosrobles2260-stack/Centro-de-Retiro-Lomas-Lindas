import { Router } from 'express';
import db, { generarCodigo } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { datosCuenta } from '../cuenta.js';
import { invitadosDentro } from '../presencia.js';
import { normalizarPlaca } from '../acceso.js';
import { normalizarDocumento } from '../documento.js';
import { NOMBRE_PENDIENTE, normalizarNombre } from '../datosInvitado.js';

const router = Router();

// Máximo de acompañantes por invitación.
const MAX_ACOMPANANTES = 30;

// GET /api/mi-cuenta  -> portal del residente (propietario o inquilino).
router.get('/', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad' });

  const propietario = await db.get('SELECT id, nombre, propiedad, tipo_propiedad, carnet, documento, telefono, movil, email, direccion, token_cuenta, fotos_propiedad FROM propietarios WHERE id = ?', [propId]);
  if (!propietario) return res.status(404).json({ error: 'Propiedad no encontrada' });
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
  if (esInquilino) { datos.facturas = []; datos.saldo = 0; datos.pagado = 0; datos.pendientes = 0; }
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
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a un propietario' });
  const invitados = await db.all(
    `SELECT id, nombre, documento, telefono, placa_vehiculo, acompanantes, codigo, creado_en, datos_invitado_en, nombre_pendiente
       FROM visitantes
      WHERE propietario_id = ? AND tipo = 'invitado'${deQuien(req).sql}
      ORDER BY id DESC`,
    [propId, ...deQuien(req).params]
  );
  // ¿Cuáles están dentro ahora y con cuántos acompañantes entraron?
  const dentro = await invitadosDentro(invitados.map((i) => Number(i.id)));
  res.json(invitados.map((i) => {
    const d = dentro.get(Number(i.id));
    return { ...i, dentro: !!d, dentro_desde: d?.desde || null, acompanantes_dentro: d ? d.acompanantes : 0 };
  }));
}));

// POST /api/mi-cuenta/invitados -> crea la credencial de acceso de un invitado.
router.post('/invitados', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a un propietario' });
  const { nombre, documento, telefono, placa_vehiculo, notas } = req.body || {};
  // «Invitar por WhatsApp»: el propietario no escribe nada; el invitado pone
  // su nombre (y cédula y placa) al abrir el enlace.
  const porWhatsapp = !!req.body?.por_whatsapp;
  if (!porWhatsapp && (!nombre || !String(nombre).trim())) {
    return res.status(400).json({ error: 'El nombre del invitado es obligatorio.' });
  }
  const doc = normalizarDocumento(documento);
  if (doc.error) return res.status(400).json({ error: doc.error });
  // Personas que vienen con el invitado (sin contarlo a él). Tope razonable.
  const acompanantes = Math.max(0, Math.min(MAX_ACOMPANANTES, Math.trunc(Number(req.body?.acompanantes) || 0)));
  const codigo = generarCodigo();
  const info = await db.run(
    `INSERT INTO visitantes (nombre, documento, telefono, tipo, propietario_id, placa_vehiculo, notas, codigo, inquilino_id, acompanantes, nombre_pendiente)
     VALUES (?, ?, ?, 'invitado', ?, ?, ?, ?, ?, ?, ?)`,
    [porWhatsapp ? NOMBRE_PENDIENTE : String(nombre).trim(), porWhatsapp ? null : doc.valor, porWhatsapp ? null : (telefono || null), propId,
      porWhatsapp ? null : normalizarPlaca(placa_vehiculo), notas || null, codigo, deQuien(req).valor, acompanantes, porWhatsapp ? 1 : 0]
  );
  res.status(201).json({ id: info.lastID, codigo, acompanantes });
}));

// DELETE /api/mi-cuenta/invitados/:id -> el propietario revoca una credencial suya.
router.delete('/invitados/:id', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a un propietario' });
  const info = await db.run(
    "DELETE FROM visitantes WHERE id = ? AND propietario_id = ? AND tipo = 'invitado'" + deQuien(req).sql,
    [req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Invitado no encontrado' });
  res.json({ ok: true });
}));

// PUT /api/mi-cuenta/invitados/:id/nombre -> el propietario corrige el nombre
// de su invitado (p. ej., el invitado lo escribió incompleto: «Wilsin ra»).
// No aplica a invitaciones que aún esperan el nombre del invitado.
async function corregirNombre(req, res, tipo, noEncontrado) {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad' });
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
  ah((req, res) => corregirNombre(req, res, 'invitado', 'Invitado no encontrado')));

// ===== Núcleo familiar: cónyuge e hijos del residente (con credencial de acceso) =====

// GET /api/mi-cuenta/familia -> miembros del núcleo familiar.
router.get('/familia', requiereRol('propietario', 'inquilino'), ah(async (req, res) => {
  const propId = req.usuario?.propietario_id;
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad' });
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
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad' });
  const { nombre, parentesco, documento, telefono } = req.body || {};
  if (!nombre || !String(nombre).trim()) {
    return res.status(400).json({ error: 'El nombre del familiar es obligatorio.' });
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
  if (!propId) return res.status(403).json({ error: 'Esta cuenta no está vinculada a una propiedad' });
  const info = await db.run(
    "DELETE FROM visitantes WHERE id = ? AND propietario_id = ? AND tipo = 'familiar'" + deQuien(req).sql,
    [req.params.id, propId, ...deQuien(req).params]
  );
  if (info.changes === 0) return res.status(404).json({ error: 'Familiar no encontrado' });
  res.json({ ok: true });
}));

// PUT /api/mi-cuenta/familia/:id/nombre -> corregir el nombre de un familiar.
router.put('/familia/:id/nombre', requiereRol('propietario', 'inquilino'),
  ah((req, res) => corregirNombre(req, res, 'familiar', 'Familiar no encontrado')));

export default router;
