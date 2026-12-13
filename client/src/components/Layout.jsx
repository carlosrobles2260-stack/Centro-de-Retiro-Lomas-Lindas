import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import InstalarApp from './InstalarApp.jsx';
import Avisos from './Avisos.jsx';
import { VERSION } from '../lib/version.js';
import { confirmarSalida } from '../lib/salir.js';
import { InicioProvider, useInicio } from '../lib/inicio.jsx';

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


// El menú ☰ es «todos los programas»: sale del catálogo que da el servidor
// (ya filtrado por permisos) y cada opción se puede anclar al Inicio.
export default function Layout() {
  return <InicioProvider><LayoutInterno /></InicioProvider>;
}

function LayoutInterno() {
  const { usuario, logout } = useAuth();
  const ini = useInicio();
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
  // Al ingresar, todos los grupos del menú arrancan plegados (recogidos).
  const [abiertos, setAbiertos] = useState(() => new Set());
  const ruta = useLocation().pathname;
  const navegar = useNavigate();
  const cerrarMenu = () => setMenuAbierto(false);

  const alternarGrupo = (grupo) => {
    setAbiertos((prev) => {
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
          <NavLink to="/" end onClick={cerrarMenu} className={({ isActive }) => (isActive ? 'activo' : '')}>
            <span className="menu-ic" aria-hidden="true">🏠</span>Inicio
          </NavLink>
          {!ini.cargado && (ini.errorCarga ? (
            <div className="menu-error">
              No se pudo cargar el menú ({ini.errorCarga}). Revisa tu internet y toca «Reintentar».
              <button type="button" onClick={ini.cargar}>Reintentar</button>
            </div>
          ) : <div className="menu-error">Cargando el menú…</div>)}
          {ini.grupos.map((g) => {
            const visibles = ini.catalogo.filter((m) => m.grupo === g.grupo);
            if (visibles.length === 0) return null;
            const colapsado = !abiertos.has(g.grupo);
            return (
              <div key={g.grupo} className={`seccion ${colapsado ? 'colapsada' : ''}`}>
                <button
                  type="button"
                  className="grupo"
                  onClick={() => alternarGrupo(g.grupo)}
                  aria-expanded={!colapsado}
                >
                  <span><span className="menu-ic" aria-hidden="true">{g.i}</span>{g.grupo}</span>
                  <span className="chevron" aria-hidden="true">▾</span>
                </button>
                {!colapsado && visibles.map((m) => {
                  const anclado = ini.anclado(m.clave);
                  const texto = <><span className="menu-ic" aria-hidden="true">{m.i}</span>{m.t}</>;
                  return (
                    <div key={m.clave} className="menu-fila">
                      {m.a ? (
                        <NavLink to={m.a} onClick={cerrarMenu} className={({ isActive }) => (isActive ? 'activo' : '')}>{texto}</NavLink>
                      ) : (
                        // Las que abren una ventanita (Energía, Clima…) se abren en el Inicio.
                        <Link to={`/?ver=${m.clave}`} onClick={cerrarMenu}>{texto}</Link>
                      )}
                      <button
                        type="button"
                        className={`menu-anclar ${anclado ? 'anclado' : ''}`}
                        onClick={() => (anclado ? ini.quitar(m.clave) : ini.anclar(m.clave))}
                        aria-label={anclado ? `Quitar «${m.t}» del inicio` : `Anclar «${m.t}» al inicio`}
                        title={anclado ? 'Quitar del inicio' : 'Anclar al inicio'}
                      >
                        {anclado ? '📌 Quitar' : '📌 Anclar'}
                      </button>
                    </div>
                  );
                })}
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
