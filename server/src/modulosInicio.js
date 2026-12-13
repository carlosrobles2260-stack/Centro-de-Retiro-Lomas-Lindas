// Registro ÚNICO de los módulos de los portales del personal. De aquí salen
// el menú ☰ («todos los programas») y los recuadros que cada persona ancla en
// su Inicio. El cliente no tiene otra lista: la recibe ya filtrada por
// permisos desde GET /api/inicio.
//
// Campos:
//   clave    identificador estable (es lo que se guarda en el inicio)
//   t        título;  corto: título del recuadro si el largo no cabe
//   i        ícono (emoji)
//   a        ruta de la pantalla; si falta, el recuadro abre una ventanita (tipo 'ventana')
//   grupo    sección del menú ☰
//   permiso  módulo de la matriz «Permisos por rol» que debe poder LEER (null = no aplica)
//   roles    roles que lo ven (además del administrador, que ve todo)
//   contador true si tiene número en vivo (ver contadores.js)
//   sub      texto fijo bajo el título (si no tiene contador)
import { puede } from './permisos.js';

const PERSONAL = ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'];
const GARITA = ['seguridad', 'supervisor', 'jefe_garita'];
const FINANZAS = ['administracion', 'presidente', 'directiva'];

export const GRUPOS = [
  { grupo: 'General', i: '⭐' },
  { grupo: 'Propietarios y residentes', i: '🏘️' },
  { grupo: 'Seguridad y accesos', i: '🛡️' },
  { grupo: 'Flota y GPS', i: '🗺️' },
  { grupo: 'Administración y finanzas', i: '💼' },
  { grupo: 'Normativa y gobernanza', i: '📜' },
  { grupo: 'Personal', i: '👮‍♂️' },
  { grupo: 'Sistema', i: '⚙️' },
];

