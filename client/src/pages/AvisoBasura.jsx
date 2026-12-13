// Aviso de la basura a mano (pedido de Carlos, 13-dic-2026): como el GPS de
// las motos no transmite bien, la garita o la patrulla toca en el mapa por
// dónde va el camión (o usa el GPS del celular) y la app avisa a las casas
// cercanas. Las calles no tienen nombre en ningún mapa: se usan los puntos de
// las casas que los residentes marcaron. Muy visual y con botones grandes.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api.js';

const CENTRO = [18.566, -70.1226];
const hora = (iso) => new Date(iso).toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' });

// Distancia en metros (fórmula de haversine).
function metros(a, b) {
  const R = 6371000; const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r; const dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default function AvisoBasura() {
  const caja = useRef(null);
  const mapa = useRef(null);
  const capaCasas = useRef(null);
  const capaPunto = useRef(null);
  const [datos, setDatos] = useState(null);
  const [punto, setPunto] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [buscando, setBuscando] = useState(false);

  const cargar = () => api.get('/basura-aviso').then(setDatos).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: true }).setView(CENTRO, 16);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imágenes © Esri', maxZoom: 19,
    }).addTo(m);
    capaCasas.current = L.layerGroup().addTo(m);
    capaPunto.current = L.layerGroup().addTo(m);
    m.on('click', (e) => { setPunto([e.latlng.lat, e.latlng.lng]); setAviso(null); setError(null); });
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; };
  }, []);

  const casas = datos?.casas || [];
  const radio = datos?.radio || 300;
  const cerca = punto ? casas.filter((c) => metros(punto, c) <= radio) : [];

  // Casas (puntos azules; las que reciben el aviso, en amarillo).
  useEffect(() => {
    const c = capaCasas.current; if (!c) return;
    c.clearLayers();
    for (const p of casas) {
      const dentro = punto && metros(punto, p) <= radio;
      L.circleMarker(p, { radius: dentro ? 7 : 5, color: '#fff', weight: 1.5, fillColor: dentro ? '#ffd400' : '#2d8cff', fillOpacity: 0.95, interactive: false }).addTo(c);
    }
    if (casas.length && !punto && mapa.current) mapa.current.fitBounds(L.latLngBounds(casas), { padding: [40, 40], maxZoom: 17 });
  }, [datos, punto]); // eslint-disable-line react-hooks/exhaustive-deps

  // El camión y el círculo de la zona que se avisa.
  useEffect(() => {
    const c = capaPunto.current; if (!c) return;
    c.clearLayers();
    if (!punto) return;
    L.circle(punto, { radius: radio, color: '#ffd400', weight: 2, fillColor: '#ffd400', fillOpacity: 0.15, interactive: false }).addTo(c);
    L.marker(punto, { icon: L.divIcon({ className: 'ab-camion', html: '🚛', iconSize: [40, 40], iconAnchor: [20, 20] }), interactive: false }).addTo(c);
  }, [punto, radio]);

  function aquiEstoy() {
    setError(null); setAviso(null);
    if (!navigator.geolocation) { setError('Este celular no deja usar la ubicación. Toca en el mapa por dónde va el camión.'); return; }
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBuscando(false);
        const nuevo = [p.coords.latitude, p.coords.longitude];
        setPunto(nuevo);
        mapa.current?.setView(nuevo, 17);
      },
      () => { setBuscando(false); setError('No se pudo saber dónde estás. Activa la ubicación del celular, o toca en el mapa por dónde va el camión.'); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  }

  async function mandar(todos) {
    if (todos && !window.confirm(`¿Avisar a las ${casas.length} casas que salió la basura?`)) return;
    setOcupado(true); setError(null); setAviso(null);
    try {
      const r = await api.post('/basura-aviso', todos ? { todos: true } : { lat: punto[0], lng: punto[1] });
      setAviso(r.avisados
        ? `✓ Listo: ${r.avisados} ${r.avisados === 1 ? 'casa avisada' : 'casas avisadas'}.${r.ya_avisados ? ` (${r.ya_avisados} ya tenían el aviso de hoy.)` : ''}`
        : `Esas ${r.en_zona} casas ya recibieron el aviso hoy. No hace falta mandarlo otra vez.`);
      if (!todos) setPunto(null);
      cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  return (
    <div className="ab">
      <div className="barra"><div><h2>🗑️ Aviso de la basura</h2></div></div>
      <p className="ab-paso"><b>1.</b> Toca en el mapa <b>por dónde va el camión</b>.</p>
      <button type="button" className="ab-boton" disabled={buscando} onClick={aquiEstoy}>{buscando ? 'Buscando…' : '📍 Estoy junto al camión'}</button>
      <div ref={caja} className="ab-mapa" />
      <p className="ab-leyenda"><span className="ab-punto azul" /> Casas con el aviso ({casas.length}) <span className="ab-punto amarillo" /> Reciben el aviso</p>
      {datos && casas.length === 0 && (
        <p className="ab-alerta">Ningún residente ha activado todavía el aviso. Pídeles que, estando en su casa, abran la app y toquen «📍 Estoy en mi casa» en el aviso de la basura.</p>
      )}
      {error && <p className="error">{error}</p>}
      {aviso && <p className="ok-msg">{aviso}</p>}
      {punto && (
        <>
          <p className="ab-paso"><b>2.</b> {cerca.length
            ? <>Se avisará a <b>{cerca.length} {cerca.length === 1 ? 'casa' : 'casas'}</b> cerca del camión.</>
            : <>No hay casas cerca de ese punto. Toca más cerca de los puntos azules.</>}</p>
          <button type="button" className="ab-boton verde" disabled={ocupado || !cerca.length} onClick={() => mandar(false)}>
            📢 Avisar: la basura va por aquí
          </button>
        </>
      )}
      <button type="button" className="ab-boton" disabled={ocupado || !casas.length} onClick={() => mandar(true)}>🚛 Avisar a todos: salió la basura</button>
      {datos?.hoy?.length > 0 && (
        <div className="ab-hoy">
          <h4>Avisos de hoy</h4>
          <ul>
            {datos.hoy.map((a, i) => (
              <li key={i}>{hora(a.creado_en)} · {a.todos ? 'A todos' : 'Por zona'} · {a.avisados} {a.avisados === 1 ? 'casa' : 'casas'}{a.usuario_nombre ? ` · ${a.usuario_nombre}` : ''}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
