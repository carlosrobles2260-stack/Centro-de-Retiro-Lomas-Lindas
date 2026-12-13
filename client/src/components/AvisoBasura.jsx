// «La basura va por tu calle»: el residente marca su casa una vez y recibe un
// aviso en el celular cuando la moto de la basura (con GPS) pasa cerca.
import { useEffect, useState } from 'react';
import IconoCamionBasura from './IconoCamionBasura.jsx';
import { api } from '../lib/api.js';
import { ActivarNotificaciones } from './Avisos.jsx';

const horaDe = (ts) => {
  if (!ts) return '';
  const s = String(ts);
  const d = new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return isNaN(d) ? '' : d.toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' });
};

// Pide la ubicación del celular y explica qué hacer si no se puede.
function ubicacionActual() {
  return new Promise((resolver, rechazar) => {
    if (!navigator.geolocation) return rechazar(new Error('Este celular no permite compartir la ubicación desde el navegador. Abre la app en Chrome e inténtalo de nuevo.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolver({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      (e) => rechazar(new Error(e.code === 1
        ? 'La app no tiene permiso para ver tu ubicación. Toca el candado 🔒 junto a la dirección (o Ajustes del celular → Apps → Chrome) → Ubicación → Permitir, y vuelve a tocar el botón.'
        : 'No se pudo leer la ubicación. Activa la ubicación (GPS) del celular, sal al frente de tu casa y vuelve a tocar el botón.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export default function AvisoBasura() {
  const [d, setD] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState(null);
  const cargar = () => api.get('/mi-cuenta/basura').then(setD).catch((e) => setMsg({ ok: false, t: e.message }));
  useEffect(() => { cargar(); }, []);

  async function marcarCasa() {
    setOcupado(true); setMsg(null);
    try {
      const u = await ubicacionActual();
      await api.put('/mi-cuenta/basura', u);
      setMsg({ ok: true, t: '✓ Listo. Guardamos la ubicación de tu casa.' });
      await cargar();
    } catch (e) { setMsg({ ok: false, t: e.message }); } finally { setOcupado(false); }
  }
  async function desactivar() {
    if (!window.confirm('¿Dejar de recibir el aviso de la basura? Se borra la ubicación de tu casa.')) return;
    setOcupado(true); setMsg(null);
    try { await api.del('/mi-cuenta/basura'); await cargar(); } catch (e) { setMsg({ ok: false, t: e.message }); } finally { setOcupado(false); }
  }

  if (!d) return <div className="card">{msg ? <p className="error">{msg.t}</p> : <div className="cargando">Cargando…</div>}</div>;
  return (
    <div className="card basura">
      <h3><IconoCamionBasura /> La basura va por tu calle</h3>
      <p className="descripcion" style={{ marginTop: 0 }}>Te avisamos en el celular cuando la moto de la basura esté a menos de <strong>{d.radio_m} metros</strong> de tu casa, para que saques tu funda a tiempo. Un aviso al día, de 6:00 a. m. a 7:00 p. m.</p>
      {d.activo ? (
        <>
          <div className="basura-ok">✅ Aviso activado para tu casa.</div>
          {d.paso_hoy && <div className="basura-hoy">🚛 Hoy pasó cerca de tu casa a las <strong>{horaDe(d.paso_hoy)}</strong></div>}
          <div className="pie-modal" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
            <button type="button" className="secundario" onClick={marcarCasa} disabled={ocupado}>📍 Corregir la ubicación de mi casa</button>
            <button type="button" className="secundario" onClick={desactivar} disabled={ocupado}>Desactivar</button>
          </div>
        </>
      ) : (
        <>
          <p className="basura-paso"><strong>Hazlo estando en tu casa</strong> (mejor en el frente o el patio) y toca:</p>
          <button type="button" className="basura-boton" onClick={marcarCasa} disabled={ocupado}>{ocupado ? 'Buscando tu ubicación…' : '📍 Estoy en mi casa: avisarme de la basura'}</button>
          <p className="descripcion">El celular te pedirá permiso para ver tu ubicación: toca «Permitir». Solo se guarda el punto de tu casa, para este aviso.</p>
        </>
      )}
      {msg && <p className={msg.ok ? 'basura-ok' : 'error'}>{msg.t}</p>}
      {d.activo && <ActivarNotificaciones compacto />}
      {!d.gps.conectado && (
        <p className="descripcion basura-nota">ℹ️ El GPS de la moto de la basura todavía no está enviando su ubicación a la app. Deja el aviso activado: empezará a llegarte en cuanto la administración lo conecte.</p>
      )}
    </div>
  );
}

// Inicio del portal: invitación a activar el aviso (se oculta si ya está activo o si la cierra).
export function TarjetaBasuraInicio({ alAbrir }) {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    let cerrada = false;
    try { cerrada = localStorage.getItem('basura_tarjeta_cerrada') === '1'; } catch { /* sin almacenamiento */ }
    if (cerrada) return;
    api.get('/mi-cuenta/basura').then((d) => setMostrar(!d.activo)).catch(() => {});
  }, []);
  if (!mostrar) return null;
  const cerrar = () => { try { localStorage.setItem('basura_tarjeta_cerrada', '1'); } catch { /* */ } setMostrar(false); };
  return (
    <div className="card basura-inicio">
      <button type="button" className="basura-cerrar" aria-label="Cerrar" onClick={cerrar}>✕</button>
      <strong><IconoCamionBasura /> ¿Te avisamos cuando pase la basura por tu calle?</strong>
      <p className="descripcion" style={{ margin: '4px 0 8px' }}>Un aviso en el celular para sacar tu funda a tiempo.</p>
      <button type="button" onClick={alAbrir}>Activar el aviso</button>
    </div>
  );
}