export const MODULOS_INICIO = [
  // General
  { clave: 'agenda', t: 'Agenda de actividades', corto: 'Actividades', i: '🗓️', a: '/agenda', grupo: 'General', permiso: null, roles: PERSONAL },
  { clave: 'directiva', t: 'Directiva', i: '🏛️', a: '/directiva', grupo: 'General', permiso: 'directiva', roles: PERSONAL },
  { clave: 'capacitacion', t: 'Capacitación', i: '🎓', a: '/capacitacion', grupo: 'General', permiso: null, roles: PERSONAL },
  { clave: 'resumen', t: 'Resumen en números', i: '🔢', grupo: 'General', permiso: 'panel', roles: PERSONAL, sub: 'Visitas, incidentes y más' },
  { clave: 'energia', t: 'Energía', i: '⚡', grupo: 'General', permiso: null, roles: PERSONAL },
  { clave: 'clima', t: 'Clima', i: '🌤️', grupo: 'General', permiso: null, roles: PERSONAL },
  { clave: 'recordatorios', t: 'Recordatorios', i: '🔔', grupo: 'General', permiso: null, roles: PERSONAL, sub: 'En tu celular' },
  // Propietarios y residentes
  { clave: 'propietarios', t: 'Propietarios', i: '🏘️', a: '/propietarios', grupo: 'Propietarios y residentes', permiso: 'propietarios', roles: PERSONAL, contador: true },
  { clave: 'empleados_propietario', t: 'Empleados de propietarios', i: '🧹', a: '/empleados-propietario', grupo: 'Propietarios y residentes', permiso: 'empleados_propietario', roles: ['administracion'] },
  { clave: 'proveedores', t: 'Proveedores de servicios', i: '🍕', a: '/proveedores', grupo: 'Propietarios y residentes', permiso: null, roles: FINANZAS },
  { clave: 'visitantes', t: 'Visitantes', i: '🪪', a: '/visitantes', grupo: 'Propietarios y residentes', permiso: 'visitantes', roles: PERSONAL },
  // Seguridad y accesos
  { clave: 'porton', t: 'Portón (escanear QR)', corto: 'Escanear QR', i: '📷', a: '/porton', grupo: 'Seguridad y accesos', permiso: 'visitas', roles: GARITA, sub: 'Entrada y salida' },
  { clave: 'visitas', t: 'Registro de visitas', corto: 'Visitas de hoy', i: '📋', a: '/visitas', grupo: 'Seguridad y accesos', permiso: 'visitas', roles: GARITA, contador: true },
  { clave: 'control_acceso', t: 'Control de acceso (QR)', corto: 'Visitas y acceso', i: '🔐', a: '/control-acceso', grupo: 'Seguridad y accesos', permiso: 'visitas', roles: ['administracion'], contador: true },
  { clave: 'avisos_seguridad', t: 'Avisos de seguridad', i: '📢', a: '/avisos-seguridad', grupo: 'Seguridad y accesos', permiso: null, roles: ['administracion', 'supervisor', 'jefe_garita'] },
  { clave: 'incidentes', t: 'Incidentes y denuncias', i: '🚨', a: '/incidentes', grupo: 'Seguridad y accesos', permiso: 'incidentes', roles: [...GARITA, 'patrullero', 'administracion'], contador: true },
  { clave: 'tipos_incidencia', t: 'Tipos de incidencia', i: '🏷️', a: '/tipos-incidencia', grupo: 'Seguridad y accesos', permiso: 'tipos_incidencia', roles: ['administracion'] },
  { clave: 'rondas', t: 'Rondas de vigilancia', corto: 'Rondas', i: '🚶', a: '/rondas', grupo: 'Seguridad y accesos', permiso: 'rondas', roles: [...GARITA, 'patrullero'], contador: true },
  { clave: 'viajes_vertedero', t: 'Viajes al vertedero', i: '🚛', a: '/viajes-vertedero', grupo: 'Seguridad y accesos', permiso: 'viajes_vertedero', roles: [...GARITA, 'administracion'] },
  { clave: 'notificaciones', t: 'Notificaciones', i: '🔔', a: '/notificaciones', grupo: 'Seguridad y accesos', permiso: 'notificaciones', roles: [...GARITA, 'administracion'] },
  // Flota y GPS
  { clave: 'mapa', t: 'Mapa en tiempo real', corto: 'Mapa en vivo', i: '🗺️', a: '/mapa', grupo: 'Flota y GPS', permiso: null, roles: [...GARITA, 'administracion', 'patrullero'] },
  { clave: 'vehiculos', t: 'Vehículos', i: '🚙', a: '/vehiculos', grupo: 'Flota y GPS', permiso: 'vehiculos', roles: ['administracion'] },
  { clave: 'aviso_basura', t: 'Aviso de la basura', corto: 'Avisar basura', i: '🗑️', a: '/aviso-basura', grupo: 'Flota y GPS', permiso: null, roles: [...GARITA, 'patrullero', 'administracion'], sub: 'Avisa a las casas por donde pasa' },
  { clave: 'calles', t: 'Calles del residencial', corto: 'Calles', i: '🛣️', a: '/calles', grupo: 'Flota y GPS', permiso: null, roles: ['supervisor', 'administracion'], sub: 'Ponle nombre a cada calle' },
  { clave: 'geocercas', t: 'Geocercas', i: '📍', a: '/geocercas', grupo: 'Flota y GPS', permiso: 'geocercas', roles: ['administracion'] },
  // Administración y finanzas
  { clave: 'panel_financiero', t: 'Panel financiero', corto: 'Finanzas', i: '📊', a: '/panel-financiero', grupo: 'Administración y finanzas', permiso: 'facturas', roles: FINANZAS, contador: true },
  { clave: 'estado_ingresos_gastos', t: 'Estado de ingresos y gastos', i: '📈', a: '/estado-ingresos-gastos', grupo: 'Administración y finanzas', permiso: 'reportes', roles: FINANZAS },
  { clave: 'bancos', t: 'Cuentas bancarias', i: '🏦', a: '/bancos', grupo: 'Administración y finanzas', permiso: 'bancos', roles: ['administracion'] },
  { clave: 'facturas', t: 'Facturas y cuotas', i: '🧾', a: '/facturas', grupo: 'Administración y finanzas', permiso: 'facturas', roles: FINANZAS },
  { clave: 'cuentas_por_cobrar', t: 'Cuentas por cobrar', i: '💰', a: '/cuentas-por-cobrar', grupo: 'Administración y finanzas', permiso: 'cuentas_por_cobrar', roles: FINANZAS, contador: true },
  { clave: 'servicios', t: 'Servicios de la asociación', i: '💡', a: '/servicios', grupo: 'Administración y finanzas', permiso: null, roles: ['administracion'] },
  { clave: 'gastos', t: 'Gastos', i: '💸', a: '/gastos', grupo: 'Administración y finanzas', permiso: 'gastos', roles: FINANZAS },
  { clave: 'activos', t: 'Activos', i: '🪑', a: '/activos', grupo: 'Administración y finanzas', permiso: 'activos', roles: FINANZAS },
  { clave: 'reportes', t: 'Reportes', i: '📑', a: '/reportes', grupo: 'Administración y finanzas', permiso: 'reportes', roles: FINANZAS },
  // Normativa y gobernanza
  { clave: 'documentos', t: 'Normas y reglamentos', i: '📜', a: '/documentos', grupo: 'Normativa y gobernanza', permiso: 'documentos', roles: FINANZAS },
  // La Directiva y la Presidencia son parte interesada: no ven padrón ni votos.
  { clave: 'comentarios', t: 'Registro de comentarios', corto: 'Comentarios', i: '🗣️', a: '/comentarios', grupo: 'Normativa y gobernanza', permiso: null, roles: ['presidente', 'directiva'], sub: 'Solo la Directiva' },
  { clave: 'elecciones', t: 'Elecciones de la Directiva', corto: 'Elecciones', i: '🗳️', a: '/elecciones', grupo: 'Normativa y gobernanza', permiso: 'elecciones', roles: ['administracion'] },
  // Personal
  { clave: 'empleados', t: 'Empleados', i: '👮‍♂️', a: '/empleados', grupo: 'Personal', permiso: 'empleados', roles: ['administracion'], contador: true },
  { clave: 'nomina', t: 'Nómina', i: '💵', a: '/nomina', grupo: 'Personal', permiso: 'nomina', roles: FINANZAS },
  { clave: 'prestamos', t: 'Préstamos a empleados', i: '🤝', a: '/prestamos', grupo: 'Personal', permiso: 'prestamos', roles: ['administracion'] },
  { clave: 'acciones_personal', t: 'Acciones de personal', i: '📝', a: '/acciones-personal', grupo: 'Personal', permiso: 'acciones_personal', roles: ['administracion'] },
  { clave: 'turnos', t: 'Turnos', i: '🕒', a: '/turnos', grupo: 'Personal', permiso: 'turnos', roles: [...GARITA, 'administracion', 'patrullero'] },
  // Sistema (solo el administrador)
  { clave: 'usuarios', t: 'Usuarios', i: '👤', a: '/usuarios', grupo: 'Sistema', permiso: null, roles: [] },
  { clave: 'permisos', t: 'Permisos por rol', i: '🔑', a: '/permisos', grupo: 'Sistema', permiso: null, roles: [] },
  { clave: 'uso', t: 'Uso de la plataforma', corto: 'Uso de la app', i: '⏱️', a: '/uso', grupo: 'Sistema', permiso: null, roles: [], sub: 'Quién entra y cuánto tiempo' },
];

