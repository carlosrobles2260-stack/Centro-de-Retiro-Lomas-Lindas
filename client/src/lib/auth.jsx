import { createContext, useContext, useEffect, useState } from 'react';
import { api, setToken, getToken } from './api.js';

const AuthContext = createContext(null);

// Último usuario que entró en este celular (para abrir el portal sin internet).
const USUARIO_KEY = 'll_usuario';
function recordarUsuario(u) {
  try {
    if (u) localStorage.setItem(USUARIO_KEY, JSON.stringify(u));
    else localStorage.removeItem(USUARIO_KEY);
  } catch { /* sin almacenamiento */ }
}
function usuarioRecordado() {
  try { return JSON.parse(localStorage.getItem(USUARIO_KEY) || 'null'); } catch { return null; }
}

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);
  // Permisos efectivos del rol: { modulo: { leer, escribir } } (null = aún no cargan).
  const [permisos, setPermisos] = useState(null);

  // Carga los permisos cada vez que cambia el usuario (login, sesión guardada).
  const fueraDeTurno = !!usuario?.fuera_de_turno;
  useEffect(() => {
    if (!usuario || fueraDeTurno) { setPermisos(null); return; }
    if (usuario.rol === 'admin') { setPermisos({}); return; }
    api.get('/permisos/mios').then((r) => setPermisos(r.permisos || {})).catch(() => setPermisos({}));
  }, [usuario?.id, usuario?.rol, fueraDeTurno]);

  // ¿Puede el usuario 'leer' o 'escribir' en el módulo? El admin siempre puede.
  // Un módulo que no está en el catálogo de permisos no se restringe aquí
  // (el servidor sigue siendo quien decide).
  function puede(modulo, accion = 'leer') {
    if (!usuario) return false;
    if (usuario.rol === 'admin') return true;
    if (!permisos) return false;
    const p = permisos[modulo];
    return p ? !!p[accion] : true;
  }
  const veFinanzas = () => puede('facturas') || puede('cuentas_por_cobrar');

  // El servidor avisa que la persona salió de su horario (patrulleros y jefes
  // de garita): la app pasa a la pantalla «No está de servicio».
  useEffect(() => {
    const alSalir = (e) => setUsuario((u) => (u ? { ...u, fuera_de_turno: e.detail || {} } : u));
    window.addEventListener('fuera-de-turno', alSalir);
    return () => window.removeEventListener('fuera-de-turno', alSalir);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setCargando(false);
      return;
    }
    api
      .get('/auth/me')
      .then((d) => { setUsuario(d.usuario); recordarUsuario(d.usuario); })
      .catch((e) => {
        // Sin internet (p. ej. en el portón): se entra con el último usuario
        // guardado en este celular, para que el pase de acceso siga sirviendo.
        // Solo se cierra la sesión si el servidor dijo que no vale.
        const guardado = e?.sinConexion ? usuarioRecordado() : null;
        if (guardado) setUsuario({ ...guardado, sin_conexion: true });
        else if (!e?.sinConexion) setToken(null);
      })
      .finally(() => setCargando(false));
  }, []);

  // Personal con turnos: el rol puede cambiar con la hora (un patrullero que
  // cubre la garita es Jefe de garita solo durante ese turno). La app vuelve a
  // preguntar al volver a la pantalla y cada 5 minutos, y solo actualiza si
  // cambió el rol o el estado del turno.
  const conTurno = ['patrullero', 'jefe_garita', 'seguridad'].includes(usuario?.rol_base || usuario?.rol);
  useEffect(() => {
    if (!conTurno) return undefined;
    const revisar = () => {
      if (document.visibilityState !== 'visible' || !getToken()) return;
      api.get('/auth/me').then((d) => {
        const n = d?.usuario;
        if (!n) return;
        setUsuario((u) => (u && (u.rol !== n.rol || !!u.fuera_de_turno !== !!n.fuera_de_turno) ? n : u));
      }).catch(() => {});
    };
    document.addEventListener('visibilitychange', revisar);
    const reloj = setInterval(revisar, 5 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', revisar); clearInterval(reloj); };
  }, [conTurno]);

  async function login(email, password, recordar = true) {
    const { token, usuario } = await api.post('/auth/login', { email, password, recordar });
    setToken(token);
    setUsuario(usuario);
    recordarUsuario(usuario);
  }

  function logout() {
    setToken(null);
    setUsuario(null);
    recordarUsuario(null);
  }

  // Vuelve a leer el usuario del servidor (p. ej. tras cambiar la contraseña).
  async function recargarUsuario() {
    const d = await api.get('/auth/me');
    setUsuario(d.usuario);
    recordarUsuario(d.usuario);
  }

  return (
    <AuthContext.Provider value={{ usuario, cargando, login, logout, recargarUsuario, puede, veFinanzas }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
