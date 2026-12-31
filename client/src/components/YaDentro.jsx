import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { horaAhoraRD, horaRDaISO } from './PedirHora.jsx';

// «Ya está dentro» (13-dic-2026): el invitado está dentro pero su entrada no
// se registró (llegó en el carro de otro invitado, o la garita estuvo sin
// sistema). Se elige con quién entró y a qué hora; no abre la barrera.

// Fecha del servidor → «HH:MM» en hora de RD.
function hhmmRD(f) {
  const s = String(f || '');
  const t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return Number.isNaN(t.getTime()) ? null : t.toLocaleTimeString('en-GB', { timeZone: 'America/Santo_Domingo', hour: '2-digit', minute: '2-digit', hour12: false });
}

// «» si fue hoy; «el 10 dic. » si fue otro día.
function diaDe(f) {
  const s = String(f || '');
  const t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  const z = { timeZone: 'America/Santo_Domingo' };
  if (Number.isNaN(t.getTime()) || t.toLocaleDateString('en-CA', z) === new Date().toLocaleDateString('en-CA', z)) return '';
  return `el ${t.toLocaleDateString('es-DO', { ...z, day: 'numeric', month: 'short' })} `;
}

export default function YaDentro({ persona, onCerrar, onListo }) {
  const [datos, setDatos] = useState(null);
  const [con, setCon] = useState(''); // id del invitado con quien entró; 'solo' = sin registrarse
  const [hora, setHora] = useState(null); // null = ahora
  const [acomp, setAcomp] = useState(0);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api.get(`/acceso/visitante/${persona.id}/con-quien`).then(setDatos).catch((e) => setError(e.message));
  }, [persona.id]);

  function elegir(valor) {
    setCon(valor);
    // Si entró con otro invitado, lo normal es que entraran a la misma hora.
    const c = datos?.companeros.find((x) => String(x.id) === String(valor));
    setHora(c ? hhmmRD(c.entrada) : null);
  }

  async function guardar() {
    if (!con) { setError('Elige con quién entró, o «Entró sin registrarse».'); return; }
    setGuardando(true); setError(null);
    try {
      await api.post(`/acceso/visitante/${persona.id}/ya-dentro`, {
        con: con === 'solo' ? null : Number(con),
        hora: !hora || hora === horaAhoraRD() ? null : horaRDaISO(hora),
        acompanantes: acomp,
      });
      onListo();
    } catch (e) { setError(e.message); setGuardando(false); }
  }

  const max = datos?.invitado.acompanantes || 0;
  return (
    <div className="modal-fondo ph-fondo" role="dialog" aria-modal="true" onClick={onCerrar}>
      <div className="modal ph-modal yd-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{persona.nombre} ya está dentro</h3>
        <p className="ph-texto">Su entrada no quedó registrada. Anótala aquí (no abre el brazo).</p>
        {!datos && !error && <p className="ph-texto">Cargando…</p>}
        {datos && (
          <>
            <p className="ph-label">¿Cómo entró?</p>
            <div className="yd-opciones">
              {datos.companeros.map((c) => (
                <label key={c.id} className={`yd-opcion ${String(con) === String(c.id) ? 'sel' : ''}`}>
                  <input type="radio" name="yd-con" checked={String(con) === String(c.id)} onChange={() => elegir(c.id)} />
                  <span>🚗 En el carro de <b>{c.nombre}</b><small>entró {diaDe(c.entrada)}a las {c.entro_a}</small></span>
                </label>
              ))}
              <label className={`yd-opcion ${con === 'solo' ? 'sel' : ''}`}>
                <input type="radio" name="yd-con" checked={con === 'solo'} onChange={() => elegir('solo')} />
                <span>Entró sin registrarse<small>sola/o, a pie, o la garita estaba sin sistema</small></span>
              </label>
            </div>
            {datos.companeros.length === 0 && <p className="ph-nota">Ningún otro invitado de este propietario figura dentro ahora.</p>}

            <label className="ph-label" htmlFor="yd-hora" style={{ marginTop: 12 }}>¿A qué hora entró?</label>
            <div className="ph-fila">
              <input id="yd-hora" type="time" value={hora || horaAhoraRD()} onChange={(e) => setHora(e.target.value || null)} />
              {hora && <button type="button" className="secundario" onClick={() => setHora(null)}>Ahora</button>}
            </div>
            <p className="ph-nota">{hora ? 'Se anota con esa hora.' : 'Se anota con la hora actual. Si entró antes, pon la hora real.'}</p>

            {max > 0 && (
              <>
                <label className="ph-label" style={{ marginTop: 12 }}>¿Cuántos acompañantes entraron con ella/él? (autorizó {max})</label>
                <div className="porton-acomp-contador yd-contador">
                  <button type="button" aria-label="Uno menos" onClick={() => setAcomp((n) => Math.max(0, n - 1))} disabled={acomp <= 0}>−</button>
                  <span>{acomp}</span>
                  <button type="button" aria-label="Uno más" onClick={() => setAcomp((n) => Math.min(max, n + 1))} disabled={acomp >= max}>+</button>
                </div>
              </>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="button" onClick={guardar} disabled={guardando || !datos}>{guardando ? 'Guardando…' : 'Registrar entrada'}</button>
        </div>
      </div>
    </div>
  );
}