export const POR_CLAVE = new Map(MODULOS_INICIO.map((m) => [m.clave, m]));

// ===== Portal de residentes (propietario e inquilino) =====
// Mismas reglas, con su propio registro: «vista» es la sección del portal
// (Mi cuenta) que abre; sin vista, abre una ventanita. «cond» = solo si hay
// datos (p. ej. Mis empleados, si el propietario tiene empleados registrados).
export const RESIDENTES = ['propietario', 'inquilino'];
const AMBOS = RESIDENTES;

export const GRUPOS_RESIDENTE = [
  { grupo: 'Mi casa', i: '🏡' },
  { grupo: 'Seguridad', i: '🛡️' },
  { grupo: 'Comunidad', i: '🤝' },
  { grupo: 'Herramientas', i: '🧰' },
];

export const MODULOS_RESIDENTE = [
  // Mi casa
  { clave: 'invitados', t: 'Invitados', i: '✉️', vista: true, grupo: 'Mi casa', roles: AMBOS, sub: 'Invita y mira quién llegó' },
  { clave: 'pase', t: 'Mi pase de acceso', i: '🎫', vista: true, grupo: 'Mi casa', roles: AMBOS },
  { clave: 'cuenta', t: 'Estado de cuenta', i: '🧾', vista: true, grupo: 'Mi casa', roles: ['propietario'], contador: true },
  { clave: 'familia', t: 'Núcleo familiar', i: '👪', vista: true, grupo: 'Mi casa', roles: AMBOS },
  { clave: 'perfil', t: 'Mi perfil', i: '👤', vista: true, grupo: 'Mi casa', roles: AMBOS },
  { clave: 'servicios', t: 'Mis servicios', i: '💡', vista: true, grupo: 'Mi casa', roles: AMBOS },
  { clave: 'empleados', t: 'Mis empleados', i: '🧰', vista: true, grupo: 'Mi casa', roles: ['propietario'], cond: 'empleados' },
  // Seguridad
  { clave: 'garita', t: 'Garita', i: '🚨', grupo: 'Seguridad', roles: AMBOS, sub: 'Llamar o WhatsApp' },
  { clave: 'avisos-seguridad', t: 'Avisos de seguridad', corto: 'Avisos', i: '📢', vista: true, grupo: 'Seguridad', roles: AMBOS, contador: true },
  { clave: 'denuncias', t: 'Mis denuncias', corto: 'Denuncias', i: '📣', vista: true, grupo: 'Seguridad', roles: AMBOS, sub: 'Con fotos y seguimiento' },
  { clave: 'basura', t: 'Aviso de la basura', i: 'camion-basura', vista: true, grupo: 'Seguridad', roles: AMBOS },
  // Comunidad
  { clave: 'agenda', t: 'Agenda de actividades', corto: 'Actividades', i: '🗓️', vista: true, grupo: 'Comunidad', roles: AMBOS, contador: true },
  { clave: 'actividades', t: 'Actividades realizadas', corto: 'Fotos de actividades', i: '📸', vista: true, grupo: 'Comunidad', roles: AMBOS },
  { clave: 'proveedores', t: 'Comida y servicios (proveedores)', corto: 'Comida y servicios', i: '🍕', vista: true, grupo: 'Comunidad', roles: AMBOS },
  { clave: 'directiva', t: 'Junta Directiva', i: '🏛️', grupo: 'Comunidad', roles: AMBOS, cond: 'directiva' },
  { clave: 'comentarios', t: 'Registro de comentarios', corto: 'Comentarios', i: '🗣️', vista: true, grupo: 'Comunidad', roles: AMBOS, cond: 'miembro_directiva', sub: 'Solo la Directiva' },
  { clave: 'normativas', t: 'Normativas', i: '📜', vista: true, grupo: 'Comunidad', roles: AMBOS },
  { clave: 'informes', t: 'Informes y finanzas', i: '📊', vista: true, grupo: 'Comunidad', roles: AMBOS },
  { clave: 'historia', t: 'Nuestra historia', i: '📖', vista: true, grupo: 'Comunidad', roles: AMBOS },
  { clave: 'contactos', t: 'Contactos de interés', i: '📞', vista: true, grupo: 'Comunidad', roles: AMBOS },
  // Herramientas
  { clave: 'energia', t: 'Energía', i: '⚡', grupo: 'Herramientas', roles: AMBOS },
  { clave: 'clima', t: 'Clima', i: '🌤️', grupo: 'Herramientas', roles: AMBOS },
  { clave: 'recordatorios', t: 'Recordatorios', i: '🔔', grupo: 'Herramientas', roles: AMBOS, sub: 'En tu celular' },
  { clave: 'guia', t: 'Aprende a usar tu portal', i: '📘', grupo: 'Herramientas', roles: AMBOS },
];
const POR_CLAVE_RESIDENTE = new Map(MODULOS_RESIDENTE.map((m) => [m.clave, m]));

