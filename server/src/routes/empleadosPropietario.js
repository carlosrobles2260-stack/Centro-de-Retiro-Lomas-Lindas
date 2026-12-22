import { Router } from 'express';
import db, { generarCodigo, SQL, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { crearCrud } from '../crud.js';
import { abrirBarreraPara } from '../acceso.js';
import { guardarImagenBase64 } from '../fotos.js';
import { requiereRol } from '../auth.js';
import { permite, puede } from '../permisos.js';
import { revisarTrabajador, revisarDependiente, tieneDocumento, adultoSinDocumento, bloqueoActivo, BLOQUEO_DESDE, bloqueoTrabajador, bloqueoDependientes } from '../documentoTrabajador.js';
import { normalizarDocumento } from '../documento.js';

// Solo el personal del portón y la oficina usan el escáner de empleados.
// (Antes bastaba con tener sesión: un propietario podía registrar un acceso
// y ABRIR EL BRAZO a distancia, y ver/editar los empleados de todos.)
const PORTON = requiereRol('seguridad', 'supervisor', 'jefe_garita', 'administracion');

const router = Router();

const SELECT_EMP = `
  SELECT e.*, p.nombre AS propietario_nombre, p.propiedad, p.carnet AS propietario_carnet,
         (SELECT COUNT(*) FROM dependientes_empleado d WHERE d.empleado_id = e.id AND d.activo = 1) AS dependientes_activos
  FROM empleados_propietario e
  LEFT JOIN propietarios p ON p.id = e.propietario_id
`;

// Sugiere el siguiente movimiento según el último acceso de hoy del empleado.
async function sugerirTipo(empleadoId) {
  const hoy = hoyRD();
  const ultimo = await db.get(
    `SELECT tipo FROM accesos_empleado WHERE empleado_id = ? AND ${SQL.diaRD('fecha_hora')} = ? ORDER BY fecha_hora DESC, id DESC LIMIT 1`,
    [empleadoId, hoy]
  );
  return ultimo?.tipo === 'entrada' ? 'salida' : 'entrada';
}

// ===== Resolver una credencial de empleado por su código (para el escáner) =====
// (Debe ir antes del CRUD para no chocar con GET /:id.)
// Dependientes activos del empleado (hijos u otros que pueden entrar con él).
// `sin_documento` avisa al guardia si es un adulto sin cédula registrada
// (sin mandarle el número).
export async function dependientesDe(empleadoId) {
  const filas = await db.all(
    'SELECT id, nombre, parentesco, fecha_nacimiento, foto, documento FROM dependientes_empleado WHERE empleado_id = ? AND activo = 1 ORDER BY nombre',
    [empleadoId]
  );
  return filas.map(({ documento, ...d }) => ({ ...d, sin_documento: adultoSinDocumento({ documento, fecha_nacimiento: d.fecha_nacimiento }) }));
}

router.get('/codigo/:codigo', PORTON, ah(async (req, res) => {
  const e = await db.get(SELECT_EMP + ' WHERE e.codigo = ?', [req.params.codigo]);
  if (!e) return res.status(404).json({ error: 'Credencial de empleado no encontrada' });
  const { documento, ...resto } = e;
  res.json({ ...resto, sin_documento: !tieneDocumento(documento), bloqueo_documento: bloqueoActivo(), bloqueo_desde: BLOQUEO_DESDE,
    sugerido: await sugerirTipo(e.id), dependientes: await dependientesDe(e.id) });
}));

// La garita anota en el momento la cédula o el pasaporte que trae el
// trabajador (o su dependiente) cuando su ficha no lo tiene. Solo completa lo
// que falta: un documento ya anotado lo cambia la oficina.
async function anotarDocumento(req, res, tabla, id) {
  const fila = await db.get(`SELECT id, documento FROM ${tabla} WHERE id = ?`, [id]);
  if (!fila) return res.status(404).json({ error: 'No se encontró la ficha. Cierra y vuelve a escanear la credencial.' });
  if (tieneDocumento(fila.documento)) return res.status(409).json({ error: 'Ya tiene un documento anotado. Si está mal, pide a la oficina que lo corrija en «Empleados de propietarios».' });
  const r = normalizarDocumento(req.body?.documento, { pasaporte: !!req.body?.pasaporte });
  if (r.error) return res.status(400).json({ error: r.error });
  if (!r.valor) return res.status(400).json({ error: 'Escribe la cédula o el pasaporte tal como sale en el documento.' });
  await db.run(`UPDATE ${tabla} SET documento = ? WHERE id = ?`, [r.valor, id]);
  res.json({ ok: true, aviso: r.verificador_ok ? null : 'El último dígito de la cédula no cuadra: revisa que esté bien copiada. Si está bien, avisa a la oficina.' });
}
router.post('/:id/documento', PORTON, ah((req, res) => anotarDocumento(req, res, 'empleados_propietario', req.params.id)));
router.post('/dependientes/:did/documento', PORTON, ah((req, res) => anotarDocumento(req, res, 'dependientes_empleado', req.params.did)));

// ===== Dependientes del empleado =====
// Los consulta el personal del portón y la oficina; los edita quien puede
// escribir en «Empleados de propietarios» (la oficina).
const editaEmpleados = (req, res, next) => (puede(req.usuario?.rol, 'empleados_propietario', 'escribir')
  ? next() : res.status(403).json({ error: 'No tienes permiso para esta acción' }));
const CAMPOS_DEP = ['nombre', 'parentesco', 'fecha_nacimiento', 'documento', 'activo'];
function datosDependiente(body) {
  const d = {};
  for (const c of CAMPOS_DEP) if (body?.[c] !== undefined) d[c] = body[c] === '' ? null : body[c];
  if (body?.foto_base64) {
    const ruta = guardarImagenBase64(body.foto_base64, 'empleados-propietario');
    if (!ruta) return { error: 'La foto no es válida (solo imagen, máx. 6 MB).' };
    d.foto = ruta;
  }
  return { d };
}

router.get('/:id/dependientes', PORTON, ah(async (req, res) => {
  res.json(await db.all('SELECT * FROM dependientes_empleado WHERE empleado_id = ? ORDER BY activo DESC, nombre', [req.params.id]));
}));

router.post('/:id/dependientes', editaEmpleados, ah(async (req, res) => {
  const emp = await db.get('SELECT id FROM empleados_propietario WHERE id = ?', [req.params.id]);
  if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });
  const { d, error } = datosDependiente(req.body);
  if (error) return res.status(400).json({ error });
  if (!d.nombre || !String(d.nombre).trim()) return res.status(400).json({ error: 'El nombre del dependiente es obligatorio.' });
  const falta = revisarDependiente(d);
  if (falta) return res.status(400).json({ error: falta });
  const cols = ['empleado_id', ...Object.keys(d)];
  const info = await db.run(
    `INSERT INTO dependientes_empleado (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
    [emp.id, ...Object.values(d)]
  );
  res.status(201).json(await db.get('SELECT * FROM dependientes_empleado WHERE id = ?', [info.lastID]));
}));

router.put('/dependientes/:did', editaEmpleados, ah(async (req, res) => {
  const { d, error } = datosDependiente(req.body);
  if (error) return res.status(400).json({ error });
  const cols = Object.keys(d);
  if (!cols.length) return res.status(400).json({ error: 'No se enviaron datos.' });
  const actual = await db.get('SELECT * FROM dependientes_empleado WHERE id = ?', [req.params.did]);
  if (!actual) return res.status(404).json({ error: 'Dependiente no encontrado' });
  const falta = revisarDependiente(d, actual);
  if (falta) return res.status(400).json({ error: falta });
  const info = await db.run(`UPDATE dependientes_empleado SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
    [...Object.values(d), req.params.did]);
  if (!info.changes) return res.status(404).json({ error: 'Dependiente no encontrado' });
  res.json(await db.get('SELECT * FROM dependientes_empleado WHERE id = ?', [req.params.did]));
}));

