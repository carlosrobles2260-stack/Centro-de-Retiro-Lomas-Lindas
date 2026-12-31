import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db, { generarCodigo, client } from '../db.js';
import { ah } from '../async.js';
import { requiereRol, firmarInvitacion, olvidarUsuario } from '../auth.js';

// Nombre de cada rol tal como lo ve la oficina (para los avisos).
const NOMBRE_ROL = {
  administracion: 'Administración / Oficina', presidente: 'Presidencia', directiva: 'Directiva (consulta)',
  supervisor: 'Supervisor de seguridad', seguridad: 'Seguridad', patrullero: 'Patrullero',
  jefe_garita: 'Jefe de garita', inquilino: 'Inquilino', propietario: 'Propietario',
};
import { enlaceDeAcceso } from '../urlPublica.js';
import { etiquetaCorta } from '../relacionTitular.js';
import { guardarImagenBase64 } from '../fotos.js';

import { veFinanzas } from '../permisos.js';
import { revisarEntrada, importarBalance } from '../balanceExcel.js';

// Quien no ve finanzas (p. ej. seguridad) no recibe saldos ni el enlace privado
// del estado de cuenta del propietario.
function sinFinanzas(req, fila) {
  if (veFinanzas(req.usuario?.rol)) return fila;
  const { saldo, token_cuenta, ...resto } = fila;
  return resto;
}

const router = Router();

const nuevoToken = () => generarCodigo() + generarCodigo().slice(3);

const CAMPOS = [
  'nombre', 'propiedad', 'tipo_propiedad', 'carnet',
  'tipo_documento', 'documento', 'fecha_nacimiento', 'nacionalidad',
  'telefono', 'movil', 'email', 'direccion',
  'vive_fuera', 'pais_residencia',
  'representante', 'representante_telefono', 'representante_documento',
  'localizable', 'nic_edesur',
  'activo',
];

// Convierte el texto JSON de fotos en un arreglo para el cliente.
function conFotos(fila) {
  if (!fila) return fila;
  let fotos = [];
  try { fotos = fila.fotos_propiedad ? JSON.parse(fila.fotos_propiedad) : []; } catch { fotos = []; }
  return { ...fila, fotos };
}

// Arma la lista final de fotos: conserva las enviadas en `fotos` (URLs ya guardadas)
// y agrega las nuevas de `fotos_base64` (imágenes en base64).
function resolverFotos(body, actuales = []) {
  const conservar = Array.isArray(body.fotos) ? body.fotos.filter((f) => typeof f === 'string') : actuales;
  const nuevas = Array.isArray(body.fotos_base64) ? body.fotos_base64 : [];
  const guardadas = nuevas.map((b64) => guardarImagenBase64(b64, 'propiedades')).filter(Boolean);
  return [...conservar, ...guardadas];
}

function soloCampos(body) {
  const datos = {};
  for (const c of CAMPOS) if (body[c] !== undefined) datos[c] = body[c];
  return datos;
}

