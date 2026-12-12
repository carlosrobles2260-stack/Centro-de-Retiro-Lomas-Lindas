import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import InstalarApp from './InstalarApp.jsx';
import Avisos from './Avisos.jsx';
import { VERSION } from '../lib/version.js';
import { confirmarSalida } from '../lib/salir.js';

// true en celulares (misma medida que el CSS de la barra verde superior).
function useEsMovil() {
  const consulta = '(max-width: 720px)';
  const [movil, setMovil] = useState(() => window.matchMedia?.(consulta).matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.(consulta);
    if (!m) return undefined;
    const cambio = () => setMovil(m.matches);
    m.addEventListener('change', cambio);
    return () => m.removeEventListener('change', cambio);
  }, []);
  return movil;
}

const ROLES = { admin: 'Administrador', seguridad: 'Seguridad', supervisor: 'Supervisor de seguridad', patrullero: 'Patrullero', jefe_garita: 'Jefe de garita', administracion: 'Administración', presidente: 'Presidencia', directiva: 'Directiva' };


// Define qué roles ven cada enlace. 'admin' ve todo.
const MENU = [
  {
    grupo: 'General',
    items: [
      { a: '/', texto: 'Panel principal', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/agenda', texto: 'Agenda de actividades', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/directiva', texto: 'Directiva', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'presidente', 'directiva', 'patrullero'] },
    ],
  },
  {
    grupo: 'Propietarios y residentes',
    items: [
      { a: '/propietarios', texto: 'Propietarios', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
      { a: '/empleados-propietario', texto: 'Empleados de propietarios', roles: ['administracion'] },
      { a: '/proveedores', texto: 'Proveedores de servicios', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/visitantes', texto: 'Visitantes', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'directiva', 'presidente', 'patrullero'] },
    ],
  },
  {
    grupo: 'Seguridad y accesos',
    items: [
      { a: '/porton', texto: 'Portón (escanear QR)', roles: ['seguridad', 'supervisor', 'jefe_garita'] },
      { a: '/visitas', texto: 'Registro de visitas', roles: ['seguridad', 'supervisor', 'jefe_garita'] },
      { a: '/control-acceso', texto: 'Control de acceso (QR)', roles: ['administracion'] },
      { a: '/avisos-seguridad', texto: 'Avisos de seguridad', roles: ['administracion', 'supervisor', 'jefe_garita'] },
      { a: '/incidentes', texto: 'Incidentes y denuncias', roles: ['seguridad', 'supervisor', 'jefe_garita', 'patrullero', 'administracion'] },
      { a: '/tipos-incidencia', texto: 'Tipos de incidencia', roles: ['administracion'] },
      { a: '/rondas', texto: 'Rondas de vigilancia', roles: ['seguridad', 'supervisor', 'jefe_garita', 'patrullero'] },
      { a: '/viajes-vertedero', texto: 'Viajes al vertedero', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion'] },
      { a: '/notificaciones', texto: 'Notificaciones', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion'] },
    ],
  },
  {
    grupo: 'Flota y GPS',
    items: [
      { a: '/mapa', texto: 'Mapa en tiempo real', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'patrullero'] },
      { a: '/vehiculos', texto: 'Vehículos', roles: ['administracion'] },
      { a: '/geocercas', texto: 'Geocercas', roles: ['administracion'] },
    ],
  },
  {
    grupo: 'Administración y finanzas',
    items: [
      { a: '/panel-financiero', texto: 'Panel financiero', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/estado-ingresos-gastos', texto: 'Estado de ingresos y gastos', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/bancos', texto: 'Cuentas bancarias', roles: ['administracion'] },
      { a: '/facturas', texto: 'Facturas y cuotas', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/cuentas-por-cobrar', texto: 'Cuentas por cobrar', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/servicios', texto: 'Servicios de la asociación', roles: ['administracion'] },
      { a: '/gastos', texto: 'Gastos', roles: ['administracion', 'directiva', 'presidente'] },
      { a: '/activos', texto: 'Activos', roles: ['administracion', 'directiva', 'presidente'] },
      { a: '/reportes', texto: 'Reportes', roles: ['administracion', 'directiva', 'presidente'] },
    ],
  },
  {
    grupo: 'Normativa',
    items: [
      { a: '/documentos', texto: 'Normas y reglamentos', roles: ['administracion', 'presidente', 'directiva'] },
    ],
  },
  {
    grupo: 'Gobernanza',
    items: [
      { a: '/elecciones', texto: 'Elecciones de la Directiva', roles: ['administracion'] }   // la Directiva y la Presidencia son parte interesada: no ven padrón ni votos,
    ],
  },
  {
    grupo: 'Capacitación',
    items: [
      { a: '/capacitacion', texto: 'Capacitación', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'presidente', 'directiva', 'patrullero'] },
    ],
  },
  {
    grupo: 'Personal',
    items: [
      { a: '/empleados', texto: 'Empleados', roles: ['administracion'] },
      { a: '/nomina', texto: 'Nómina', roles: ['administracion', 'presidente', 'directiva'] },
      { a: '/prestamos', texto: 'Préstamos a empleados', roles: ['administracion'] },
      { a: '/acciones-personal', texto: 'Acciones de personal', roles: ['administracion'] },
      { a: '/turnos', texto: 'Turnos', roles: ['seguridad', 'supervisor', 'jefe_garita', 'administracion', 'patrullero'] },
    ],
  },
  {
    grupo: 'Sistema',
    items: [
      { a: '/usuarios', texto: 'Usuarios', roles: [] },   // solo admin
      { a: '/permisos', texto: 'Permisos por rol', roles: [] }, // solo admin
    ],
  },
];

// Al ingresar, todos los grupos del menú arrancan plegados (recogidos). El
// usuario abre el que necesite; esa elección dura mientras no recargue la página.
const TODOS_LOS_GRUPOS = MENU.map((s) => s.grupo);

export default function Layout() {
  const { usuario, logout } = useAuth();
  // Subtítulo del encabezado según el rol (como «Portal del propietario»):
  // [prefijo que se oculta en celulares pequeños, nombre corto].
  const PORTALES = {
    seguridad: ['Portal del ', 'Equipo de Seguridad'],
    // Título largo: en la barra del celular va solo «Supervisor de Seguridad».
    supervisor: ['Portal del ', 'Supervisor de Seguridad', 'corto'],
    patrullero: ['Portal del ', 'Patrullero'],
    jefe_garita: ['Portal del ', 'Jefe de Garita'],
    administracion: ['Portal de ', 'Administración'],
    presidente: ['Portal de la ', 'Presidencia'],
    directiva: ['Portal de la ', 'Directiva'],
  };
  const portal = PORTALES[usuario?.rol];
  const subtitulo = portal ? portal[0] + portal[1] : 'Centro de Retiro · ERP';
  const [menuAbierto, setMenuAbierto] = useState(false);
  const esMovil = useEsMovil();
  const [colapsados, setColapsados] = useState(() => new Set(TODOS_LOS_GRUPOS));
  const [lateralOculta, setLateralOculta] = useState(() => {
    try { return localStorage.getItem('lateral_oculta') === '1'; } catch { return false; }
  });
  const puedeVer = (roles) => usuario.rol === 'admin' || roles.includes(usuario.rol);
  const cerrarMenu = () => setMenuAbierto(false);

  const alternarLateral = () => setLateralOculta((v) => {
    const n = !v;
    try { localStorage.setItem('lateral_oculta', n ? '1' : '0'); } catch {}
    return n;
  });

  const alternarGrupo = (grupo) => {
    setColapsados((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(grupo)) siguiente.delete(grupo);
      else siguiente.add(grupo);
      return siguiente;
    });
  };

  return (
    <div className={`app ${lateralOculta ? 'lateral-oculta' : ''}`}>
      {/* Barra superior: solo visible en móvil */}
      <header className="topbar-movil">
        <button className="hamburguesa" aria-label="Abrir menú" onClick={() => setMenuAbierto(true)}>☰</button>
        <img src="/emblema.png" alt="" />
        <div className="topbar-titulo">
          <strong>Lomas Lindas</strong>
          {portal && (
            <span><span className={portal[2] === 'corto' ? 'tt-largo tt-oculto' : 'tt-largo'}>{portal[0]}</span>{portal[1]}</span>
          )}
        </div>
        {esMovil && <Avisos />}
        <button className="salir-movil" onClick={() => confirmarSalida() && logout()}>Salir</button>
      </header>

      {menuAbierto && <div className="sidebar-overlay" onClick={cerrarMenu} />}

      <aside className={`sidebar ${menuAbierto ? 'abierto' : ''}`}>
        <div className="marca">
          <img src="/emblema.png" alt="" className="marca-logo" />
          <div>
            <strong>Lomas Lindas</strong>
            <span>{subtitulo}</span>
            <span className="marca-version">{VERSION}</span>
          </div>
        </div>
        <nav>
          {MENU.map((seccion) => {
            const visibles = seccion.items.filter((i) => puedeVer(i.roles));
            if (visibles.length === 0) return null;
            const colapsado = colapsados.has(seccion.grupo);
            return (
              <div key={seccion.grupo} className={`seccion ${colapsado ? 'colapsada' : ''}`}>
                <button
                  type="button"
                  className="grupo"
                  onClick={() => alternarGrupo(seccion.grupo)}
                  aria-expanded={!colapsado}
                >
                  <span>{seccion.grupo}</span>
                  <span className="chevron" aria-hidden="true">▾</span>
                </button>
                {!colapsado && visibles.map((i) => (
                  <NavLink
                    key={i.a}
                    to={i.a}
                    end={i.a === '/'}
                    onClick={cerrarMenu}
                    className={({ isActive }) => (isActive ? 'activo' : '')}
                  >
                    {i.texto}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="pie">
          <InstalarApp />
        </div>
      </aside>
      <main className="contenido">
        <header className="barra-superior">
          <button
            className="bs-toggle"
            onClick={alternarLateral}
            aria-label={lateralOculta ? 'Mostrar el menú' : 'Ocultar el menú'}
            title={lateralOculta ? 'Mostrar el menú' : 'Ocultar el menú'}
          >
            ☰
          </button>
          <div className="bs-derecha">
            {!esMovil && <Avisos />}
            <div className="bs-usuario">
              <strong>{usuario.nombre}</strong>
              <span>{ROLES[usuario.rol] || usuario.rol}</span>
            </div>
            <button className="bs-salir" onClick={() => confirmarSalida() && logout()}>Cerrar sesión</button>
          </div>
        </header>
        <Outlet />
      </main>
    </div>
  );
}
