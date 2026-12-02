import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { crearCrud } from '../crud.js';
import { calcularPrestaciones } from '../prestaciones.js';
import { puede } from '../permisos.js';

const router = Router();

// Quien no puede ver la nómina (p. ej. seguridad, que usa la lista de
// empleados en sus formularios) recibe solo los datos básicos: sin salario,
// cédula, cuenta bancaria, NSS ni datos personales; y sin prestaciones.
const BASICOS = ['id', 'nombre', 'alias', 'puesto', 'departamento', 'telefono', 'activo'];
const recortar = (e) => (e && typeof e === 'object'
  ? Object.fromEntries(BASICOS.filter((k) => k in e).map((k) => [k, e[k]])) : e);
router.use((req, res, next) => {
  if (puede(req.usuario?.rol, 'nomina', 'leer')) return next();
  if (/\/prestaciones\/?$/.test(req.path)) return res.status(403).json({ error: 'No tienes permiso para ver prestaciones' });
  if (req.method === 'GET' && !/\/turnos\/?$/.test(req.path)) {
    const json = res.json.bind(res);
    res.json = (d) => json(Array.isArray(d) ? d.map(recortar)
      : (d && Array.isArray(d.datos)) ? { ...d, datos: d.datos.map(recortar)
      } : (d && d.id != null ? recortar(d) : d));
  }
  next();
});

// Empleado vinculado al usuario que inició sesión (para que el guardia o el
// patrullero salga ya elegido al registrar una ronda). null si no hay vínculo.
router.get('/yo', ah(async (req, res) => {
  const e = await db.get('SELECT id, nombre, puesto FROM empleados WHERE usuario_id = ? AND activo = 1', [req.usuario?.id]);
  res.json(e || null);
}));

// Usuarios del personal que se pueden vincular a un empleado (solo quien
// edita empleados). Excluye propietarios e inquilinos.
router.get('/usuarios-vinculables', ah(async (req, res) => {
  if (!puede(req.usuario?.rol, 'empleados', 'escribir')) return res.status(403).json({ error: 'No tienes permiso' });
  const filas = await db.all(
    `SELECT id, nombre, alias, email, rol FROM usuarios
      WHERE activo = 1 AND rol NOT IN ('propietario', 'inquilino') ORDER BY nombre`
  );
  res.json(filas.map((u) => ({ id: u.id, etiqueta: `${u.nombre}${u.alias ? ` «${u.alias}»` : ''} (${u.email})` })));
}));

// Un usuario solo puede estar vinculado a un empleado.
router.use(async (req, res, next) => {
  if (!['POST', 'PUT'].includes(req.method) || !req.body?.usuario_id) return next();
  try {
    const id = req.method === 'PUT' ? Number(String(req.path).split('/')[1]) || 0 : 0;
    const otro = await db.get('SELECT nombre FROM empleados WHERE usuario_id = ? AND id <> ?', [req.body.usuario_id, id]);
    if (otro) return res.status(400).json({ error: `Ese usuario ya está vinculado a ${otro.nombre}.` });
    next();
  } catch (e) { next(e); }
});

// Cálculo de prestaciones laborales (RD). Debe ir antes del CRUD /:id.
router.get('/:id/prestaciones', ah(async (req, res) => {
  const emp = await db.get('SELECT * FROM empleados WHERE id = ?', [req.params.id]);
  if (!emp) return res.status(404).json({ error: 'Empleado no encontrado' });
  if (!emp.fecha_ingreso) return res.status(400).json({ error: 'El empleado no tiene fecha de ingreso registrada' });
  const calculo = calcularPrestaciones({
    salarioMensual: emp.salario,
    fechaIngreso: emp.fecha_ingreso,
    hasta: req.query.hasta || undefined,
    tipo: req.query.tipo || 'desahucio',
  });
  res.json({ empleado: { id: emp.id, nombre: emp.nombre, puesto: emp.puesto, departamento: emp.departamento }, ...calculo });
}));

crearCrud(router, {
  tabla: 'empleados',
  campos: [
    'nombre', 'alias', 'documento', 'puesto', 'departamento', 'telefono',
    'email', 'fecha_ingreso', 'salario', 'activo', 'usuario_id',
    'fecha_nacimiento', 'nacionalidad', 'estado_civil', 'genero', 'direccion',
    'tipo_contrato', 'nss', 'contacto_emergencia', 'telefono_emergencia',
    'banco', 'cuenta_banco', 'notas',
  ],
  orden: 'nombre',
});

// Turnos de un empleado
router.get('/:id/turnos', ah(async (req, res) => {
  const turnos = await db.all(
    'SELECT * FROM turnos WHERE empleado_id = ? ORDER BY fecha DESC, hora_inicio',
    [req.params.id]
  );
  res.json(turnos);
}));

export default router;