// Listar propietarios.
// - Sin parámetros: devuelve todo (compatibilidad con los menús desplegables).
// - Con ?pagina: devuelve { datos, total, pagina, limite, paginas } y admite
//   ?q para buscar por nombre, propiedad, carnet, documento o correo.
router.get('/', ah(async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const cond = [];
  const params = [];
  if (q) {
    cond.push('(LOWER(p.nombre) LIKE ? OR LOWER(p.propiedad) LIKE ? OR LOWER(p.carnet) LIKE ? OR LOWER(p.documento) LIKE ? OR LOWER(p.email) LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  // Filtro opcional por localizable (?localizable=1 | 0).
  if (req.query.localizable === '1' || req.query.localizable === '0') {
    cond.push('COALESCE(p.localizable, 1) = ?');
    params.push(Number(req.query.localizable));
  }
  // Saldo pendiente del propietario (facturas pendientes/vencidas).
  const SALDO = `(SELECT COALESCE(SUM(f.monto), 0) FROM facturas f WHERE f.propietario_id = p.id AND f.estado IN ('pendiente','vencida'))`;
  // Filtros extra: deuda (con/sin), con teléfono, con correo.
  const finanzas = veFinanzas(req.usuario?.rol);
  if (finanzas && req.query.deuda === 'con') cond.push(`${SALDO} > 0`);
  else if (finanzas && req.query.deuda === 'sin') cond.push(`${SALDO} = 0`);
  if (req.query.con_tel === '1') cond.push("((p.telefono IS NOT NULL AND p.telefono <> '') OR (p.movil IS NOT NULL AND p.movil <> ''))");
  if (req.query.con_correo === '1') cond.push("(p.email IS NOT NULL AND p.email <> '')");
  else if (req.query.con_correo === '0') cond.push("(p.email IS NULL OR TRIM(p.email) = '')");

  const whereSql = cond.length ? `WHERE ${cond.join(' AND ')}` : '';

  // Orden (indexado) por una columna de la lista blanca.
  // Orden por carnet NUMÉRICO, seguro por motor: los carnets no numéricos
  // (p. ej. códigos de práctica "LL-...") quedan al final, sin romper PostgreSQL.
  const CARNET_ORD = client === 'postgres'
    ? "CASE WHEN p.carnet ~ '^[0-9]+$' THEN p.carnet::integer ELSE NULL END"
    : "CASE WHEN p.carnet GLOB '[0-9]*' AND NOT (p.carnet GLOB '*[^0-9]*') THEN CAST(p.carnet AS INTEGER) ELSE NULL END";
  const ORDENES = {
    nombre: 'p.nombre',
    carnet: CARNET_ORD,
    saldo: SALDO,
    cedula: 'p.documento',
  };
  if (!finanzas) delete ORDENES.saldo;
  const col = ORDENES[req.query.orden] || 'p.nombre';
  const dir = req.query.dir === 'desc' ? 'DESC' : 'ASC';
  // Al buscar «23», el carnet 23 (o la cédula exacta) sale primero; antes
  // quedaba perdido entre 123, 230, 231… ordenados por nombre.
  const exacto = q ? 'CASE WHEN LOWER(TRIM(p.carnet)) = ? OR LOWER(TRIM(p.documento)) = ? THEN 0 ELSE 1 END, ' : '';
  const paramsOrden = q ? [q, q] : [];
  const orderSql = req.query.orden === 'nombre' || !ORDENES[req.query.orden]
    ? `ORDER BY ${exacto}p.nombre ${dir}`
    : `ORDER BY ${exacto}${col} ${dir} NULLS LAST, p.nombre ASC`;

  const selectBase = `
    SELECT p.*, ${SALDO} AS saldo,
           (SELECT email FROM usuarios u WHERE u.propietario_id = p.id AND u.rol = 'propietario' AND u.activo = 1
               AND (u.relacion_titular = 'titular' OR u.relacion_titular IS NULL)
             ORDER BY CASE WHEN u.relacion_titular = 'titular' THEN 0 ELSE 1 END, u.id LIMIT 1) AS acceso_email,
           (SELECT COUNT(*) FROM usuarios u WHERE u.propietario_id = p.id AND u.rol IN ('propietario', 'inquilino') AND u.activo = 1) AS cuentas_acceso,
           -- De esas cuentas, las que ya crearon su contraseña (entran a la app).
           (SELECT COUNT(*) FROM usuarios u WHERE u.propietario_id = p.id AND u.rol IN ('propietario', 'inquilino') AND u.activo = 1 AND u.debe_cambiar = 0) AS cuentas_usando
    FROM propietarios p ${whereSql} ${orderSql}`;

  if (req.query.pagina !== undefined) {
    const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
    const limite = Math.min(100, Math.max(1, parseInt(req.query.limite, 10) || 20));
    const offset = (pagina - 1) * limite;
    const totalRow = await db.get(`SELECT COUNT(*) AS n FROM propietarios p ${whereSql}`, params);
    const total = Number(totalRow?.n || 0);
    const filas = await db.all(`${selectBase} LIMIT ? OFFSET ?`, [...params, ...paramsOrden, limite, offset]);
    return res.json({
      datos: filas.map((f) => sinFinanzas(req, conFotos(f))),
      total, pagina, limite,
      paginas: Math.max(1, Math.ceil(total / limite)),
    });
  }

  const filas = await db.all(selectBase, [...params, ...paramsOrden]);
  res.json(filas.map((f) => sinFinanzas(req, conFotos(f))));
}));

// ===== Evitar fichas duplicadas (9-dic-2026, pedido de Carlos) =====
// Al crear una ficha se avisa si ya hay otra con el mismo carnet, la misma
// cédula o un nombre muy parecido. El carnet repetido no se deja guardar; la
// cédula y el nombre solo avisan (una persona puede tener dos propiedades).
const normalizarNombre = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
const soloDigitos = (s) => String(s || '').replace(/\D/g, '');
const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'van', 'da', 'di']);

