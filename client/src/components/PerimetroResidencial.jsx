// Perímetro del residencial: la oficina o el supervisor lo dibuja una vez sobre
// la foto satelital, tocando las esquinas del muro/límite. Las rondas del
// personal de seguridad solo se registran con el celular dentro de esta zona.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api.js';

const CENTRO = [18.566, -70.1226]; // Lomas Lindas, Pedro Brand (centro del recorrido de la patrulla)

// Índice donde insertar un punto nuevo: después del vértice del borde más cercano.
function bordeMasCercano(puntos, [lat, lng]) {
  const k = Math.cos((lat * Math.PI) / 180);
  const xy = puntos.map(([a, b]) => [(b - lng) * k, a - lat]);
  let mejor = 0; let dist = Infinity;
  for (let i = 0; i < xy.length; i++) {
    const [ax, ay] = xy[i]; const [bx, by] = xy[(i + 1) % xy.length]; const dx = bx - ax; const dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, (-ax * dx - ay * dy) / (dx * dx + dy * dy))) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < dist) { dist = d; mejor = i + 1; }
  }
  return mejor;
}
const icono = (primero) => L.divIcon({ className: `per-vertice ${primero ? 'primero' : ''}`, iconSize: [16, 16] });

function Editor({ inicial, onGuardado, onCerrar }) {
  const caja = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const [puntos, setPuntosEstado] = useState(inicial);
  const actuales = useRef(inicial);
  const historial = useRef([]);
  // Cada cambio guarda el anterior para poder deshacerlo.
  const setPuntos = (f) => {
    const nuevo = typeof f === 'function' ? f(actuales.current) : f;
    historial.current.push(actuales.current);
    actuales.current = nuevo;
    setPuntosEstado(nuevo);
  };
  function deshacer() {
    const prev = historial.current.pop();
    if (!prev) return;
    actuales.current = prev;
    setPuntosEstado(prev);
  }
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [recorridos, setRecorridos] = useState(0);

  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: true }).setView(CENTRO, 16);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imágenes © Esri', maxZoom: 19,
    }).addTo(m);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, opacity: 0.8 }).addTo(m);
    // Recorridos GPS de la patrulla (últimos 30 días): guía para trazar el límite.
    api.get('/rondas/recorridos').then((r) => {
      if (!mapa.current || !r?.puntos?.length) return;
      const g = L.layerGroup().addTo(m);
      r.puntos.forEach((p) => L.circleMarker(p, { radius: 2, stroke: false, fillColor: '#39ff6a', fillOpacity: 0.85, interactive: false }).addTo(g));
      setRecorridos(r.puntos.length);
      if (inicial.length < 3) m.fitBounds(L.latLngBounds(r.puntos), { padding: [30, 30] });
    }).catch(() => {});
    capa.current = L.layerGroup().addTo(m);
    // Tocar el mapa agrega una esquina: al final mientras se dibuja, o en el
    // borde más cercano si la figura ya está hecha (para afinar el contorno).
    m.on('click', (e) => setPuntos((p) => {
      const nuevo = [Math.round(e.latlng.lat * 1e6) / 1e6, Math.round(e.latlng.lng * 1e6) / 1e6];
      if (p.length < 3) return [...p, nuevo];
      const i = bordeMasCercano(p, nuevo);
      return [...p.slice(0, i), nuevo, ...p.slice(i)];
    }));
    if (inicial.length >= 3) m.fitBounds(L.latLngBounds(inicial), { padding: [30, 30] });
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = capa.current; if (!c) return;
    c.clearLayers();
    if (puntos.length >= 3) L.polygon(puntos, { color: '#ffd400', weight: 3, fillOpacity: 0.15 }).addTo(c);
    else if (puntos.length === 2) L.polyline(puntos, { color: '#ffd400', weight: 3 }).addTo(c);
    // Cada esquina se puede arrastrar para ajustarla.
    puntos.forEach((p, i) => {
      const mk = L.marker(p, { icon: icono(i === 0), draggable: true, autoPan: true }).addTo(c);
      mk.on('dragend', () => {
        const { lat, lng } = mk.getLatLng();
        setPuntos((ps) => ps.map((q, j) => (j === i ? [Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6] : q)));
      });
    });
  }, [puntos]);

  function miUbicacion() {
    navigator.geolocation?.getCurrentPosition(
      (p) => mapa.current?.setView([p.coords.latitude, p.coords.longitude], 18),
      () => setError('No se pudo obtener su ubicación.'),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  async function guardar() {
    setGuardando(true); setError(null);
    try { const r = await api.put('/rondas/perimetro', { puntos }); onGuardado(r.puntos); }
    catch (e) { setError(e.message); setGuardando(false); }
  }

  return (
    <div className="modal-fondo per-fondo" onClick={onCerrar}>
      <div className="modal per-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Perímetro del residencial</h3>
        <p className="descripcion" style={{ margin: '0 0 8px' }}>
          {inicial.length >= 3
            ? <>Para ajustar el límite, <b>arrastre las esquinas</b> amarillas. Tocar el mapa agrega una esquina en el borde más cercano.</>
            : <>Toque en el mapa las <b>esquinas del límite</b> del residencial, una tras otra, dando la vuelta completa. No hace falta cerrar la figura: se cierra sola.</>}
        </p>
        {recorridos > 0 && <p className="per-guia">🟢 Los puntos verdes son los recorridos GPS de la patrulla del último mes: deje todas las calles patrulladas <b>dentro</b> de la figura.</p>}
        <div ref={caja} className="per-mapa" />
        <div className="per-barra">
          <span>{puntos.length} {puntos.length === 1 ? 'punto' : 'puntos'}{puntos.length > 0 && puntos.length < 3 ? ' · faltan ' + (3 - puntos.length) : ''}</span>
          <button type="button" className="secundario chico" onClick={deshacer} disabled={!historial.current.length}>↶ Deshacer</button>
          <button type="button" className="secundario chico" onClick={() => { if (confirm('¿Borrar todos los puntos?')) setPuntos([]); }} disabled={!puntos.length}>Borrar</button>
          <button type="button" className="secundario chico" onClick={miUbicacion}>📍 Dónde estoy</button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="button" onClick={guardar} disabled={guardando || (puntos.length > 0 && puntos.length < 3)}>{guardando ? 'Guardando...' : 'Guardar perímetro'}</button>
        </div>
      </div>
    </div>
  );
}

export default function PerimetroResidencial({ puntos, onCambio, puedeDibujar }) {
  const [abierto, setAbierto] = useState(false);
  const definido = puntos.length >= 3;
  if (!puedeDibujar && definido) {
    return <p className="per-nota">📍 Las rondas se registran con la ubicación de su celular, <b>dentro del residencial</b>.</p>;
  }
  if (!puedeDibujar) return null;
  return (
    <div className={`card per-card ${definido ? '' : 'falta'}`}>
      <div>
        <strong>📍 Perímetro del residencial</strong>
        <p>{definido
          ? <>Dibujado ({puntos.length} puntos). Las rondas del personal de seguridad solo se registran con el celular dentro de esta zona.</>
          : <>Falta dibujarlo. Mientras tanto, las rondas guardan la ubicación del celular pero <b>no se valida</b> que estén dentro del residencial.</>}</p>
      </div>
      <button type="button" className={definido ? 'secundario' : ''} onClick={() => setAbierto(true)}>{definido ? 'Ver o cambiar' : 'Dibujar perímetro'}</button>
      {abierto && <Editor inicial={puntos} onCerrar={() => setAbierto(false)} onGuardado={(p) => { onCambio(p); setAbierto(false); }} />}
    </div>
  );
}