router.delete('/dependientes/:did', editaEmpleados, ah(async (req, res) => {
  const info = await db.run('DELETE FROM dependientes_empleado WHERE id = ?', [req.params.did]);
  if (!info.changes) return res.status(404).json({ error: 'Dependiente no encontrado' });
  res.json({ ok: true });
}));

// ===== Registrar un acceso (entrada/salida) de un empleado del propietario =====
router.post('/acceso', PORTON, ah(async (req, res) => {
  const { codigo, empleado_id, tipo, acompanantes } = req.body || {};
  const e = codigo
    ? await db.get(SELECT_EMP + ' WHERE e.codigo = ?', [codigo])
    : await db.get(SELECT_EMP + ' WHERE e.id = ?', [empleado_id]);
  if (!e) return res.status(404).json({ error: 'Empleado no encontrado' });
  if (!e.activo) return res.status(403).json({ error: 'Este empleado está inactivo' });

  const mov = tipo === 'salida' ? 'salida' : 'entrada';
  // Sin cédula ni pasaporte no se entra desde la fecha del bloqueo (la salida, siempre).
  if (mov === 'entrada' && bloqueoActivo() && !tieneDocumento(e.documento)) {
    return res.status(403).json({ error: bloqueoTrabajador(e.nombre, 'Si trae su cédula o pasaporte, anótalo arriba y vuelve a tocar «Entrada».') });
  }
  // Dependientes que lo acompañan: solo los suyos y activos; se guardan los nombres.
  let conQuien = null;
  if (Array.isArray(acompanantes) && acompanantes.length) {
    const suyos = await dependientesDe(e.id);
    const ids = new Set(acompanantes.map(Number));
    const vienen = suyos.filter((d) => ids.has(d.id));
    const sinDoc = vienen.filter((d) => d.sin_documento).map((d) => d.nombre);
    if (mov === 'entrada' && bloqueoActivo() && sinDoc.length) {
      return res.status(403).json({ error: bloqueoDependientes(sinDoc, e.nombre) });
    }
    const nombres = vienen.map((d) => d.nombre);
    if (nombres.length) conQuien = nombres.join(', ');
  }
  await db.run(
    `INSERT INTO accesos_empleado (empleado_id, propietario_id, tipo, registrado_por, acompanantes)
     VALUES (?, ?, ?, ?, ?)`,
    [e.id, e.propietario_id ?? null, mov, req.usuario?.id ?? null, conQuien]
  );
  // Envía la señal para abrir el brazo del portón (best-effort).
  const barrera = await abrirBarreraPara(mov);
  res.status(201).json({
    ok: true, tipo: mov, barrera,
    empleado: { id: e.id, nombre: e.nombre, puesto: e.puesto, propietario_nombre: e.propietario_nombre, propiedad: e.propiedad },
  });
}));