async function fichasParecidas({ nombre, carnet, documento, excluir }) {
  const fichas = await db.all('SELECT id, nombre, carnet, propiedad, documento, activo FROM propietarios');
  const c = String(carnet || '').trim().toLowerCase();
  const d = soloDigitos(documento);
  const palabras = normalizarNombre(nombre).split(' ').filter((w) => w.length >= 3 && !PALABRAS_VACIAS.has(w));
  const out = [];
  for (const f of fichas) {
    if (excluir && Number(f.id) === Number(excluir)) continue;
    let motivo = null;
    if (c && String(f.carnet || '').trim().toLowerCase() === c) motivo = 'carnet';
    else if (d.length >= 6 && soloDigitos(f.documento) === d) motivo = 'cedula';
    else if (palabras.length >= 2) {
      const suyas = new Set(normalizarNombre(f.nombre).split(' '));
      if (palabras.every((w) => suyas.has(w))) motivo = 'nombre';
    }
    if (motivo) out.push({ id: f.id, nombre: f.nombre, carnet: f.carnet, propiedad: f.propiedad, activo: f.activo, motivo });
  }
  const peso = { carnet: 0, cedula: 1, nombre: 2 };
  return out.sort((a, b) => peso[a.motivo] - peso[b.motivo]).slice(0, 5);
}

const QUE_HACER = 'Si es la misma propiedad, no la crees otra vez: búscala en la lista y edítala. '
  + 'Para darle acceso a otra persona en esa propiedad (copropietario, familiar), ve a Usuarios → «+ Nuevo» y búscala por el carnet.';

