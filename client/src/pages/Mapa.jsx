import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';

const EMOJI = { camion: '🚛', pickup: '🚙', patrulla: '🚓', moto: '🏍️', otro: '📍' };
const COLOR_GEO = { vertedero: '#c0392b', punto_control: '#2f6e4f', otro: '#8a6d3b' };

// Centro aproximado de República Dominicana si aún no hay vehículos ni geocercas
// (con datos, el mapa se ajusta a ellos con fitBounds).
const CENTRO_DEFECTO = [18.8, -70.2];

export default function Mapa() {
  const { usuario } = useAuth();
  const esAdmin = usuario.rol === 'admin' || usuario.rol === 'administracion';
  // La simulación es una herramienta de prueba de la oficina (no de seguridad).
  const puedeSimular = esAdmin;

  const contenedor = useRef(null);
  const mapa = useRef(null);
  const capaVehiculos = useRef(null);
  const capaGeocercas = useRef(null);
  const capaIncidentes = useRef(null);
  const enfocarInc = useRef(new URLSearchParams(window.location.search).get('inc'));
  const [incidentes, setIncidentes] = useState([]);
  const ajustado = useRef(false);

  const [datos, setDatos] = useState({ vehiculos: [], geocercas: [] });
  const [error, setError] = useState(null);
  const [actualizado, setActualizado] = useState(null);

  const cargar = useCallback(async () => {
    try {
      const d = await api.get('/gps/posiciones');
      setDatos(d);
      api.get('/incidentes/en-mapa').then(setIncidentes).catch(() => setIncidentes([]));
      setError(null);
      setActualizado(new Date());
    } catch (e) {
      setError(e.message);
    }
  }, []);

  // Inicializa el mapa una sola vez.
  useEffect(() => {
    if (mapa.current || !contenedor.current) return;
    const m = L.map(contenedor.current).setView(CENTRO_DEFECTO, 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxZoom: 19,
    }).addTo(m);
    capaGeocercas.current = L.layerGroup().addTo(m);
    capaVehiculos.current = L.layerGroup().addTo(m);
    capaIncidentes.current = L.layerGroup().addTo(m);
    mapa.current = m;
    cargar();
    return () => { m.remove(); mapa.current = null; };
  }, [cargar]);

  // Refresca cada 15 segundos.
  useEffect(() => {
    const id = setInterval(cargar, 15000);
    return () => clearInterval(id);
  }, [cargar]);

  // Redibuja capas cuando cambian los datos.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !capaVehiculos.current) return;

    capaGeocercas.current.clearLayers();
    capaVehiculos.current.clearLayers();
    const puntos = [];

    for (const g of datos.geocercas) {
      const color = COLOR_GEO[g.tipo] || COLOR_GEO.otro;
      L.circle([Number(g.lat), Number(g.lng)], {
        radius: Number(g.radio_m), color, fillColor: color, fillOpacity: 0.12, weight: 2,
      }).bindTooltip(g.nombre, { permanent: false }).addTo(capaGeocercas.current);
      puntos.push([Number(g.lat), Number(g.lng)]);
    }

    for (const v of datos.vehiculos) {
      if (v.lat == null || v.lng == null) continue;
      const icono = L.divIcon({
        className: 'veh-icono',
        html: `<div class="veh-pin">${EMOJI[v.tipo] || EMOJI.otro}</div>`,
        iconSize: [34, 34], iconAnchor: [17, 17],
      });
      const vel = v.velocidad != null ? `${v.velocidad} km/h` : 's/d';
      L.marker([v.lat, v.lng], { icon: icono })
        .bindPopup(`<b>${v.nombre}</b><br>${v.placa || ''}<br>Velocidad: ${vel}<br>Última señal: ${v.fecha_hora || 's/d'}`)
        .addTo(capaVehiculos.current);
      puntos.push([v.lat, v.lng]);
    }

    // Denuncias e incidentes abiertos con ubicación (para que la patrulla llegue).
    capaIncidentes.current.clearLayers();
    let foco = null;
    for (const i of incidentes) {
      const den = i.origen === 'residente';
      const icono = L.divIcon({ className: 'veh-icono', html: `<div class="inc-pin ${i.gravedad === 'alta' || i.gravedad === 'critica' ? 'urg' : ''}">${den ? '📣' : '⚠️'}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] });
      const esc = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const mk = L.marker([i.lat, i.lng], { icon: icono }).bindPopup(
        `<b>${den ? 'Denuncia' : 'Incidente'}: ${esc(i.tipo)}</b><br>${esc((i.descripcion || '').slice(0, 140))}${i.ubicacion ? `<br>📍 ${esc(i.ubicacion)}` : ''}` +
        `<br><a href="https://www.google.com/maps/dir/?api=1&destination=${i.lat},${i.lng}&travelmode=driving" target="_blank" rel="noreferrer">🧭 Cómo llegar</a>`
      ).addTo(capaIncidentes.current);
      if (i.precision_m) L.circle([i.lat, i.lng], { radius: Math.min(i.precision_m, 300), color: '#c0392b', weight: 1, fillOpacity: 0.08 }).addTo(capaIncidentes.current);
      if (String(i.id) === enfocarInc.current) foco = { mk, i };
      puntos.push([i.lat, i.lng]);
    }
    if (foco) { m.setView([foco.i.lat, foco.i.lng], 17); foco.mk.openPopup(); enfocarInc.current = null; ajustado.current = true; }

    if (!ajustado.current && puntos.length > 0) {
      m.fitBounds(puntos, { padding: [40, 40], maxZoom: 16 });
      ajustado.current = true;
    }
  }, [datos, incidentes]);

  const conSenal = datos.vehiculos.filter((v) => v.lat != null);
  const sinSenal = datos.vehiculos.filter((v) => v.lat == null);

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Mapa en tiempo real</h2>
          <p className="descripcion">
            Vehículos según su GPS, y denuncias e incidentes abiertos con ubicación (📣 / ⚠️; toca el punto y luego «Cómo llegar»). Se actualiza cada 15 segundos.
            {actualizado && ` Última actualización: ${actualizado.toLocaleTimeString('es-SV')}.`}
          </p>
        </div>
        <button className="secundario" onClick={cargar}>Actualizar</button>
      </div>

      {error && <p className="error">{error}</p>}

      <div className="mapa-layout">
        <div ref={contenedor} className="mapa-lienzo" />
        <aside className="mapa-panel">
          {incidentes.length > 0 && (
            <>
              <h3>Denuncias e incidentes abiertos</h3>
              {incidentes.map((i) => (
                <div key={i.id} className="veh-fila" onClick={() => { mapa.current?.setView([i.lat, i.lng], 17); }}>
                  <span className="veh-emoji">{i.origen === 'residente' ? '📣' : '⚠️'}</span>
                  <div><strong>{i.tipo}</strong><div className="veh-meta">{i.ubicacion || 'Con ubicación GPS'} · {horaCorta(i.fecha)}</div></div>
                </div>
              ))}
            </>
          )}
          <h3>Vehículos</h3>
          {datos.vehiculos.length === 0 && (
            <p className="descripcion">Aún no hay vehículos. {esAdmin ? 'Regístralos en «Vehículos».' : 'La oficina los registra en «Vehículos».'}</p>
          )}
          {conSenal.map((v) => (
            <div key={v.id} className="veh-fila" onClick={() => enfocar(mapa, v)}>
              <span className="veh-emoji">{EMOJI[v.tipo] || EMOJI.otro}</span>
              <div>
                <strong>{v.nombre}</strong>
                <div className="veh-meta">
                  {v.velocidad != null ? `${v.velocidad} km/h` : 'detenido'} · {horaCorta(v.fecha_hora)}
                </div>
              </div>
            </div>
          ))}
          {sinSenal.length > 0 && (
            <>
              <div className="veh-sep">Sin señal</div>
              {sinSenal.map((v) => (
                <div key={v.id} className="veh-fila apagado">
                  <span className="veh-emoji">{EMOJI[v.tipo] || EMOJI.otro}</span>
                  <div><strong>{v.nombre}</strong><div className="veh-meta">Sin posición reportada</div></div>
                </div>
              ))}
            </>
          )}
        </aside>
      </div>

      {puedeSimular && <PanelSimular vehiculos={datos.vehiculos} geocercas={datos.geocercas} onEnviado={cargar} />}
      {esAdmin && <PanelSync onSincronizado={cargar} />}
      {esAdmin && <PanelWebhook />}
    </div>
  );
}

function enfocar(mapa, v) {
  if (v.lat != null && mapa.current) mapa.current.setView([v.lat, v.lng], 17);
}

function horaCorta(ts) {
  if (!ts) return 's/d';
  const parte = String(ts).slice(11, 16);
  return parte || ts;
}

// Herramienta de demostración/prueba: envía una posición simulada.
function PanelSimular({ vehiculos, geocercas, onEnviado }) {
  const [vehiculoId, setVehiculoId] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [velocidad, setVelocidad] = useState('');
  const [msg, setMsg] = useState(null);

  async function enviar(e) {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await api.post('/gps/simular', {
        vehiculo_id: vehiculoId, lat: Number(lat), lng: Number(lng),
        velocidad: velocidad === '' ? null : Number(velocidad),
      });
      const ev = (r.eventos || []).map((x) => x.tipo).join(', ') || 'posición registrada';
      setMsg('✓ ' + ev);
      onEnviado();
    } catch (err) {
      setMsg('Error: ' + err.message);
    }
  }

  return (
    <form className="card simular" onSubmit={enviar}>
      <h3>Simular posición (prueba)</h3>
      <p className="descripcion">Envía una posición manual para probar el mapa y las geocercas sin un dispositivo real.</p>
      <div className="simular-fila">
        <select value={vehiculoId} onChange={(e) => setVehiculoId(e.target.value)} required>
          <option value="">Vehículo...</option>
          {vehiculos.map((v) => <option key={v.id} value={v.id}>{v.nombre}</option>)}
        </select>
        <input type="number" step="any" placeholder="Latitud" value={lat} onChange={(e) => setLat(e.target.value)} required />
        <input type="number" step="any" placeholder="Longitud" value={lng} onChange={(e) => setLng(e.target.value)} required />
        <input type="number" step="any" placeholder="km/h" value={velocidad} onChange={(e) => setVelocidad(e.target.value)} style={{ maxWidth: 90 }} />
        <button type="submit">Enviar</button>
      </div>
      {geocercas.length > 0 && (
        <div className="simular-atajos">
          <span>Usar coordenadas de:</span>
          {geocercas.map((g) => (
            <button type="button" key={g.id} className="secundario" onClick={() => { setLat(String(g.lat)); setLng(String(g.lng)); }}>
              {g.nombre}
            </button>
          ))}
        </div>
      )}
      {msg && <p className={msg.startsWith('Error') ? 'error' : 'ok-msg'}>{msg}</p>}
    </form>
  );
}

// Sincronización por consulta (pull) con la plataforma del proveedor (Systrack+).
// Systrack+ usa Traccar: basta la dirección del servidor y usuario:clave de
// un usuario de solo lectura que vea únicamente las unidades de ASOPROLOLI.
function resumenSync(r) {
  if (!r) return null;
  if (!r.ok) return 'Error: ' + (r.error || 'no se pudo sincronizar');
  const partes = [`✓ ${r.consultadas} unidad(es) en Systrack+`, `${r.registradas} posición(es) nueva(s)`];
  if (r.repetidas) partes.push(`${r.repetidas} sin moverse desde la última consulta`);
  if (r.eventos?.length) partes.push(`${r.eventos.length} evento(s)`);
  return partes.join(' · ');
}

function PanelSync({ onSincronizado }) {
  const [cfg, setCfg] = useState(null);
  const [token, setToken] = useState('');
  const [msg, setMsg] = useState(null);
  const [sinVehiculo, setSinVehiculo] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);

  const cargarCfg = () => api.get('/gps/sync').then(setCfg).catch(() => setCfg({ activo: false, url: '', tiene_token: false, intervalo: 60 }));
  useEffect(() => { cargarCfg(); }, []);
  if (!cfg) return null;
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));

  async function guardar(e) {
    e.preventDefault();
    setGuardando(true); setMsg(null);
    try {
      await api.put('/gps/sync', { activo: cfg.activo, url: cfg.url, intervalo: cfg.intervalo, token });
      setToken('');
      setMsg('✓ Configuración guardada. Toca «Sincronizar ahora» para probarla.');
      cargarCfg();
    } catch (err) { setMsg('Error: ' + err.message); }
    finally { setGuardando(false); }
  }

  async function borrarClave() {
    if (!window.confirm('¿Borrar la clave guardada? El ERP dejará de recibir las posiciones hasta que pongas otra.')) return;
    try { await api.put('/gps/sync', { activo: cfg.activo, url: cfg.url, intervalo: cfg.intervalo, borrar_token: true }); cargarCfg(); setMsg('✓ Clave borrada'); }
    catch (err) { setMsg('Error: ' + err.message); }
  }

  async function sincronizarAhora() {
    setSincronizando(true); setMsg(null); setSinVehiculo([]);
    try {
      const r = await api.post('/gps/sync/ahora');
      setMsg(resumenSync(r));
      setSinVehiculo(r.sin_vehiculo || []);
      if (r.ok) onSincronizado();
      cargarCfg();
    } catch (err) { setMsg('Error: ' + err.message); }
    finally { setSincronizando(false); }
  }

  const ultima = cfg.ultima;
  return (
    <form className="card simular" onSubmit={guardar}>
      <h3>Sincronización con el proveedor de GPS (Systrack+)</h3>
      <p className="descripcion">
        El ERP le pregunta a Systrack+ cada cierto tiempo dónde están las unidades y actualiza el mapa, los viajes
        al vertedero, las rondas y el aviso «La basura va por tu calle». Pide a Systrack+ un usuario de
        <b> solo lectura</b> que vea únicamente las unidades de ASOPROLOLI.
      </p>
      <label className="sync-check">
        <input type="checkbox" checked={!!cfg.activo} onChange={(e) => set('activo', e.target.checked)} />
        Activar sincronización automática
      </label>
      <div className="campo">
        <label>Dirección del servidor de Systrack+</label>
        <input type="url" placeholder="http://IP-del-servidor:8082" value={cfg.url} onChange={(e) => set('url', e.target.value)} />
      </div>
      <div className="sync-fila">
        <div className="campo" style={{ flex: 2 }}>
          <label>Usuario y clave de solo lectura (usuario:clave) o token</label>
          <input type="password" autoComplete="new-password"
            placeholder={cfg.tiene_token ? '•••••• guardada' : 'usuario:clave'}
            value={token} onChange={(e) => setToken(e.target.value)} />
          {cfg.tiene_token && <button type="button" className="enlace" onClick={borrarClave}>Borrar la clave guardada</button>}
        </div>
        <div className="campo" style={{ flex: 1 }}>
          <label>Cada cuántos segundos</label>
          <input type="number" min="15" value={cfg.intervalo} onChange={(e) => set('intervalo', Number(e.target.value))} />
        </div>
      </div>
      <div className="sync-botones">
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando...' : 'Guardar'}</button>
        <button type="button" className="secundario" onClick={sincronizarAhora} disabled={sincronizando || !cfg.url}>
          {sincronizando ? 'Sincronizando...' : 'Sincronizar ahora'}
        </button>
      </div>
      {msg && <p className={msg.startsWith('Error') ? 'error' : 'ok-msg'}>{msg}</p>}
      {sinVehiculo.length > 0 && (
        <p className="aviso-limite">
          Estas unidades de Systrack+ no están en <b>Vehículos</b>: {sinVehiculo.join(', ')}. Regístralas en
          Vehículos con el mismo nombre (el número del GPS se llena solo) y a las de la basura ponles el tipo
          «Basura».
        </p>
      )}
      {!msg && ultima && (
        <p className={ultima.ok ? 'descripcion' : 'error'}>
          Última consulta automática: {new Date(ultima.en).toLocaleString('es-DO', { dateStyle: 'short', timeStyle: 'short' })} — {resumenSync(ultima).replace(/^Error: /, 'falló: ')}
        </p>
      )}
    </form>
  );
}

// Datos para conectar el proveedor de GPS (webhook + token).
function PanelWebhook() {
  const [info, setInfo] = useState(null);
  useEffect(() => { api.get('/gps/instrucciones').then(setInfo).catch(() => {}); }, []);
  if (!info) return null;
  const url = window.location.origin + info.ejemplo;
  return (
    <div className="card">
      <h3>Alternativa: que el proveedor nos envíe los datos (webhook)</h3>
      <p className="descripcion">
        Si tu plataforma permite enviar los datos (en vez de que los consultemos), configura un envío (webhook)
        por <b>POST</b> a esta dirección. El identificador del dispositivo debe coincidir con el «GPS (IMEI)» del vehículo.
      </p>
      <pre className="webhook-url">{url}</pre>
      <p className="descripcion">Cuerpo de ejemplo (JSON): <code>{JSON.stringify(info.cuerpo)}</code></p>
    </div>
  );
}
