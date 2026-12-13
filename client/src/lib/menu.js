// Menú del ERP (portales del personal): qué roles ven cada opción ('admin' ve
// todo) y su ícono. Lo usan el menú ☰ (Layout) y los recuadros del Inicio.
export const MENU = [
  {
    grupo: 'General', i: '⭐',
    items: [
      { a: '/', i: '🏠', texto: 'Inicio', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/agenda', i: '🗓️', texto: 'Agenda de actividades', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/directiva', i: '🏛️', texto: 'Directiva', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'presidente', 'directiva', 'patrullero'] },
    ],
  },
  {
    grupo: 'Propietarios y residentes', i: '🏘️',
    items: [
      { a: '/propietarios', i: '🏘️', texto: 'Propietarios', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/empleados-propietario', i: '🧹', texto: 'Empleados de propietarios', roles: ['administracion'] },
      { a: '/proveedores', i: '🍕', texto: 'Proveedores de servicios', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/visitantes', i: '🪪', texto: 'Visitantes', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
    ],
  },
  {
    grupo: 'Seguridad y accesos', i: '🛡️',
    items: [
      { a: '/porton', i: '📷', texto: 'Portón (escanear QR)', roles: ['seguridad', 'supervisor', 'jefe_garita'] },
      { a: '/visitas', i: '📋', texto: 'Registro de visitas', roles: ['seguridad', 'supervisor', 'jefe_garita'] },
      { a: '/control-acceso', i: '🔐', texto: 'Control de acceso (QR)', roles: ['administracion'] },
      { a: '/avisos-seguridad', i: '📢', texto: 'Avisos de seguridad', roles: ['administracion', 'supervisor', 'jefe_garita'] },
      { a: '/incidentes', i: '🚨', texto: 'Incidentes y denuncias', roles: ['seguridad', 'supervisor', 'jefe_garita', 'patrullero', 'administracion'] },
      { a: '/tipos-incidencia', i: '🏷️', texto: 'Tipos de incidencia', roles: ['administracion'] },
      { a: '/rondas', i: '🚶', texto: 'Rondas de vigilancia', roles: ['seguridad', 'supervisor', 'jefe_garita', 'patrullero'] },
      { a: '/viajes-vertedero', i: '🚛', texto: 'Viajes al vertedero', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion'] },
      { a: '/notificaciones', i: '🔔', texto: 'Notificaciones', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion'] },
    ],
  },
  {
    grupo: 'Flota y GPS', i: '🗺️',
    items: [
      { a: '/mapa', i: '🗺️', texto: 'Mapa en tiempo real', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'patrullero'] },
      { a: '/vehiculos', i: '🚙', texto: 'Vehículos', roles: ['administracion'] },
      { a: '/geocercas', i: '📍', texto: 'Geocercas', roles: ['administracion'] },
    ],
  },
  {
    grupo: 'Administración y finanzas', i: '💼',
    items: [
      { a: '/panel-financiero', i: '📊', texto: 'Panel financiero', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/estado-ingresos-gastos', i: '📈', texto: 'Estado de ingresos y gastos', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/bancos', i: '🏦', texto: 'Cuentas bancarias', roles: ['administracion'] },
      { a: '/facturas', i: '🧾', texto: 'Facturas y cuotas', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/cuentas-por-cobrar', i: '💰', texto: 'Cuentas por cobrar', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/servicios', i: '💡', texto: 'Servicios de la asociación', roles: ['administracion'] },
      { a: '/gastos', i: '💸', texto: 'Gastos', roles: ['administracion', 'directiva', 'presidente'] },
      { a: '/activos', i: '🪑', texto: 'Activos', roles: ['administracion', 'directiva', 'presidente'] },
      { a: '/reportes', i: '📑', texto: 'Reportes', roles: ['administracion', 'directiva', 'presidente'] },
    ],
  },
  {
    grupo: 'Normativa', i: '📜',
    items: [
      { a: '/documentos', i: '📜', texto: 'Normas y reglamentos', roles: ['administracion', 'presidente', 'directiva'] },
    ],
  },
  {
    grupo: 'Gobernanza', i: '🗳️',
    items: [
      { a: '/elecciones', i: '🗳️', texto: 'Elecciones de la Directiva', roles: ['administracion'] }   // la Directiva y la Presidencia son parte interesada: no ven padrón ni votos,
    ],
  },
  {
    grupo: 'Capacitación', i: '🎓',
    items: [
      { a: '/capacitacion', i: '🎓', texto: 'Capacitación', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'presidente', 'directiva', 'patrullero'] },
    ],
  },
  {
    grupo: 'Personal', i: '👷',
    items: [
      { a: '/empleados', i: '👷', texto: 'Empleados', roles: ['administracion'] },
      { a: '/nomina', i: '💵', texto: 'Nómina', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/prestamos', i: '🤝', texto: 'Préstamos a empleados', roles: ['administracion'] },
      { a: '/acciones-personal', i: '📝', texto: 'Acciones de personal', roles: ['administracion'] },
      { a: '/turnos', i: '🕒', texto: 'Turnos', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'patrullero'] },
    ],
  },
  {
    grupo: 'Sistema', i: '⚙️',
    items: [
      { a: '/usuarios', i: '👤', texto: 'Usuarios', roles: [] },   // solo admin
      { a: '/permisos', i: '🔑', texto: 'Permisos por rol', roles: [] }, // solo admin
    ],
  },
];


export const puedeVerMenu = (usuario, roles) => usuario?.rol === 'admin' || roles.includes(usuario?.rol);
