// Calles del residencial (pedido de Carlos, 13-dic-2026). Los nombres de las
// calles de Lomas Lindas los puso la comunidad y no salen en ningún mapa. El
// borrador de las líneas sale del recorrido GPS de la moto patrulla; aquí el
// supervisor o la oficina tocan cada línea y le ponen el nombre de su calle.
// Varios tramos con el mismo nombre forman una calle. También se puede borrar
// un tramo que no es calle o dibujar uno que falta.
import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api.js';

const CENTRO = [18.566, -70.1226];
const SIN_NOMBRE = '#ffd400';
const COLORES = ['#ff5a5f', '#3fa7ff', '#4cd964', '#ff9f1c', '#c77dff', '#00d1c1', '#ff70a6', '#a3e635', '#f97316', '#60a5fa', '#e879f9', '#2dd4bf'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const km = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);

// Punto del medio de una línea (para la etiqueta con el nombre).
function medio(p) {
  if (p.length % 2) return p[(p.length - 1) / 2];
  const a = p[p.length / 2 - 1]; const b = p[p.length / 2];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}
function centro(p) {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}

export default function Calles() {
  const caja = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const encuadrado = useRef(false);
  const dibujoRef = useRef(null);
  const [datos, setDatos] = useState(null);
  const [sel, setSel] = useState(null);
  const [calleVista, setCalleVista] = useState(null);
  const [texto, setTexto] = useState('');
  const [dibujo, setDibujo] = useState(null);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = () => api.get('/calles').then(setDatos).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);
  useEffect(() => { dibujoRef.current = dibujo; }, [dibujo]);

  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: true, zoomSnap: 0.25 }).setView(CENTRO, 16);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imágenes © Esri', maxZoom: 19,
    }).addTo(m);
    capa.current = L.layerGroup().addTo(m);
    m.on('click', (e) => {
      if (dibujoRef.current) { setDibujo([...dibujoRef.current, [e.latlng.lat, e.latlng.lng]]); return; }
      setSel(null); setCalleVista(null);
    });
    mapa.current = m;
    return () => { m.remove(); mapa.current = null; };
  }, []);

  const tramos = datos?.tramos || [];
  const nombres = datos?.nombres || [];
  const color = useMemo(() => Object.fromEntries(nombres.map((n, i) => [n, COLORES[i % COLORES.length]])), [nombres]);
  const tramoSel = tramos.find((t) => t.id === sel) || null;
  const conNombre = tramos.filter((t) => t.nombre).length;
  const calles = useMemo(() => nombres.map((n) => {
    const ts = tramos.filter((t) => t.nombre === n);
    return { nombre: n, tramos: ts.length, largo: ts.reduce((s, t) => s + t.largo_m, 0) };
  }), [tramos, nombres]);

  // Dibuja las líneas, las etiquetas y el tramo que se está dibujando.
  useEffect(() => {
    const c = capa.current; if (!c) return;
    c.clearLayers();
    for (const t of tramos) {
      const elegido = t.id === sel || (calleVista && t.nombre === calleVista);
      if (elegido) L.polyline(t.puntos, { color: '#fff', weight: 12, opacity: 0.95, interactive: false }).addTo(c);
      L.polyline(t.puntos, {
        color: t.nombre ? color[t.nombre] : SIN_NOMBRE, weight: elegido ? 7 : 5, opacity: 0.95,
        dashArray: t.nombre ? null : '8 6', interactive: false,
      }).addTo(c);
      // Línea invisible y ancha para que sea fácil tocarla con el dedo.
      L.polyline(t.puntos, { color: '#000', weight: 26, opacity: 0.001 })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          if (dibujoRef.current) { setDibujo([...dibujoRef.current, [e.latlng.lat, e.latlng.lng]]); return; }
          setSel(t.id); setCalleVista(null); setTexto(t.nombre || ''); setOk(null); setError(null);
        })
        .addTo(c);
    }
    // Una etiqueta por calle, en su tramo más largo.
    for (const n of nombres) {
      const mayor = tramos.filter((t) => t.nombre === n).sort((a, b) => b.largo_m - a.largo_m)[0];
      if (!mayor) continue;
      L.marker(medio(mayor.puntos), {
        interactive: false,
        icon: L.divIcon({ className: 'cl-etiqueta', html: `<span style="border-color:${color[n]}">${esc(n)}</span>`, iconSize: null }),
      }).addTo(c);
    }
    if (dibujo?.length) {
      L.polyline(dibujo, { color: '#fff', weight: 5, dashArray: '2 8', interactive: false }).addTo(c);
      for (const p of dibujo) L.circleMarker(p, { radius: 6, color: '#fff', weight: 2, fillColor: '#ff5a5f', fillOpacity: 1, interactive: false }).addTo(c);
    }
    if (tramos.length && !encuadrado.current && mapa.current) {
      encuadrado.current = true;
      // Primero se mide el mapa ya dibujado; si no, encuadra con un tamaño
      // viejo y las calles salen como una manchita.
      const todo = L.latLngBounds(tramos.flatMap((t) => t.puntos));
      setTimeout(() => {
        const m = mapa.current; if (!m) return;
        m.invalidateSize();
        m.fitBounds(todo, { padding: [20, 20] });
      }, 150);
    }
  }, [tramos, nombres, color, sel, calleVista, dibujo]);

  const chico = !!(tramoSel || dibujo);
  useEffect(() => {
    const m = mapa.current; if (!m) return;
    m.invalidateSize();
    if (chico) caja.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [chico]);

  const encuadrar = (puntos) => mapa.current?.fitBounds(L.latLngBounds(puntos), { padding: [50, 50], maxZoom: 18 });

  // Siguiente tramo sin nombre: el más cercano al que se está viendo (o el más largo).
  function siguiente() {
    const libres = tramos.filter((t) => !t.nombre && t.id !== sel);
    if (!libres.length) { setSel(null); setOk('🎉 Todos los tramos tienen nombre.'); return; }
    let t = libres.sort((a, b) => b.largo_m - a.largo_m)[0];
    if (tramoSel) {
      const c = centro(tramoSel.puntos);
      const d = (x) => { const k = centro(x.puntos); return (k[0] - c[0]) ** 2 + ((k[1] - c[1]) * 0.95) ** 2; };
      t = libres.sort((a, b) => d(a) - d(b))[0];
    }
    setSel(t.id); setCalleVista(null); setTexto(''); setError(null); setOk(null);
    encuadrar(t.puntos);
  }

  async function guardar(nombre) {
    if (!tramoSel) return;
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.put(`/calles/${tramoSel.id}`, { nombre });
      setTexto(r.nombre || '');
      setOk(r.nombre ? `✓ Guardado: «${r.nombre}».` : '✓ Se le quitó el nombre.');
      await cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  async function borrar() {
    if (!tramoSel) return;
    if (!window.confirm('¿Borrar este tramo? Hazlo solo si NO es una calle (por ejemplo, la entrada de una casa o un parqueo).')) return;
    setOcupado(true); setError(null); setOk(null);
    try {
      await api.del(`/calles/${tramoSel.id}`);
      setSel(null); setOk('✓ Tramo borrado.');
      await cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  async function terminarDibujo() {
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.post('/calles', { puntos: dibujo });
      setDibujo(null);
      await cargar();
      setSel(r.id); setTexto(''); setOk(`✓ Tramo dibujado (${r.largo_m} m). Ahora escribe el nombre de su calle.`);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  async function renombrar(n) {
    const nuevo = window.prompt(`Nuevo nombre para «${n}» (cambia todos sus tramos):`, n);
    if (nuevo === null || nuevo.trim() === n) return;
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.put('/calles/renombrar', { de: n, a: nuevo });
      setOk(r.juntadas ? `✓ Se juntó con la calle «${r.nombre}».` : `✓ Ahora se llama «${r.nombre}».`);
      setCalleVista(r.nombre);
      await cargar();
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  function verCalle(n) {
    setSel(null); setCalleVista(n); setError(null); setOk(null);
    encuadrar(tramos.filter((t) => t.nombre === n).flatMap((t) => t.puntos));
    caja.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const pct = tramos.length ? Math.round((conNombre / tramos.length) * 100) : 0;

  return (
    <div className="ab cl">
      <div className="barra"><div><h2>🛣️ Calles del residencial</h2></div></div>

      {tramos.length > 0 && (
        <div className="cl-avance">
          <div className="cl-barra"><span style={{ width: `${pct}%` }} /></div>
          <p><b>{conNombre} de {tramos.length}</b> tramos con nombre · <b>{nombres.length}</b> {nombres.length === 1 ? 'calle' : 'calles'}</p>
        </div>
      )}

      {dibujo ? (
        <div className="cl-dibujando">
          <p><b>✏️ Estás dibujando una calle NUEVA.</b> Toca en el mapa a lo largo de la calle que no tiene línea, punto por punto (en cada curva y al final).</p>
          <p>¿Querías ponerle nombre a una línea amarilla? Toca <b>«✕ Salir de dibujar»</b> y después toca la línea.</p>
        </div>
      ) : (
        <p className="ab-paso"><b>Toca una línea amarilla</b> del mapa. Debajo del mapa sale dónde escribir el nombre de su calle.</p>
      )}

      <div ref={caja} className={`ab-mapa cl-mapa${tramoSel || dibujo ? ' chico' : ''}`} />
      <p className="ab-leyenda"><span className="cl-raya amarilla" /> Sin nombre <span className="cl-raya color" /> Con nombre (un color por calle)</p>

      {error && <p className="error">{error}</p>}
      {ok && <p className="ok-msg">{ok}</p>}

      {dibujo && (
        <div className="cl-panel">
          <p><b>{dibujo.length}</b> {dibujo.length === 1 ? 'punto marcado' : 'puntos marcados'}.{dibujo.length < 2 ? ' Marca al menos 2 para poder terminar.' : ' Después de «Terminar» escribes el nombre.'}</p>
          <button type="button" className="ab-boton verde" disabled={ocupado || dibujo.length < 2} onClick={terminarDibujo}>✓ Terminar</button>
          <div className="cl-fila">
            <button type="button" className="ab-boton" disabled={!dibujo.length} onClick={() => setDibujo(dibujo.slice(0, -1))}>↩️ Deshacer punto</button>
            <button type="button" className="ab-boton" onClick={() => setDibujo(null)}>✕ Salir de dibujar</button>
          </div>
        </div>
      )}

      {!dibujo && tramoSel && (
        <div className="cl-panel">
          <div className="cl-cabeza">
            <p className="cl-titulo">
              Tramo de <b>{km(tramoSel.largo_m)}</b> · {tramoSel.nombre ? <>calle <b>«{tramoSel.nombre}»</b></> : <b>sin nombre</b>}
            </p>
            <button type="button" className="cl-cerrar" onClick={() => { setSel(null); setOk(null); setError(null); }}>✕ Cerrar</button>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); guardar(texto); }}>
            <input className="cl-nombre" value={texto} maxLength={60} placeholder="Nombre de la calle (ej.: Calle Los Almendros)"
              onChange={(e) => setTexto(e.target.value)} />
            <button type="submit" className="ab-boton verde" disabled={ocupado || !texto.trim() || texto.trim() === tramoSel.nombre}>✓ Guardar nombre</button>
          </form>
          {nombres.length > 0 && (
            <>
              <p className="cl-sub">O toca una calle que ya existe:</p>
              <div className="cl-chips">
                {nombres.map((n) => (
                  <button key={n} type="button" className={`cl-chip${n === tramoSel.nombre ? ' activo' : ''}`} disabled={ocupado || n === tramoSel.nombre}
                    style={{ borderColor: color[n] }} onClick={() => guardar(n)}>{n}</button>
                ))}
              </div>
            </>
          )}
          <button type="button" className="ab-boton" onClick={siguiente}>➜ Siguiente sin nombre</button>
          <div className="cl-fila">
            {tramoSel.nombre && <button type="button" className="ab-boton" disabled={ocupado} onClick={() => guardar('')}>Quitar nombre</button>}
            <button type="button" className="ab-boton rojo" disabled={ocupado} onClick={borrar}>🗑️ No es calle: borrar</button>
          </div>
        </div>
      )}

      {!dibujo && !tramoSel && (
        <>
          {tramos.some((t) => !t.nombre) && <button type="button" className="ab-boton verde" onClick={siguiente}>➜ Ir a un tramo sin nombre</button>}
          <button type="button" className="ab-boton" onClick={() => { setDibujo([]); setSel(null); setCalleVista(null); setOk(null); setError(null); }}>✏️ Dibujar una calle que no tiene línea</button>
        </>
      )}

      {datos && tramos.length === 0 && (
        <p className="ab-alerta">Todavía no hay calles cargadas. Toca «✏️ Dibujar una calle que no tiene línea» para marcar la primera.</p>
      )}

      {calles.length > 0 && (
        <div className="cl-lista">
          <h4>Calles con nombre</h4>
          <ul>
            {calles.map((c) => (
              <li key={c.nombre} className={c.nombre === calleVista ? 'activo' : ''}>
                <button type="button" className="cl-ver" onClick={() => verCalle(c.nombre)}>
                  <span className="cl-color" style={{ background: color[c.nombre] }} />
                  <span className="cl-n">{c.nombre}</span>
                  <span className="cl-m">{km(c.largo)}{c.tramos > 1 ? ` · ${c.tramos} tramos` : ''}</span>
                </button>
                <button type="button" className="cl-editar" disabled={ocupado} title="Cambiar el nombre" onClick={() => renombrar(c.nombre)}>✏️</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
