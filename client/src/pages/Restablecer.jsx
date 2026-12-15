import { useEffect, useState } from 'react';
import { api, setToken } from '../lib/api.js';
import CampoPassword from '../components/CampoPassword.jsx';

// Página pública para crear la contraseña a partir de un enlace:
// - el enlace de primer acceso que entrega la oficina (WhatsApp, QR, tarjeta), o
// - el enlace de «olvidé mi contraseña» que llega por correo.
// Lee el token de la dirección: /restablecer?token=...
// Al guardar, la persona queda dentro de la plataforma: no tiene que escribir
// su usuario ni ninguna clave temporal en el celular.
export default function Restablecer() {
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [cuenta, setCuenta] = useState(null); // { nombre, email, invitacion }
  const [errorEnlace, setErrorEnlace] = useState(token ? null : 'Falta el código del enlace. Pide uno nuevo a la oficina o usa «¿Olvidaste tu contraseña?» en la pantalla de inicio de sesión.');
  const [password, setPassword] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (!token) return;
    api.get(`/auth/enlace?token=${encodeURIComponent(token)}`)
      .then(setCuenta)
      .catch((e) => setErrorEnlace(e.message));
  }, [token]);

  async function enviar(e) {
    e.preventDefault();
    setError(null);
    if (password.length < 6) { setError('La contraseña debe tener al menos 6 caracteres.'); return; }
    if (password !== confirmar) { setError('Las contraseñas no coinciden.'); return; }
    setCargando(true);
    try {
      const r = await api.post('/auth/restablecer', { token, password });
      // Entra directamente con la sesión que devuelve el servidor.
      if (r.token) setToken(r.token);
      window.location.replace('/');
    } catch (e) {
      setError(e.message);
      setCargando(false);
    }
  }

  const primerNombre = String(cuenta?.nombre || '').trim().split(/\s+/)[0];

  return (
    <div className="login-wrap">
      <div className="login-card">
        <img src="/logo.png" alt="Lomas Lindas · Centro de Retiro" className="login-logo" />

        {errorEnlace ? (
          <>
            <p className="sub" style={{ textAlign: 'center' }}>Enlace no válido</p>
            <p className="error">{errorEnlace}</p>
            <a href="/" className="boton-bloque">Ir a iniciar sesión</a>
          </>
        ) : !cuenta ? (
          <div className="cargando">Verificando el enlace…</div>
        ) : (
          <form onSubmit={enviar}>
            <p className="sub" style={{ textAlign: 'center' }}>
              {cuenta.invitacion ? `¡Bienvenido(a), ${primerNombre}!` : 'Crear nueva contraseña'}
            </p>
            <p style={{ textAlign: 'center', color: 'var(--texto-suave)', marginTop: 0 }}>
              {cuenta.invitacion
                ? 'Crea tu contraseña para entrar a la plataforma. Úsala de ahora en adelante junto con tu usuario.'
                : `Hola ${primerNombre}: crea tu nueva contraseña.`}
            </p>
            <div className="campo">
              <label>Tu usuario</label>
              {/* Va en el formulario para que el celular guarde usuario y contraseña juntos. */}
              <input type="email" name="username" autoComplete="username" value={cuenta.email} readOnly />
            </div>
            <div className="campo">
              <label>Nueva contraseña</label>
              <CampoPassword name="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus minLength={6} />
            </div>
            <div className="campo">
              <label>Repetir contraseña</label>
              <input type="password" autoComplete="new-password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)} required />
            </div>
            <button type="submit" disabled={cargando}>{cargando ? 'Guardando...' : 'Guardar y entrar'}</button>
            {error && <p className="error">{error}</p>}
            <a href="/" className="link-bloque">Ya tengo contraseña: iniciar sesión</a>
          </form>
        )}
      </div>
    </div>
  );
}
