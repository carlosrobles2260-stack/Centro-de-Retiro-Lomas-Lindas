import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import InstalarApp from './InstalarApp.jsx';
import Avisos from './Avisos.jsx';
import { VERSION } from '../lib/version.js';
import { confirmarSalida } from '../lib/salir.js';
import { MENU } from '../lib/menu.js';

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
  const ruta = useLocation().pathname;
  const navegar = useNavigate();
  const puedeVer = (roles) => usuario.rol === 'admin' || roles.includes(usuario.rol);
  const cerrarMenu = () => setMenuAbierto(false);

  const alternarGrupo = (grupo) => {
    setColapsados((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(grupo)) siguiente.delete(grupo);
      else siguiente.add(grupo);
      return siguiente;
    });
  };

  return (
    // El menú va recogido en ☰ (como en el portal del propietario): se abre
    // encima de la pantalla y se cierra al elegir una opción.
    <div className="app lateral-oculta">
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
                  <span><span className="menu-ic" aria-hidden="true">{seccion.i}</span>{seccion.grupo}</span>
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
                    <span className="menu-ic" aria-hidden="true">{i.i}</span>{i.texto}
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
            onClick={() => setMenuAbierto(true)}
            aria-label="Abrir el menú"
            title="Abrir el menú"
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
        {ruta !== '/' && (
          <button type="button" className="mc-volver pp-volver" onClick={() => navegar('/')} aria-label="Volver al inicio">← Inicio</button>
        )}
        <Outlet context={{ abrirMenu: () => setMenuAbierto(true) }} />
      </main>
    </div>
  );
}
