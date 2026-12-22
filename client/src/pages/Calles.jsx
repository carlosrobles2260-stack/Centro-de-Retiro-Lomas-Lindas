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
import { capaSatelite, leerAjuste } from '../lib/satelite.js';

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
const redondo = (v) => Math.round(v * 1e6) / 1e6;
function centro(p) {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}

export default function Calles() {
  const caja = useRef(null);
  const mapa = useRef(null);
  const capa = useRef(null);
  const encuadrado = useRef(false);
  const etiquetas = useRef([]); // [{ nombre, marca, tramos, largo }]
  const acomodarRef = useRef(() => {});
  const dibujoRef = useRef(null);
  const foto = useRef(null);
  const ajusteRef = useRef(null);
  const [ajuste, setAjuste] = useState(null); // { este, norte, paso, base } mientras se ajusta la foto
  const formaRef = useRef(null);
  const corteRef = useRef(null);
  const [forma, setForma] = useState(null); // { id, puntos, sel, hist } mientras se corrige la forma de un tramo
  const [corte, setCorte] = useState(null); // { id } esperando el toque donde se corta
  const unionRef = useRef(null);
  const [union, setUnion] = useState(null); // { id } esperando el toque en el otro tramo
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
  useEffect(() => { formaRef.current = forma; }, [forma]);
  useEffect(() => { corteRef.current = corte; }, [corte]);
  useEffect(() => { unionRef.current = union; }, [union]);
  useEffect(() => {
    ajusteRef.current = ajuste;
    if (ajuste) foto.current?.fijar(ajuste.este, ajuste.norte);
  }, [ajuste]);

  useEffect(() => {
    const m = L.map(caja.current, { zoomControl: true, zoomSnap: 0.25 }).setView(CENTRO, 16);
    foto.current = capaSatelite(m);
    capa.current = L.layerGroup().addTo(m);
    m.on('click', (e) => {
      if (ajusteRef.current || corteRef.current || unionRef.current) return;
      if (formaRef.current) { setForma((f) => ({ ...f, sel: null })); return; }
      if (dibujoRef.current) { setDibujo([...dibujoRef.current, [e.latlng.lat, e.latlng.lng]]); return; }
      setSel(null); setCalleVista(null);
    });
    // Al acercar o mover el mapa se decide qué nombres caben (pedido de Carlos, 14-dic-2026).
    m.on('zoomend moveend resize', () => acomodarRef.current());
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
      if (forma && t.id === forma.id) continue; // se dibuja aparte, con sus puntos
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
          if (ajusteRef.current || formaRef.current) return;
          if (corteRef.current) { if (corteRef.current.id === t.id) cortar(e.latlng); return; }
          if (unionRef.current) { unir(t.id); return; }
          if (dibujoRef.current) { setDibujo([...dibujoRef.current, [e.latlng.lat, e.latlng.lng]]); return; }
          setSel(t.id); setCalleVista(null); setTexto(t.nombre || ''); setOk(null); setError(null);
        })
        .addTo(c);
    }
    // Una etiqueta por calle. Cuáles se ven y dónde lo decide acomodarEtiquetas()
    // según el zoom, para que no se monten unas sobre otras.
    etiquetas.current = nombres.map((n) => {
      const ts = tramos.filter((t) => t.nombre === n).sort((a, b) => b.largo_m - a.largo_m);
      if (!ts.length) return null;
      const marca = L.marker(medio(ts[0].puntos), {
        interactive: false,
        icon: L.divIcon({ className: 'cl-etiqueta', html: `<span style="border-color:${color[n]}">${esc(n)}</span>`, iconSize: null }),
      }).addTo(c);
      return { nombre: n, marca, tramos: ts, largo: ts.reduce((x, t) => x + t.largo_m, 0) };
    }).filter(Boolean);
    // Tramo cuya forma se está corrigiendo: línea naranja y bolitas que se arrastran.
    if (forma) {
      const ultimo = forma.puntos.length - 1;
      const linea = L.polyline(forma.puntos, { color: '#fff', weight: 10, opacity: 0.9, interactive: false }).addTo(c);
      const lineaColor = L.polyline(forma.puntos, { color: '#ff9f1c', weight: 6, opacity: 1, interactive: false }).addTo(c);
      L.polyline(forma.puntos, { color: '#000', weight: 26, opacity: 0.001 })
        .on('click', (e) => { L.DomEvent.stopPropagation(e); insertarPunto(e.latlng); })
        .addTo(c);
      forma.puntos.forEach((p, i) => {
        const clase = `cl-vertice${forma.sel === i ? ' sel' : ''}${i === 0 || i === ultimo ? ' punta' : ''}`;
        L.marker(p, { draggable: true, autoPan: true, icon: L.divIcon({ className: clase, iconSize: [30, 30], iconAnchor: [15, 15] }) })
          .on('click', (e) => { L.DomEvent.stopPropagation(e); setForma((f) => ({ ...f, sel: i })); })
          .on('drag', (e) => {
            const ll = e.target.getLatLng(); const pts = formaRef.current.puntos.slice();
            pts[i] = [ll.lat, ll.lng]; linea.setLatLngs(pts); lineaColor.setLatLngs(pts);
          })
          .on('dragend', (e) => {
            const ll = e.target.getLatLng();
            cambiarForma((pts) => pts.map((q, k) => (k === i ? [redondo(ll.lat), redondo(ll.lng)] : q)), i);
          })
          .addTo(c);
      });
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
  }, [tramos, nombres, color, sel, calleVista, dibujo, forma, corte, union]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nombres según el zoom, como en los mapas del teléfono:
  // - De muy lejos (el residencial se ve pequeñito) no sale ninguno.
  // - Al acercar salen primero las calles más largas, y las demás solo si caben
  //   sin taparse con otra.
  // - La calle tocada o elegida en la lista siempre muestra su nombre.
  // - El nombre va en el tramo de la calle que se ve en pantalla.
  acomodarRef.current = () => {
    const m = mapa.current; if (!m || !etiquetas.current.length) return;
    const vista = m.getBounds();
    const todo = L.latLngBounds(tramos.flatMap((t) => t.puntos));
    const a = m.latLngToContainerPoint(todo.getNorthWest()); const b = m.latLngToContainerPoint(todo.getSouthEast());
    const lejos = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) < 260;
    const fija = tramoSel?.nombre || calleVista;
    const orden = [...etiquetas.current].sort((x, y) => (y.nombre === fija) - (x.nombre === fija) || y.largo - x.largo);
    const puestas = [];
    for (const e of orden) {
      const el = e.marca.getElement(); if (!el) continue;
      const visible = e.tramos.filter((t) => vista.contains(medio(t.puntos)));
      const siempre = e.nombre === fija;
      if ((lejos && !siempre) || !visible.length) { el.style.display = 'none'; continue; }
      e.marca.setLatLng(medio(visible[0].puntos));
      el.style.display = '';
      const r = el.firstElementChild?.getBoundingClientRect();
      const caja = m.getContainer().getBoundingClientRect();
      const cortada = r && (r.left < caja.left || r.right > caja.right || r.top < caja.top || r.bottom > caja.bottom);
      const choca = r && (cortada || puestas.some((q) => r.left < q.right + 4 && r.right > q.left - 4 && r.top < q.bottom + 3 && r.bottom > q.top - 3));
      if (choca && !siempre) { el.style.display = 'none'; continue; }
      if (r) puestas.push(r);
    }
  };
  useEffect(() => { acomodarRef.current(); }, [tramos, nombres, color, sel, calleVista, dibujo, forma, corte, union]); // eslint-disable-line react-hooks/exhaustive-deps

  const chico = !!(tramoSel || dibujo || ajuste || forma || corte || union);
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

  // ===== Corregir la forma de un tramo =====
  const cambiarForma = (fn, nuevoSel = null) => setForma((f) => ({ ...f, hist: [...f.hist, f.puntos], puntos: fn(f.puntos), sel: nuevoSel }));
  function empezarForma() {
    setForma({ id: tramoSel.id, puntos: tramoSel.puntos.map((p) => [...p]), sel: null, hist: [] });
    setOk(null); setError(null);
    // Se espera a que el panel cambie de tamaño para que todo el tramo quede a la vista.
    const puntos = tramoSel.puntos;
    setTimeout(() => { mapa.current?.invalidateSize(); encuadrar(puntos); }, 200);
  }
  // Toque sobre la línea naranja: agrega una bolita en el segmento más cercano.
  function insertarPunto(ll) {
    const m = mapa.current; if (!m) return;
    const q = m.latLngToLayerPoint(ll);
    cambiarForma((pts) => {
      let mejor = 0; let dist = Infinity;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = L.LineUtil.pointToSegmentDistance(q, m.latLngToLayerPoint(pts[i]), m.latLngToLayerPoint(pts[i + 1]));
        if (d < dist) { dist = d; mejor = i; }
      }
      return [...pts.slice(0, mejor + 1), [redondo(ll.lat), redondo(ll.lng)], ...pts.slice(mejor + 1)];
    });
  }
  const borrarPunto = () => cambiarForma((pts) => pts.filter((_, k) => k !== forma.sel));
  const deshacerForma = () => setForma((f) => (f.hist.length ? { ...f, puntos: f.hist[f.hist.length - 1], hist: f.hist.slice(0, -1), sel: null } : f));
  async function guardarForma() {
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.put(`/calles/${forma.id}/forma`, { puntos: forma.puntos });
      setForma(null);
      await cargar();
      setOk(`✓ Forma guardada. El tramo mide ahora ${km(r.largo_m)}.`);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  // ===== Cortar un tramo en dos =====
  async function cortar(ll) {
    const c = corteRef.current; if (!c) return;
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.post(`/calles/${c.id}/cortar`, { lat: ll.lat, lng: ll.lng });
      setCorte(null);
      await cargar();
      setSel(r.ids[0]);
      setOk(`✂️ Cortado en dos: ${km(r.largos[0])} y ${km(r.largos[1])}. Las dos partes quedaron con el mismo nombre: si una es otra calle, tócala y cámbiale el nombre.`);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  // ===== Unir dos tramos en una sola línea =====
  async function unir(otro) {
    const u = unionRef.current; if (!u) return;
    if (otro === u.id) { setError('Ese es el mismo tramo. Toca la OTRA línea: la que sigue a continuación de la blanca.'); return; }
    const juntos = tramos.filter((t) => t.id === u.id || t.id === otro).flatMap((t) => t.puntos);
    setOcupado(true); setError(null); setOk(null);
    try {
      const r = await api.post(`/calles/${u.id}/unir`, { con: otro });
      setUnion(null);
      if (juntos.length) setTimeout(() => { mapa.current?.invalidateSize(); encuadrar(juntos); }, 200);
      await cargar();
      setSel(r.id); setTexto(r.nombre || '');
      setOk(`🔗 Unidos: ahora es una sola línea de ${km(r.largo_m)}.${r.separacion_m > 3 ? ` Las puntas estaban a ${r.separacion_m} m: si la unión quedó torcida, arréglala con «✋ Corregir la forma».` : ''}`);
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  // ===== Ajuste de la foto satelital =====
  async function empezarAjuste() {
    setSel(null); setCalleVista(null); setOk(null); setError(null);
    const a = await leerAjuste(true);
    setAjuste({ este: a.este_m || 0, norte: a.norte_m || 0, paso: 1, base: a });
  }
  const mover = (de, dn) => setAjuste((a) => ({ ...a, este: Math.round((a.este + de * a.paso) * 10) / 10, norte: Math.round((a.norte + dn * a.paso) * 10) / 10 }));
  function cancelarAjuste() {
    foto.current?.fijar(ajuste.base.este_m || 0, ajuste.base.norte_m || 0);
    setAjuste(null);
  }
  async function guardarAjuste() {
    setOcupado(true); setError(null); setOk(null);
    try {
      await api.put('/mapa-ajuste', { este_m: ajuste.este, norte_m: ajuste.norte });
      await leerAjuste(true);
      setAjuste(null);
      setOk('✓ Ajuste de la foto guardado. Sirve para todos los mapas con foto satelital (calles, aviso de la basura y perímetro).');
    } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }
  const textoAjuste = (a) => {
    const partes = [];
    if (a.este) partes.push(`${Math.abs(a.este)} m a la ${a.este > 0 ? 'derecha' : 'izquierda'}`);
    if (a.norte) partes.push(`${Math.abs(a.norte)} m hacia ${a.norte > 0 ? 'arriba' : 'abajo'}`);
    return partes.length ? `Foto movida ${partes.join(' y ')}.` : 'La foto está sin mover.';
  };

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

      <div ref={caja} className={`ab-mapa cl-mapa${chico ? ' chico' : ''}`} />
      <p className="ab-leyenda"><span className="cl-raya amarilla" /> Sin nombre <span className="cl-raya color" /> Con nombre (un color por calle)</p>

      {error && <p className="error">{error}</p>}
      {ok && <p className="ok-msg">{ok}</p>}

      {ajuste && (
        <div className="cl-panel">
          <p className="cl-titulo"><b>🛰️ Ajustar la foto satelital</b></p>
          <p className="cl-sub">Acerca el mapa (➕) y mueve la foto con las flechas hasta que los caminos queden <b>debajo de las líneas</b>.</p>
          <div className="cl-pad">
            <span />
            <button type="button" aria-label="Mover la foto hacia arriba" onClick={() => mover(0, 1)}>⬆️</button>
            <span />
            <button type="button" aria-label="Mover la foto a la izquierda" onClick={() => mover(-1, 0)}>⬅️</button>
            <span className="cl-pad-centro">🛰️</span>
            <button type="button" aria-label="Mover la foto a la derecha" onClick={() => mover(1, 0)}>➡️</button>
            <span />
            <button type="button" aria-label="Mover la foto hacia abajo" onClick={() => mover(0, -1)}>⬇️</button>
            <span />
          </div>
          <div className="cl-chips cl-pasos">
            <span>Cada toque mueve:</span>
            {[1, 5].map((p) => (
              <button key={p} type="button" className={`cl-chip${ajuste.paso === p ? ' activo' : ''}`} onClick={() => setAjuste((a) => ({ ...a, paso: p }))}>{p} m</button>
            ))}
          </div>
          <p className="cl-sub"><b>{textoAjuste(ajuste)}</b></p>
          {ajuste.base?.por && <p className="cl-sub">Último ajuste guardado por {ajuste.base.por}.</p>}
          <button type="button" className="ab-boton verde" disabled={ocupado} onClick={guardarAjuste}>✓ Guardar</button>
          <div className="cl-fila">
            <button type="button" className="ab-boton" disabled={ocupado || (!ajuste.este && !ajuste.norte)} onClick={() => setAjuste((a) => ({ ...a, este: 0, norte: 0 }))}>↺ Volver a cero</button>
            <button type="button" className="ab-boton" disabled={ocupado} onClick={cancelarAjuste}>Cancelar</button>
          </div>
        </div>
      )}

      {forma && (
        <div className="cl-panel">
          <p className="cl-titulo"><b>✋ Corregir la forma</b></p>
          <p className="cl-sub">• <b>Arrastra las bolitas</b> hasta el camino de la foto.<br />• Para <b>agregar</b> una bolita, toca la línea naranja.<br />• Para <b>borrar</b> una, tócala (se pone roja) y después «🗑️ Borrar punto».</p>
          <button type="button" className="ab-boton verde" disabled={ocupado || !forma.hist.length} onClick={guardarForma}>✓ Guardar forma</button>
          <div className="cl-fila">
            <button type="button" className="ab-boton" disabled={ocupado || !forma.hist.length} onClick={deshacerForma}>↩️ Deshacer</button>
            <button type="button" className="ab-boton rojo" disabled={ocupado || forma.sel === null || forma.puntos.length <= 2} onClick={borrarPunto}>🗑️ Borrar punto</button>
          </div>
          <button type="button" className="ab-boton" disabled={ocupado} onClick={() => setForma(null)}>Cancelar</button>
        </div>
      )}

      {corte && (
        <div className="cl-panel">
          <div className="cl-dibujando">
            <p><b>✂️ Toca encima de la línea</b>, en el sitio exacto donde quieres cortarla (por ejemplo, donde empieza la otra calle).</p>
            <p>Acerca el mapa (➕) para tocar con precisión.</p>
          </div>
          <button type="button" className="ab-boton" disabled={ocupado} onClick={() => setCorte(null)}>Cancelar</button>
        </div>
      )}

      {union && (
        <div className="cl-panel">
          <div className="cl-dibujando">
            <p><b>🔗 Ahora toca la OTRA línea</b>: el tramo que sigue a continuación del que está en blanco. Los dos quedan como una sola línea.</p>
            <p>Si uno tiene nombre y el otro no, la línea unida se queda con el nombre.</p>
          </div>
          <button type="button" className="ab-boton" disabled={ocupado} onClick={() => { setUnion(null); setError(null); }}>Cancelar</button>
        </div>
      )}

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

      {!ajuste && !dibujo && !forma && !corte && !union && tramoSel && (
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
          <div className="cl-fila">
            <button type="button" className="ab-boton" disabled={ocupado} onClick={empezarForma}>✋ Corregir la forma</button>
            <button type="button" className="ab-boton" disabled={ocupado} onClick={() => { setCorte({ id: tramoSel.id }); setOk(null); setError(null); }}>✂️ Cortar en dos</button>
          </div>
          <button type="button" className="ab-boton" disabled={ocupado} onClick={() => { setUnion({ id: tramoSel.id }); setOk(null); setError(null); }}>🔗 Unir con otro tramo</button>
          <button type="button" className="ab-boton" onClick={siguiente}>➜ Siguiente sin nombre</button>
          <div className="cl-fila">
            {tramoSel.nombre && <button type="button" className="ab-boton" disabled={ocupado} onClick={() => guardar('')}>Quitar nombre</button>}
            <button type="button" className="ab-boton rojo" disabled={ocupado} onClick={borrar}>🗑️ No es calle: borrar</button>
          </div>
        </div>
      )}

      {!ajuste && !dibujo && !forma && !corte && !union && !tramoSel && (
        <>
          {tramos.some((t) => !t.nombre) && <button type="button" className="ab-boton verde" onClick={siguiente}>➜ Ir a un tramo sin nombre</button>}
          <button type="button" className="ab-boton" onClick={() => { setDibujo([]); setSel(null); setCalleVista(null); setOk(null); setError(null); }}>✏️ Dibujar una calle que no tiene línea</button>
          <button type="button" className="ab-boton" onClick={empezarAjuste}>🛰️ Ajustar la foto satelital</button>
          <p className="cl-sub">Si los caminos de la foto no quedan debajo de las líneas, es la foto la que está corrida: ajústala aquí una sola vez y sirve para todos los mapas.</p>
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