// ===== Bitácora de accesos (recientes o por día) =====
router.get('/accesos', PORTON, ah(async (req, res) => {
  const base = `
    SELECT a.*, e.nombre AS empleado_nombre, e.puesto, p.nombre AS propietario_nombre, ${SQL.conAlias('u')} AS registrado_por_nombre
    FROM accesos_empleado a
    JOIN empleados_propietario e ON e.id = a.empleado_id
    LEFT JOIN propietarios p ON p.id = a.propietario_id
    LEFT JOIN usuarios u ON u.id = a.registrado_por
  `;
  if (req.query.fecha) {
    return res.json(await db.all(base + ` WHERE ${SQL.diaRD('a.fecha_hora')} = ? ORDER BY a.fecha_hora DESC`, [req.query.fecha]));
  }
  res.json(await db.all(base + ' ORDER BY a.fecha_hora DESC LIMIT 100'));
}));

// El registro (lista, alta, edición, baja) sigue los permisos del módulo.
router.use(permite('empleados_propietario'));

// Foto del empleado: llega como imagen en base64 y se guarda en /uploads.
router.use((req, res, next) => {
  if (!['POST', 'PUT'].includes(req.method) || !req.body?.foto_base64) return next();
  const ruta = guardarImagenBase64(req.body.foto_base64, 'empleados-propietario');
  if (!ruta) return res.status(400).json({ error: 'La foto no es válida (solo imagen, máx. 6 MB).' });
  req.body.foto = ruta;
  next();
});

// Cédula o pasaporte obligatorio del trabajador (ver documentoTrabajador.js).
router.post('/', (req, res, next) => {
  const falta = revisarTrabajador(req.body);
  return falta ? res.status(400).json({ error: falta }) : next();
});
router.put('/:id', ah(async (req, res, next) => {
  const actual = await db.get('SELECT documento FROM empleados_propietario WHERE id = ?', [req.params.id]);
  const falta = actual && revisarTrabajador(req.body, actual);
  return falta ? res.status(400).json({ error: falta }) : next();
}));

// Núcleo familiar (dependientes activos) de todos los trabajadores, para el
// Excel de la lista. Va antes del CRUD para que no lo tome como «/:id».
router.get('/nucleo-familiar', ah(async (req, res) => {
  res.json(await db.all(
    `SELECT d.id, d.empleado_id, d.nombre, d.parentesco, d.fecha_nacimiento, d.documento
     FROM dependientes_empleado d WHERE d.activo = 1 ORDER BY d.empleado_id, d.nombre`
  ));
}));

crearCrud(router, {
  tabla: 'empleados_propietario',
  campos: ['propietario_id', 'nombre', 'puesto', 'carnet', 'documento', 'telefono', 'activo', 'foto'],
  orden: 'nombre',
  // Al crear, genera el código de la credencial de acceso.
  alCrear: (datos) => { datos.codigo = generarCodigo(); },
  listSql: (req) => {
    if (req.query.propietario_id) {
      return { sql: SELECT_EMP + ' WHERE e.propietario_id = ? ORDER BY e.nombre', params: [req.query.propietario_id] };
    }
    return { sql: SELECT_EMP + ' ORDER BY p.nombre, e.nombre', params: [] };
  },
});

export default router;
