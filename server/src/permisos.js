// Permisos dinámicos (RBAC configurable). Por cada (rol, módulo) se guarda si
// puede LEER (ver) y/o ESCRIBIR (crear/editar/eliminar). El rol 'admin' siempre
// tiene acceso total (llave maestra). Los permisos viven en la tabla 'permisos',
// se cargan en memoria al arrancar y se recargan cuando cambian desde la app.
import db from './db.js';

// Catálogo de módulos que se pueden permisar (clave estable + etiqueta visible).
export const MODULOS = [
  { clave: 'panel', etiqueta: 'Panel principal' },
  { clave: 'propietarios', etiqueta: 'Propietarios' },
  { clave: 'empleados_propietario', etiqueta: 'Empleados de propietarios' },
  { clave: 'visitantes', etiqueta: 'Visitantes' },
  { clave: 'visitas', etiqueta: 'Registro de visitas' },
  { clave: 'incidentes', etiqueta: 'Incidentes' },
  { clave: 'tipos_incidencia', etiqueta: 'Tipos de incidencia' },
  { clave: 'rondas', etiqueta: 'Rondas de vigilancia' },
  { clave: 'turnos', etiqueta: 'Turnos' },
  { clave: 'viajes_vertedero', etiqueta: 'Viajes al vertedero' },
  { clave: 'notificaciones', etiqueta: 'Notificaciones' },
  { clave: 'vehiculos', etiqueta: 'Vehículos' },
  { clave: 'geocercas', etiqueta: 'Geocercas' },
  { clave: 'facturas', etiqueta: 'Facturas y cuotas' },
  { clave: 'cuentas_por_cobrar', etiqueta: 'Cuentas por cobrar' },
  { clave: 'gastos', etiqueta: 'Gastos' },
  { clave: 'reportes', etiqueta: 'Reportes' },
  { clave: 'documentos', etiqueta: 'Normas y reglamentos' },
  { clave: 'elecciones', etiqueta: 'Elecciones de la Directiva' },
  { clave: 'empleados', etiqueta: 'Empleados' },
  { clave: 'nomina', etiqueta: 'Nómina' },
  { clave: 'prestamos', etiqueta: 'Préstamos a empleados' },
  { clave: 'acciones_personal', etiqueta: 'Acciones de personal' },
  { clave: 'activos', etiqueta: 'Activos' },
  { clave: 'bancos', etiqueta: 'Cuentas bancarias y saldos' },
  { clave: 'directiva', etiqueta: 'Galería de la Directiva' },
];
const CLAVES = new Set(MODULOS.map((m) => m.clave));

// Roles configurables (admin va aparte, siempre total). Se pueden ampliar.
export const ROLES = [
  { clave: 'administracion', etiqueta: 'Administración / Oficina' },
  { clave: 'presidente', etiqueta: 'Presidencia' },
  { clave: 'directiva', etiqueta: 'Directiva (consulta)' },
  { clave: 'supervisor', etiqueta: 'Supervisor de seguridad' },
  { clave: 'patrullero', etiqueta: 'Patrullero' },
  { clave: 'jefe_garita', etiqueta: 'Jefe de garita' },
];

