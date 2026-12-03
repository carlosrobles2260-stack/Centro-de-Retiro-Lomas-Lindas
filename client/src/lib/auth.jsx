import { createContext, useContext, useEffect, useState } from 'react';
import { api, setToken, getToken } from './api.js';

const AuthContext = createContext(null);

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
      .then((d) => setUsuario(d.usuario))
      .catch(() => setToken(null))
      .finally(() => setCargando(false));
  }, []);

  async function login(email, password, recordar = true) {
    const { token, usuario } = await api.post('/auth/login', { email, password, recordar });
    setToken(token);
    setUsuario(usuario);
  }

  function logout() {
    setToken(null);
    setUsuario(null);
  }

  // Vuelve a leer el usuario del servidor (p. ej. tras cambiar la contraseña).
  async function recargarUsuario() {
    const d = await api.get('/auth/me');
    setUsuario(d.usuario);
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