function errorNombre(nombre) {
  if (/^[\d\s.,#-]+$/.test(String(nombre || '').trim())) {
    return 'El nombre no puede ser solo números. Si es el carnet, escríbelo en «Número de carnet» y pon aquí el nombre del dueño.';
  }
  return null;
}

// GET /propietarios/parecidos?nombre=&carnet=&documento=&excluir=  (para el aviso del formulario)
router.get('/parecidos', ah(async (req, res) => {
  res.json(await fichasParecidas({
    nombre: String(req.query.nombre || '').slice(0, 120),
    carnet: String(req.query.carnet || '').slice(0, 40),
    documento: String(req.query.documento || '').slice(0, 40),
    excluir: req.query.excluir,
  }));
}));

// Obtener uno
router.get('/:id', ah(async (req, res) => {
  const fila = await db.get('SELECT * FROM propietarios WHERE id = ?', [req.params.id]);
  if (!fila) return res.status(404).json({ error: 'No encontrado' });
  res.json(sinFinanzas(req, conFotos(fila)));
}));

// Crear
router.post('/', ah(async (req, res) => {
  const datos = soloCampos(req.body);
  if (!datos.nombre) return res.status(400).json({ error: 'El nombre es obligatorio' });
  const malNombre = errorNombre(datos.nombre);
  if (malNombre) return res.status(400).json({ error: malNombre });
  if (String(datos.carnet || '').trim()) {
    const otra = (await fichasParecidas({ carnet: datos.carnet })).find((f) => f.motivo === 'carnet');
    if (otra) return res.status(409).json({ error: `El carnet ${String(datos.carnet).trim()} ya es de ${otra.nombre}. ${QUE_HACER} Si el carnet está mal escrito, corrígelo.` });
  }
  if (!['solar', 'edificado'].includes(datos.tipo_propiedad)) {
    return res.status(400).json({ error: 'Debes indicar si la propiedad es solar o edificado' });
  }
  datos.fotos_propiedad = JSON.stringify(resolverFotos(req.body, []));
  datos.token_cuenta = nuevoToken(); // enlace privado del estado de cuenta

  const columnas = Object.keys(datos);
  const marcadores = columnas.map(() => '?').join(', ');
  const info = await db.run(
    `INSERT INTO propietarios (${columnas.join(', ')}) VALUES (${marcadores})`,
    columnas.map((c) => datos[c])
  );
  res.status(201).json(conFotos(await db.get('SELECT * FROM propietarios WHERE id = ?', [info.lastID])));
}));

// Actualizar
router.put('/:id', ah(async (req, res) => {
  const actual = await db.get('SELECT * FROM propietarios WHERE id = ?', [req.params.id]);
  if (!actual) return res.status(404).json({ error: 'No encontrado' });

  const datos = soloCampos(req.body);
  if (datos.nombre !== undefined) {
    const malNombre = errorNombre(datos.nombre);
    if (malNombre) return res.status(400).json({ error: malNombre });
  }
  // Cambiar el carnet a uno que ya tiene otra ficha: no se permite.
  const carnetNuevo = String(datos.carnet ?? '').trim();
  if (datos.carnet !== undefined && carnetNuevo && carnetNuevo.toLowerCase() !== String(actual.carnet || '').trim().toLowerCase()) {
    const otra = (await fichasParecidas({ carnet: carnetNuevo, excluir: actual.id })).find((f) => f.motivo === 'carnet');
    if (otra) return res.status(409).json({ error: `El carnet ${carnetNuevo} ya es de ${otra.nombre}. Revisa el número: cada propiedad tiene su propio carnet.` });
  }
  let actuales = [];
  try { actuales = actual.fotos_propiedad ? JSON.parse(actual.fotos_propiedad) : []; } catch { actuales = []; }
  datos.fotos_propiedad = JSON.stringify(resolverFotos(req.body, actuales));

  // Si cambian el correo o el celular, hay que volver a confirmarlos antes de
  // enviarle su acceso (ver routes/envioAccesos.js).
  const cambio = (c) => datos[c] !== undefined && String(datos[c] ?? '').trim() !== String(actual[c] ?? '').trim();
  if (actual.contacto_verificado_en && ['email', 'movil', 'telefono'].some(cambio)) {
    datos.contacto_verificado_en = null;
    datos.contacto_verificado_por = null;
  }

  const columnas = Object.keys(datos);
  if (columnas.length === 0) return res.status(400).json({ error: 'No se enviaron datos válidos' });
  const asignaciones = columnas.map((c) => `${c} = ?`).join(', ');
  await db.run(`UPDATE propietarios SET ${asignaciones} WHERE id = ?`, [...columnas.map((c) => datos[c]), req.params.id]);
  res.json(conFotos(await db.get('SELECT * FROM propietarios WHERE id = ?', [req.params.id])));
}));

// Datos que impiden borrar una ficha. Al borrarla, la base de datos se lleva
// en cascada sus facturas (y los pagos de esas facturas) y sus empleados, y deja
// sin dueño visitas, visitantes e incidentes. Por eso solo se borra una ficha
// vacía (creada por error); para quien deja de ser propietario está «activo».
const LIGADOS_A_FICHA = [
  ['usuarios', 'cuenta de acceso al portal', 'cuentas de acceso al portal'],
  ['facturas', 'factura (con sus pagos)', 'facturas (con sus pagos)'],
  ['empleados_propietario', 'empleado registrado', 'empleados registrados'],
  ['votantes', 'registro en el padrón de votación', 'registros en el padrón de votación'],
  ['visitantes', 'visitante autorizado', 'visitantes autorizados'],
  ['visitas', 'visita registrada', 'visitas registradas'],
  ['incidentes', 'incidente', 'incidentes'],
  ['accesos_empleado', 'entrada de empleado', 'entradas de empleados'],
  ['calificaciones_servicio', 'calificación de servicio', 'calificaciones de servicio'],
];

async function datosDeLaFicha(id) {
  const res = [];
  for (const [tabla, uno, varios] of LIGADOS_A_FICHA) {
    try {
      const { n } = await db.get(`SELECT COUNT(*) AS n FROM ${tabla} WHERE propietario_id = ?`, [id]);
      if (Number(n) > 0) res.push(`${n} ${Number(n) === 1 ? uno : varios}`);
    } catch { /* tabla o columna aún no creada en esta base */ }
  }
  return res;
}

// Eliminar (solo fichas sin datos: creadas por error).
router.delete('/:id', ah(async (req, res) => {
  const prop = await db.get('SELECT id, nombre FROM propietarios WHERE id = ?', [req.params.id]);
  if (!prop) return res.status(404).json({ error: 'No encontrado' });
  const ligados = await datosDeLaFicha(prop.id);
  if (ligados.length) {
    return res.status(409).json({
      error: `No se puede eliminar la ficha de ${prop.nombre}: tiene ${ligados.join(', ')}. `
        + 'Eliminar solo sirve para fichas creadas por error y sin datos. '
        + 'Si ya no es propietario, desmarca «Propietario activo» y guarda: así se conserva su historial.',
      ligados,
    });
  }
  const info = await db.run('DELETE FROM propietarios WHERE id = ?', [prop.id]);
  if (info.changes === 0) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
}));

// Crear o restablecer el acceso con contraseña del propietario (admin/administración).
router.post('/:id/acceso', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const prop = await db.get('SELECT * FROM propietarios WHERE id = ?', [req.params.id]);
  if (!prop) return res.status(404).json({ error: 'Propietario no encontrado' });

  // Solo la cuenta del TITULAR (o una vieja sin relación indicada): nunca se
  // pisa la del cónyuge, un hijo o un apoderado ligados a la misma ficha.
  const existente = await db.get(
    `SELECT * FROM usuarios WHERE propietario_id = ? AND rol = 'propietario'
       AND (relacion_titular = 'titular' OR relacion_titular IS NULL)
     ORDER BY CASE WHEN relacion_titular = 'titular' THEN 0 ELSE 1 END, id LIMIT 1`,
    [prop.id],
  );
  // Si la ficha no tiene correo pero ya hay cuenta, se restablece con el de la cuenta.
  const email = String(req.body?.email || prop.email || existente?.email || '').trim().toLowerCase();
  if (!email) return res.status(400).json({ error: 'Esta ficha no tiene correo. Escribe el correo del dueño cuando te lo pida (o ponlo en «Editar») y vuelve a tocar «Acceso».' });

  const password = 'LL' + Math.random().toString(36).slice(2, 8); // contraseña temporal
  const hash = bcrypt.hashSync(password, 10);

  if (existente) {
    const dup = await db.get('SELECT id, rol, activo FROM usuarios WHERE email = ? AND id <> ?', [email, existente.id]);
    if (dup) {
      return res.status(409).json({
        error: `El correo ${email} ya lo usa otra cuenta${dup.activo ? '' : ' desactivada'} (rol: ${dup.rol}). `
          + 'Para enviarle el acceso, ve a «Usuarios», búscalo por ese correo'
          + (dup.activo ? '' : ', actívalo con «Editar» (Activo = 1)') + ' y usa «🔗 Enlace de acceso».',
      });
    }
    // Clave temporal: al entrar, el propietario debe crear la suya.
    await db.run("UPDATE usuarios SET nombre = ?, email = ?, password = ?, activo = 1, debe_cambiar = 1, relacion_titular = 'titular' WHERE id = ?", [prop.nombre, email, hash, existente.id]);
  } else {
    const dup = await db.get('SELECT id, nombre, rol, activo, propietario_id, relacion_titular FROM usuarios WHERE email = ?', [email]);
    // Ese correo es de otra persona con acceso a ESTA propiedad (cónyuge,
    // hijo…): nunca se convierte en la cuenta del titular.
    if (dup && dup.rol === 'propietario' && Number(dup.propietario_id) === Number(prop.id)) {
      return res.status(409).json({
        error: `Ese correo es de la cuenta de ${dup.nombre} en esta misma propiedad. `
          + 'El dueño necesita su propio correo: escribe otro. Para ver quién entra con esta propiedad, abre «Editar».',
      });
    }
    // Cuenta vieja con ese correo y otro rol (p. ej. un miembro de la Directiva
    // que tenía cuenta de oficina): el admin puede convertirla aquí mismo en
    // cuenta de propietario de esta ficha. Nunca una cuenta admin ni la propia.
    const convertible = dup && req.usuario?.rol === 'admin' && dup.rol !== 'admin' && Number(dup.id) !== Number(req.usuario?.id);
    if (dup && !(convertible && req.body?.convertir === true)) {
      const nombreRol = NOMBRE_ROL[dup.rol] || dup.rol;
      return res.status(409).json({
        codigo: 'correo_en_otra_cuenta',
        puede_convertir: !!convertible,
        rol: dup.rol,
        error: `El correo ${email} ya tiene una cuenta${dup.activo ? '' : ' desactivada'} con el rol «${nombreRol}», que no está ligada a esta ficha.`
          + (convertible ? '' : ' Pídele al administrador que la convierta en cuenta de propietario.'),
      });
    }
    if (dup) {
      await db.run(
        "UPDATE usuarios SET nombre = ?, rol = 'propietario', propietario_id = ?, password = ?, activo = 1, debe_cambiar = 1, relacion_titular = 'titular' WHERE id = ?",
        [prop.nombre, prop.id, hash, dup.id],
      );
      olvidarUsuario(dup.id); // el cambio de rol se aplica de inmediato
    } else {
      await db.run("INSERT INTO usuarios (nombre, email, password, rol, propietario_id, debe_cambiar, relacion_titular) VALUES (?, ?, ?, 'propietario', ?, 1, 'titular')", [prop.nombre, email, hash, prop.id]);
    }
  }
  // Si la ficha no tenía correo y la oficina lo escribió al crear el acceso,
  // se guarda también en la ficha.
  if (!String(prop.email || '').trim() && req.body?.email) {
    await db.run('UPDATE propietarios SET email = ? WHERE id = ?', [email, prop.id]);
  }

  // Enlace de primer acceso: el propietario lo abre, crea su contraseña y entra
  // sin escribir la clave temporal (que queda como plan B).
  const cuenta = await db.get("SELECT id, password FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' AND email = ? LIMIT 1", [prop.id, email]);
  const enlace = enlaceDeAcceso(req, firmarInvitacion(cuenta));
  res.json({ ok: true, email, password, enlace });
}));

