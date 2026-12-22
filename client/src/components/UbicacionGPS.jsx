// Botón «📍 Adjuntar mi ubicación»: toma la posición GPS del celular para que
// la patrulla llegue directo al lugar. valor = { lat, lng, precision } o null.
import { useEffect, useRef, useState } from 'react';

export const enlaceMapa = (lat, lng) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const enlaceComoLlegar = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

export default function UbicacionGPS({ valor, onChange, automatico = false }) {
  const [estado, setEstado] = useState(null); // null | 'buscando' | mensaje de error
  const pedido = useRef(false);

  function tomar() {
    if (!navigator.geolocation) { setEstado('Este equipo no permite compartir la ubicación.'); return; }
    setEstado('buscando');
    navigator.geolocation.getCurrentPosition(
      (p) => { onChange({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) }); setEstado(null); },
      (e) => setEstado(e.code === 1
        ? 'Permite el acceso a la ubicación (🔒 junto a la dirección → Ubicación → Permitir) y vuelve a intentarlo.'
        : 'No se pudo obtener la ubicación. Sal a un lugar abierto, activa el GPS del celular y vuelve a intentarlo.'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }
    );
  }
  // Si se marca como urgente, se pide la ubicación sola una vez.
  useEffect(() => { if (automatico && !valor && !pedido.current) { pedido.current = true; tomar(); } }, [automatico]);

  if (valor) {
    return (
      <div className="gps-ok">
        <span>✅ Ubicación adjuntada{valor.precision != null ? ` (precisión ±${valor.precision} m)` : ''}</span>
        <a href={enlaceMapa(valor.lat, valor.lng)} target="_blank" rel="noreferrer">Ver en el mapa</a>
        <button type="button" className="av-link" onClick={() => onChange(null)}>Quitar</button>
        {valor.precision > 100 && <small>La precisión es baja: si puedes, sal al aire libre y toca «Actualizar».</small>}
        <button type="button" className="av-link" onClick={tomar}>Actualizar</button>
      </div>
    );
  }
  return (
    <div>
      <button type="button" className="gps-boton" onClick={tomar} disabled={estado === 'buscando'}>
        {estado === 'buscando' ? '📡 Buscando tu ubicación…' : '📍 Adjuntar mi ubicación'}
      </button>
      {estado && estado !== 'buscando' && <p className="dic-aviso">{estado}</p>}
    </div>
  );
}
