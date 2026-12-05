// Tarjeta «Tu próximo turno» para el personal con ficha de empleado
// (jefe de garita, patrullero, supervisor). No muestra nada si no tiene turnos.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { hoyLocal } from '../lib/format.jsx';

const PUESTOS = { supervisor: 'Supervisor', jefe_garita: 'Jefe de garita', patrulla: 'Patrulla', otro: 'Otro puesto' };
const h12 = (h) => { const [H, M] = String(h || '').split(':').map(Number); return Number.isFinite(H) ? `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'a. m.' : 'p. m.'}` : h; };
const masDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export default function MiProximoTurno() {
  const [t, setT] = useState(undefined);
  useEffect(() => {
    (async () => {
      const yo = await api.get('/empleados/yo').catch(() => null);
      if (!yo) return setT(null);
      const hoy = hoyLocal();
      const lista = await api.get(`/turnos?desde=${masDias(hoy, -1)}&hasta=${masDias(hoy, 14)}`).catch(() => []);
      const ahora = new Date();
      // Un turno sigue vigente hasta su hora de fin (la noche termina al día siguiente).
      const fin = (x) => { const d = new Date(`${x.fecha}T${x.hora_fin}:00`); if (x.hora_fin <= x.hora_inicio) d.setDate(d.getDate() + 1); return d; };
      const mios = lista.filter((x) => x.empleado_id === yo.id && x.estado !== 'cancelado' && fin(x) > ahora)
        .sort((a, b) => (a.fecha + a.hora_inicio).localeCompare(b.fecha + b.hora_inicio));
      setT(mios[0] || null);
    })();
  }, []);
  if (!t) return null;
  const hoy = hoyLocal();
  const inicio = new Date(`${t.fecha}T${t.hora_inicio}:00`);
  const enCurso = inicio <= new Date();
  const cuando = enCurso ? 'Ahora, en turno' : t.fecha === hoy ? 'Hoy' : t.fecha === masDias(hoy, 1) ? 'Mañana'
    : new Date(t.fecha + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
  const noche = (t.hora_inicio || '') >= '18:00';
  return (
    <Link to="/turnos" className={`card mi-turno ${noche ? 'noche' : ''} ${enCurso ? 'en-curso' : ''}`}>
      <span className="mi-turno-ic" aria-hidden="true">{noche ? '🌙' : '☀️'}</span>
      <span className="mi-turno-txt">
        <small>{enCurso ? '🟢 Turno en curso' : '🕒 Tu próximo turno'}</small>
        <strong>{cuando.charAt(0).toUpperCase() + cuando.slice(1)} · {noche ? 'Noche' : 'Día'}</strong>
        <span>{h12(t.hora_inicio)} – {h12(t.hora_fin)} · {PUESTOS[t.puesto] || '—'}</span>
      </span>
      <span className="mi-turno-ir" aria-hidden="true">›</span>
    </Link>
  );
}