// Cuentas con acceso a esta propiedad (propietario e inquilino) y su relación
// con el titular. Las ve quien administra propietarios.
// POST /api/propietarios/importar-balance  { fecha, filas: [{ carnet, balance, tipo, ultimo_mes, recibo }], aplicar }
// Balance de la oficina desde su Excel (la pantalla lo lee en el navegador).
// Sin «aplicar»: vista previa de lo que cambiaría. Ver balanceExcel.js.
router.post('/importar-balance', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const e = revisarEntrada(req.body);
  if (e.error) return res.status(400).json({ error: e.error });
  res.json(await importarBalance({ fecha: e.fecha, filas: e.filas, aplicar: req.body?.aplicar === true, usuario: req.usuario }));
}));

router.get('/:id/cuentas', requiereRol('admin', 'administracion', 'presidente'), ah(async (req, res) => {
  const cuentas = await db.all(
    `SELECT id, nombre, email, rol, activo, debe_cambiar, relacion_titular, creado_en
       FROM usuarios WHERE propietario_id = ? AND rol IN ('propietario', 'inquilino')
      ORDER BY activo DESC, CASE WHEN relacion_titular = 'titular' THEN 0 ELSE 1 END, nombre`,
    [req.params.id],
  );
  res.json(cuentas.map((c) => ({
    ...c,
    relacion: c.rol === 'inquilino' ? 'Inquilino' : etiquetaCorta(c.relacion_titular),
  })));
}));

