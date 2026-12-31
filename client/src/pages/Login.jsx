import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { api } from '../lib/api.js';
import CampoPassword from '../components/CampoPassword.jsx';
import { VERSION } from '../lib/version.js';

export default function Login() {
  const { login } = useAuth();
  const [modo, setModo] = useState('login'); // 'login' | 'recuperar'
  // Un enlace o QR puede traer el correo ya puesto (/?email=...): así la
  // persona solo escribe su contraseña en el celular.
  const [emailInicial] = useState(() => new URLSearchParams(window.location.search).get('email') || '');
  const [email, setEmail] = useState(emailInicial);
  const [password, setPassword] = useState('');
  const [recordar, setRecordar] = useState(true);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [fallos, setFallos] = useState(0); // intentos fallidos: resalta «¿Olvidaste…?»
  const [tg, setTg] = useState(null); // bot de Telegram para recuperar la clave

  useEffect(() => { api.get('/telegram/info').then((r) => r?.activo && setTg(r.bot)).catch(() => {}); }, []);

  async function enviar(e) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      await login(email, password, recordar);
    } catch (e) {
      // Pista extra: una contraseña de menos de 6 caracteres nunca es válida
      // (suele ser el PIN del celular). Se dice cuántos escribió y qué usar.
      const corta = password.length > 0 && password.length < 6
        ? `Escribiste solo ${password.length} caracteres y las contraseñas del sistema tienen 6 o más (¿pusiste el PIN del celular?). `
        : '';
      setError(corta + e.message);
      setFallos((n) => n + 1);
      setCargando(false);
    }
  }

  async function recuperar(e) {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      const r = await api.post('/auth/recuperar', { email });
      setAviso(r.mensaje || 'Si el correo está registrado, te enviamos un enlace para restablecer la contraseña.');
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(false);
    }
  }

  function cambiarModo(nuevo) {
    setModo(nuevo);
    setError(null);
    setAviso(null);
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <img src="/logo.png" alt="Lomas Lindas · Centro de Retiro" className="login-logo" />

        {modo === 'login' ? (
          <form onSubmit={enviar}>
            <p className="sub" style={{ textAlign: 'center' }}>Sistema de gestión del centro de retiro</p>
            <div className="campo">
              {/* Texto libre: las cuentas de la Directiva entran con su usuario
                  del cargo («presidencia», «tesoreria»…), que no es un correo. */}
              <label htmlFor="login-email">Correo electrónico o usuario</label>
              <input id="login-email" name="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus={!emailInicial} />
            </div>
            <div className="campo">
              <label htmlFor="login-password">Contraseña</label>
              <CampoPassword id="login-password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus={!!emailInicial} />
            </div>
            <label className="recordar">
              <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
              <span>Mantener la sesión iniciada en este dispositivo</span>
            </label>
            <button type="submit" disabled={cargando}>{cargando ? 'Ingresando...' : 'Ingresar'}</button>
            {error && <p className="error">{error}</p>}
            <button type="button" className={fallos > 0 ? 'enlace-texto destacado' : 'enlace-texto'} onClick={() => cambiarModo('recuperar')}>
              {fallos > 0 ? '🔑 ¿Olvidaste tu contraseña? Toca aquí para crear una nueva' : '¿Olvidaste tu contraseña?'}
            </button>
            <p className="login-privacidad">🔒 La app anota la fecha y el tiempo de cada entrada. Solo la administración lo ve.</p>
          </form>
        ) : (
          <form onSubmit={recuperar}>
            <p className="sub" style={{ textAlign: 'center' }}>Recuperar contraseña</p>
            {aviso ? (
              <>
                <p className="ok-msg" style={{ textAlign: 'center' }}>{aviso}</p>
                <p style={{ textAlign: 'center', color: 'var(--texto-suave)', fontSize: 15 }}>
                  Revisa tu correo y abre el enlace para crear una nueva contraseña. El enlace es válido por 1 hora.
                </p>
                <p className="recuperar-ayuda">
                  <b>¿No te llega en 5 minutos?</b> Busca en <b>«Correo no deseado»</b> o «Spam» (en Hotmail y Outlook suele caer ahí) y márcalo como «No es correo no deseado».
                  Si tampoco está, pide a la oficina (📞 809-350-4505) un <b>enlace de acceso por WhatsApp</b>: entras sin depender del correo.
                </p>
              </>
            ) : (
              <>
                <p style={{ textAlign: 'center', color: 'var(--texto-suave)', fontSize: 14, margin: '0 0 16px' }}>
                  Escribe tu correo y te enviaremos un enlace para crear una nueva contraseña.
                </p>
                <div className="campo">
                  <label>Correo electrónico</label>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
                </div>
                <button type="submit" disabled={cargando}>{cargando ? 'Enviando...' : 'Enviar enlace'}</button>
                {error && <p className="error">{error}</p>}
              </>
            )}
            {tg && (
              <div className="tg-login">
                <p>¿No tiene correo, o no le llega? <b>Pídala por Telegram.</b></p>
                <a className="boton-tg" href={`https://t.me/${tg}?start=clave`} target="_blank" rel="noopener noreferrer">📲 Recuperar por Telegram</a>
                <p className="tg-login-nota">Se abre el bot: toque <b>«Iniciar»</b>. La primera vez le pedirá compartir su número.</p>
              </div>
            )}
            <button type="button" className="enlace-texto" onClick={() => cambiarModo('login')}>
              ← Volver al inicio de sesión
            </button>
          </form>
        )}
        <p className="login-version">{VERSION}</p>
      </div>
    </div>
  );
}
