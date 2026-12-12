// Pantalla para patrulleros y jefes de garita fuera de su turno: la app solo
// se abre durante el servicio (30 min antes del turno hasta 1 h después).
// Muestra cuándo le toca y se abre sola cuando llega la hora.
import { useEffect } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { EnlaceVisor } from '../components/Visor.jsx';

const PUESTOS = { supervisor: 'Supervisor', jefe_garita: 'Jefe de garita', patrulla: 'Patrulla', otro: 'Otro puesto' };
const h12 = (h) => { const [H, M] = String(h || '').split(':').map(Number); return Number.isFinite(H) ? `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'a. m.' : 'p. m.'}` : h; };
const horaDe = (ms) => new Date(ms).toLocaleTimeString('es-DO', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Santo_Domingo' });
const fechaRD = (ms) => new Date(ms - 4 * 3600 * 1000).toISOString().slice(0, 10);

function cuando(fecha) {
  const hoy = fechaRD(Date.now());
  const manana = fechaRD(Date.now() + 864e5);
  if (fecha === hoy) return 'Hoy';
  if (fecha === manana) return 'Mañana';
  const t = new Date(fecha + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export default function FueraDeTurno() {
  const { usuario, logout, recargarUsuario } = useAuth();
  const p = usuario?.fuera_de_turno?.proximo;
  const guia = usuario?.rol === 'patrullero' ? '/guia-patrullero.html' : '/guia-jefe-garita.html';

  // Se vuelve a revisar cada minuto: al llegar la hora, la app se abre sola.
  useEffect(() => {
    const id = setInterval(() => { recargarUsuario().catch(() => {}); }, 60 * 1000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const noche = (p?.hora_inicio || '') >= '18:00';
  return (
    <div className="login-wrap">
      <div className="login-card fuera-turno">
        <img src="/logo.png" alt="Lomas Lindas · Centro de Retiro" className="login-logo" />
        <h2>No está de servicio</h2>
        <p className="ft-sub">Hola, {String(usuario?.nombre || '').split(' ')[0]}. La app se abre <b>durante su turno</b>.</p>
        {p ? (
          <div className={`ft-turno ${noche ? 'noche' : ''}`}>
            <span className="ft-ic" aria-hidden="true">{noche ? '🌙' : '☀️'}</span>
            <div>
              <small>Su próximo turno</small>
              <strong>{cuando(p.fecha)} · {noche ? 'Noche' : 'Día'}</strong>
              <span>{h12(p.hora_inicio)} – {h12(p.hora_fin)} · {PUESTOS[p.puesto] || '—'}</span>
            </div>
          </div>
        ) : (
          <p className="ft-sub">No tiene turnos programados en las próximas semanas. Consulte con su supervisor.</p>
        )}
        {p?.desde && <p className="ft-nota">Podrá entrar desde las <b>{horaDe(p.desde)}</b></p>}
        <button type="button" onClick={() => recargarUsuario().catch(() => {})}>Volver a intentar</button>
        <EnlaceVisor className="enlace-texto" href={guia} titulo="Mi guía">📘 Leer mi guía</EnlaceVisor>
        <button type="button" className="enlace-texto" onClick={logout}>Cerrar sesión</button>
        <p className="ft-nota">¿Le llamaron para cubrir un turno? Pida al supervisor que lo registre en Turnos: la app se abrirá en ese horario.</p>
      </div>
    </div>
  );
}
