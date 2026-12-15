// Temas sensibles (religión y política). Vienen activados: el residente puede
// apagarlos en Mi perfil → Mis preferencias, y entonces no ve esas actividades
// y avisos ni le llegan sus notificaciones.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

export const TEMAS = {
  religion: { i: '⛪', t: 'Religión', largo: 'Actividades religiosas', desc: 'Misas, celebraciones de la capilla y otras actividades de la iglesia.' },
  politica: { i: '🗳️', t: 'Política', largo: 'Actividades políticas', desc: 'Elecciones, planchas, campañas y otros temas políticos.' },
};

// Tarjeta de Mi perfil con un interruptor por tema.
export function PreferenciasTemas() {
  const [pref, setPref] = useState(null);
  const [guardando, setGuardando] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => { api.get('/temas').then((r) => setPref(r.preferencias)).catch(() => setPref(null)); }, []);
  if (!pref) return null;

  async function cambiar(tema, ver) {
    setGuardando(tema); setError(null);
    setPref((p) => ({ ...p, [tema]: ver ? 1 : 0 }));
    try { const r = await api.put('/temas', { tema, ver }); setPref(r.preferencias); }
    catch (e) { setError(e.message); setPref((p) => ({ ...p, [tema]: ver ? 0 : 1 })); }
    finally { setGuardando(null); }
  }

  return (
    <div className="card">
      <h4 className="mc-perfil-tit">Mis preferencias</h4>
      <p className="descripcion" style={{ marginTop: 0 }}>Elige qué actividades y avisos quieres ver en tu portal. Si apagas uno, tampoco te llegan sus notificaciones.</p>
      {Object.entries(TEMAS).map(([k, v]) => (
        <label key={k} className="tema-pref">
          <span className="tema-pref-txt">
            <strong>{v.i} {v.largo}</strong>
            <small>{v.desc}</small>
          </span>
          <input type="checkbox" role="switch" className="interruptor" checked={pref[k] !== 0}
            disabled={guardando === k} onChange={(e) => cambiar(k, e.target.checked)}
            aria-label={`Ver ${v.largo.toLowerCase()}`} />
        </label>
      ))}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

// Nota en la Agenda cuando hay actividades ocultas por las preferencias.
export function NotaTemasOcultos({ alCambiar }) {
  const [ocultas, setOcultas] = useState(null);
  useEffect(() => { api.get('/temas').then((r) => setOcultas(r.ocultas)).catch(() => {}); }, []);
  const temas = Object.entries(ocultas || {}).filter(([, n]) => n > 0).map(([k]) => TEMAS[k]?.t.toLowerCase()).filter(Boolean);
  if (!temas.length) return null;
  return (
    <p className="descripcion tema-nota">
      🙈 No ves las actividades de {temas.join(' ni de ')} porque las desactivaste.{' '}
      {alCambiar && <button type="button" className="av-link" onClick={alCambiar}>Cambiar en Mi perfil</button>}
    </p>
  );
}