// Matriz inicial (semilla). rw = leer+escribir, r = solo leer. Lo no listado = sin acceso.
const TODOS = MODULOS.map((m) => m.clave);
const DEFECTO = {
  administracion: {
    rw: ['propietarios', 'empleados_propietario', 'visitantes', 'visitas', 'incidentes',
      'tipos_incidencia', 'rondas', 'turnos', 'viajes_vertedero', 'notificaciones',
      'vehiculos', 'geocercas', 'facturas', 'cuentas_por_cobrar', 'gastos', 'documentos',
      'elecciones', 'empleados', 'nomina', 'prestamos', 'acciones_personal', 'activos', 'bancos'],
    r: ['panel', 'reportes', 'directiva'],
  },
  presidente: { rw: [], r: TODOS },
  directiva: {
    rw: [],
    r: ['panel', 'propietarios', 'visitantes', 'facturas', 'cuentas_por_cobrar', 'gastos',
      'reportes', 'documentos', 'elecciones', 'activos', 'directiva', 'nomina'],
  },
  // El guardia consulta los turnos; los maneja el supervisor.
  seguridad: {
    rw: ['visitas', 'incidentes', 'rondas', 'viajes_vertedero'],
    // Lecturas que necesitan sus formularios (listas relacionadas).
    r: ['panel', 'propietarios', 'visitantes', 'empleados', 'tipos_incidencia',
      'vehiculos', 'geocercas', 'notificaciones', 'directiva', 'turnos'],
  },
  // Supervisor de seguridad: todo lo del Jefe de garita y además maneja los
  // turnos y elimina visitas registradas por error.
  supervisor: {
    rw: ['visitas', 'incidentes', 'rondas', 'viajes_vertedero', 'turnos', 'visitantes', 'notificaciones'],
    r: ['panel', 'propietarios', 'empleados', 'tipos_incidencia',
      'vehiculos', 'geocercas', 'directiva'],
  },
  // Patrullero: recorre el proyecto. Registra rondas e incidentes y consulta
  // propietarios, visitantes (para verificar a alguien), mapa y sus turnos.
  // No opera el portón ni el registro de visitas.
  patrullero: {
    rw: ['rondas', 'incidentes'],
    r: ['panel', 'propietarios', 'visitantes', 'empleados', 'tipos_incidencia',
      'vehiculos', 'geocercas', 'turnos', 'directiva'],
  },
  // Jefe de garita (vigilante del portón): opera el portón y las visitas, crea
  // y edita visitantes (proveedores, contratistas) y reenvía notificaciones.
  // Consulta los turnos (los maneja el supervisor) y no elimina visitas.
  jefe_garita: {
    rw: ['visitas', 'incidentes', 'rondas', 'viajes_vertedero', 'visitantes', 'notificaciones'],
    r: ['panel', 'propietarios', 'empleados', 'tipos_incidencia', 'vehiculos', 'geocercas', 'directiva', 'turnos'],
  },
};

// Caché en memoria: cache[rol][modulo] = { leer, escribir }
let cache = {};

function filaDefecto(rol, modulo) {
  const d = DEFECTO[rol];
  if (!d) return { leer: 0, escribir: 0 };
  if (d.rw.includes(modulo)) return { leer: 1, escribir: 1 };
  if (d.r.includes(modulo)) return { leer: 1, escribir: 0 };
  return { leer: 0, escribir: 0 };
}

// Crea las filas que falten con los valores por defecto (idempotente) y carga la caché.
export async function inicializarPermisos() {
  for (const rol of Object.keys(DEFECTO)) {
    for (const m of MODULOS) {
      const existe = await db.get('SELECT 1 AS x FROM permisos WHERE rol = ? AND modulo = ?', [rol, m.clave]);
      if (!existe) {
        const f = filaDefecto(rol, m.clave);
        await db.run('INSERT INTO permisos (rol, modulo, leer, escribir) VALUES (?, ?, ?, ?)', [rol, m.clave, f.leer, f.escribir]);
      }
    }
  }
  // Ajustes puntuales sobre filas ya existentes (una sola vez, con marca, para
  // no pisar lo que el administrador cambie después en «Permisos por rol»).
  const AJUSTES = [
    // 2026-12: la Directiva puede consultar el detalle de la nómina.
    { marca: 'permiso_directiva_nomina_2026', rol: 'directiva', modulo: 'nomina', leer: 1 },
    // 2026-12: los turnos los maneja el Supervisor de seguridad; el guardia los consulta.
    { marca: 'permiso_seguridad_turnos_lectura_2026', rol: 'seguridad', modulo: 'turnos', leer: 1, escribir: 0 },
    // 2026-12: el Jefe de garita es el vigilante del portón: consulta los turnos.
    { marca: 'permiso_jefe_garita_turnos_lectura_2026', rol: 'jefe_garita', modulo: 'turnos', leer: 1, escribir: 0 },
    // 2026-12: el Supervisor puede todo lo del Jefe de garita: visitantes y reenviar notificaciones.
    { marca: 'permiso_supervisor_visitantes_2026', rol: 'supervisor', modulo: 'visitantes', leer: 1, escribir: 1 },
    { marca: 'permiso_supervisor_notificaciones_2026', rol: 'supervisor', modulo: 'notificaciones', leer: 1, escribir: 1 },
  ];
  for (const a of AJUSTES) {
    const hecho = await db.get('SELECT 1 AS x FROM configuracion WHERE clave = ?', [a.marca]);
    if (hecho) continue;
    await db.run('UPDATE permisos SET leer = ?, escribir = COALESCE(?, escribir) WHERE rol = ? AND modulo = ?',
      [a.leer, a.escribir ?? null, a.rol, a.modulo]);
    await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [a.marca, '1']);
  }
  await recargarPermisos();
}