export const esResidente = (rol) => RESIDENTES.includes(rol);
// Cada portal tiene su registro (algunas claves se repiten: agenda, clima…).
export const registroDe = (rol) => (esResidente(rol) ? MODULOS_RESIDENTE : MODULOS_INICIO);
export const porClaveDe = (rol) => (esResidente(rol) ? POR_CLAVE_RESIDENTE : POR_CLAVE);
export const gruposDe = (rol) => (esResidente(rol) ? GRUPOS_RESIDENTE : GRUPOS);

// Máximo de recuadros anclados en el Inicio.
export const MAXIMO = 10;
export const TAMANOS = ['normal', 'ancho'];

// ¿El rol puede ver el módulo? Decide el SERVIDOR (el cliente solo recibe lo permitido).
// Hace falta estar en la lista de roles Y poder leer su módulo en «Permisos por rol».
export function puedeVerModulo(rol, m) {
  if (!m || !rol) return false;
  // Los residentes no están en la matriz de permisos: basta su rol.
  if (esResidente(rol)) return MODULOS_RESIDENTE.includes(m) && m.roles.includes(rol);
  if (!MODULOS_INICIO.includes(m)) return false;
  if (rol === 'admin') return true;
  if (!m.roles.includes(rol)) return false;
  return m.permiso ? puede(rol, m.permiso, 'leer') : true;
}

export function modulosPermitidos(rol) {
  return registroDe(rol).filter((m) => puedeVerModulo(rol, m));
}

// Lo que el cliente necesita de cada módulo (sin roles ni permisos internos).
export function paraCliente(m) {
  return {
    clave: m.clave, t: m.t, corto: m.corto || null, i: m.i, a: m.a || null, grupo: m.grupo,
    tipo: m.a ? 'ruta' : m.vista ? 'vista' : 'ventana', contador: !!m.contador, sub: m.sub || null,
  };
}
