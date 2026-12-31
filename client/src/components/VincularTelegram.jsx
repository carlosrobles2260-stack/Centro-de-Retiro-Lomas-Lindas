import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Tarjeta para vincular Telegram: así, si la persona olvida su contraseña, el
// bot de Lomas Lindas le manda el enlace para crear una nueva (sin correo ni SMS).
// Solo aparece si el bot está configurado y la cuenta todavía no está vinculada.
const CLAVE_LUEGO = 'tg-vincular-luego';

export default function VincularTelegram() {
  const [e, setE] = useState(null);
  const [abriendo, setAbriendo] = useState(false);
  const [error, setError] = useState(null);
  const [oculto, setOculto] = useState(() => {
    try { return Number(localStorage.getItem(CLAVE_LUEGO) || 0) > Date.now(); } catch { return false; }
  });

  useEffect(() => { api.get('/telegram/mio').then(setE).catch(() => {}); }, []);

  if (!e?.activo || e.vinculado || oculto) return null;

  async function vincular() {
    setAbriendo(true); setError(null);
    try {
      const r = await api.post('/telegram/vincular', {});
      window.location.href = r.enlace; // abre Telegram; allí se toca «Iniciar»
    } catch (err) { setError(err.message); setAbriendo(false); }
  }
  function luego() {
    try { localStorage.setItem(CLAVE_LUEGO, String(Date.now() + 7 * 864e5)); } catch { /* */ }
    setOculto(true);
  }

  return (
    <div className="card tg-vincular">
      <div className="tg-ico" aria-hidden="true">📲</div>
      <div style={{ flex: 1 }}>
        <strong>Vincule su Telegram</strong>
        <p>Si algún día olvida su contraseña, el bot de Lomas Lindas le manda por Telegram el enlace para crear una nueva. Se hace una sola vez.</p>
        {error && <p className="error">{error}</p>}
        <div className="tg-botones">
          <button type="button" onClick={vincular} disabled={abriendo}>{abriendo ? 'Abriendo Telegram...' : 'Vincular Telegram'}</button>
          <button type="button" className="secundario" onClick={luego}>Ahora no</button>
        </div>
        <p className="tg-nota">Se abre Telegram: toque <b>«Iniciar»</b> y listo.</p>
      </div>
    </div>
  );
}