export async function recargarPermisos() {
  const filas = await db.all('SELECT rol, modulo, leer, escribir FROM permisos');
  const nuevo = {};
  for (const f of filas) {
    (nuevo[f.rol] ||= {})[f.modulo] = { leer: !!f.leer, escribir: !!f.escribir };
  }
  cache = nuevo;
}

// ¿El rol puede hacer la acción ('leer' | 'escribir') en el módulo?
export function puede(rol, modulo, accion) {
  if (rol === 'admin') return true;
  return !!cache[rol]?.[modulo]?.[accion];
}

// ¿El rol puede ver datos financieros (saldos, cuotas, ingresos y gastos)?
export function veFinanzas(rol) {
  return puede(rol, 'facturas', 'leer') || puede(rol, 'cuentas_por_cobrar', 'leer');
}

// Middleware: protege un módulo. GET => leer; POST/PUT/PATCH/DELETE => escribir.
export function permite(modulo) {
  return (req, res, next) => {
    if (!req.usuario) return res.status(401).json({ error: 'No autenticado' });
    const accion = req.method === 'GET' ? 'leer' : 'escribir';
    if (puede(req.usuario.rol, modulo, accion)) return next();
    return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  };
}

// Permisos efectivos de un rol (para que el frontend arme el menú y los botones).
export function permisosDeRol(rol) {
  if (rol === 'admin') {
    return Object.fromEntries(MODULOS.map((m) => [m.clave, { leer: true, escribir: true }]));
  }
  const base = Object.fromEntries(MODULOS.map((m) => [m.clave, { leer: false, escribir: false }]));
  return { ...base, ...(cache[rol] || {}) };
}

// Matriz completa (para la pantalla de administración de permisos).
export function matrizPermisos() {
  return {
    modulos: MODULOS,
    roles: ROLES,
    permisos: Object.fromEntries(ROLES.map((r) => [r.clave, permisosDeRol(r.clave)])),
  };
}

// Actualiza una celda (rol, módulo) y recarga la caché. Devuelve true si aplicó.
export async function fijarPermiso(rol, modulo, leer, escribir) {
  if (rol === 'admin') return false;            // admin es intocable
  if (!CLAVES.has(modulo)) return false;
  const l = leer ? 1 : 0;
  const e = escribir ? 1 : 0;
  const esc = l ? e : 0;                          // sin leer no tiene sentido escribir
  await db.run(
    `INSERT INTO permisos (rol, modulo, leer, escribir) VALUES (?, ?, ?, ?)
     ON CONFLICT(rol, modulo) DO UPDATE SET leer = excluded.leer, escribir = excluded.escribir`,
    [rol, modulo, l, esc]
  );
  await recargarPermisos();
  return true;
}