// Quitar el acceso de una cuenta a esta propiedad: se desactiva (no se borra,
// para conservar su historial) y se cierran sus sesiones abiertas.
router.post('/:id/cuentas/:usuarioId/quitar', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const u = await db.get(
    "SELECT id, nombre FROM usuarios WHERE id = ? AND propietario_id = ? AND rol IN ('propietario', 'inquilino')",
    [req.params.usuarioId, req.params.id],
  );
  if (!u) return res.status(404).json({ error: 'Esa cuenta ya no está ligada a esta propiedad. Cierra y vuelve a abrir la ficha para ver la lista al día.' });
  await db.run('UPDATE usuarios SET activo = 0 WHERE id = ?', [u.id]);
  olvidarUsuario(u.id); // deja de entrar de inmediato
  res.json({ ok: true, mensaje: `Listo: ${u.nombre} ya no puede entrar. Si fue un error, en «Usuarios» edita su cuenta y ponla Activa otra vez.` });
}));

// Regenerar el enlace privado del estado de cuenta (invalida el anterior).
router.post('/:id/regenerar-enlace', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const prop = await db.get('SELECT id FROM propietarios WHERE id = ?', [req.params.id]);
  if (!prop) return res.status(404).json({ error: 'Propietario no encontrado' });
  const token = nuevoToken();
  await db.run('UPDATE propietarios SET token_cuenta = ? WHERE id = ?', [token, prop.id]);
  res.json({ token_cuenta: token });
}));

// Visitantes asociados a un propietario
router.get('/:id/visitantes', ah(async (req, res) => {
  const visitantes = await db.all(
    'SELECT * FROM visitantes WHERE propietario_id = ? ORDER BY nombre',
    [req.params.id]
  );
  res.json(visitantes);
}));

// Estado de cuenta de un propietario (facturas y saldo)
router.get('/:id/cuenta', ah(async (req, res) => {
  if (!veFinanzas(req.usuario?.rol)) return res.status(403).json({ error: 'No tienes permiso para ver el estado de cuenta' });
  const facturas = await db.all(
    'SELECT * FROM facturas WHERE propietario_id = ? ORDER BY fecha_emision DESC',
    [req.params.id]
  );
  const saldo = facturas
    .filter((f) => f.estado === 'pendiente' || f.estado === 'vencida')
    .reduce((acc, f) => acc + Number(f.monto), 0);
  res.json({ facturas, saldo });
}));

export default router;
