import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { coincide, palabrasBusqueda } from '../lib/buscarTexto.js';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import ElegirArchivo from './ElegirArchivo.jsx';
import ElegirPropietario from './ElegirPropietario.jsx';

// Registro de comentarios de los propietarios (pedido de Henry García).
// Solo la Directiva. Lo anotado no se cambia: los errores se corrigen con una
// nota. Se usa en el ERP (/comentarios) y en el portal de los propietarios
// marcados «miembro de la Directiva».

const ahoraRD = () => {
  const d = new Date(Date.now() - 4 * 3600e3); // RD es UTC-4 todo el año
  return d.toISOString().slice(0, 16);
};
function fechaBonita(f) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(f || ''));
  if (!m) return f || '—';
  const dia = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00`).toLocaleDateString('es-DO', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  if (!m[4]) return dia;
  const h = Number(m[4]);
  return `${dia}, ${(h % 12) || 12}:${m[5]} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}
const fechaHoraServidor = (f) => {
  if (!f) return '';
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? '' : new Date(t).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const quienDijo = (c) => (c.propietario_nombre ? `${c.propietario_nombre}${c.propiedad ? ` · ${c.propiedad}` : ''}` : c.autor_texto || '—');

// La captura es privada: se pide con la sesión y se muestra en una ventanita.
function VerCaptura({ id, onCerrar }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let u = null;
    let token = null;
    try { token = localStorage.getItem('ll_token'); } catch { /* sin almacenamiento */ }
    fetch(`/api/comentarios/${id}/captura`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'No se pudo abrir la captura. Revisa tu conexión y vuelve a intentar.'); return r.blob(); })
      .then((b) => { u = URL.createObjectURL(b); setUrl(u); })
      .catch((e) => setError(e.message));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Captura del comentario</h3>
        {error ? <p className="error">{error}</p> : !url ? <div className="cargando">Cargando…</div>
          : <img src={url} alt="Captura del comentario" style={{ width: '100%', borderRadius: 8, border: '1px solid var(--borde)' }} />}
        <div className="pie-modal"><button type="button" onClick={onCerrar}>Cerrar</button></div>
      </div>
    </div>
  );
}

function ModalAnotar({ medios, propietarios, onCerrar, onGuardado }) {
  const [d, setD] = useState({ propietario_id: '', autor_texto: '', medio: 'whatsapp', medio_detalle: '', fecha_comentario: ahoraRD(), texto: '' });
  const [noEsPropietario, setNoEsPropietario] = useState(false);
  const [captura, setCaptura] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const set = (k, v) => setD((x) => ({ ...x, [k]: v }));
  async function enviar(e) {
    e.preventDefault();
    if (!noEsPropietario && !d.propietario_id) { setError('Falta quién lo dijo: búscalo entre los propietarios o marca «No es propietario» y escribe su nombre.'); return; }
    if (!window.confirm('Una vez guardado, el comentario no se puede cambiar (si hay un error, se agrega una nota). ¿Guardarlo?')) return;
    setGuardando(true); setError(null);
    try {
      const r = await api.post('/comentarios', {
        ...d, propietario_id: noEsPropietario ? null : d.propietario_id, autor_texto: noEsPropietario ? d.autor_texto : '',
        captura_base64: captura || undefined,
      });
      onGuardado(r);
    } catch (err) { setError(err.message); setGuardando(false); }
  }
  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Anotar comentario</h3>
        <p className="descripcion" style={{ marginTop: 0 }}>Copia el comentario tal como lo escribió o lo dijo y adjunta la captura. Lo ve solo la Directiva y <strong>no se puede cambiar</strong> después de guardarlo.</p>
        <div className="campo">
          <label>¿Quién lo dijo? *</label>
          {noEsPropietario
            ? <input value={d.autor_texto} onChange={(e) => set('autor_texto', e.target.value)} placeholder="Nombre de la persona" required maxLength={120} />
            : <ElegirPropietario propietarios={propietarios} valor={d.propietario_id} onElegir={(v) => set('propietario_id', v)} requerido />}
          <label className="mc-check-pasaporte"><input type="checkbox" checked={noEsPropietario} onChange={(e) => setNoEsPropietario(e.target.checked)} /> No es propietario (escribir el nombre)</label>
        </div>
        <div className="fila">
          <div className="campo"><label>¿Dónde? *</label>
            <select value={d.medio} onChange={(e) => set('medio', e.target.value)}>
              {Object.entries(medios).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
            </select></div>
          <div className="campo"><label>Detalle (opcional)</label>
            <input value={d.medio_detalle} onChange={(e) => set('medio_detalle', e.target.value)} placeholder="Ej.: grupo Propietarios Lomas Lindas" maxLength={120} /></div>
        </div>
        <div className="campo"><label>Fecha y hora en que lo dijo *</label>
          <input type="datetime-local" value={d.fecha_comentario} max={ahoraRD()} required onChange={(e) => set('fecha_comentario', e.target.value)} /></div>
        <div className="campo"><label>Comentario *</label>
          <textarea rows={5} value={d.texto} required maxLength={5000} onChange={(e) => set('texto', e.target.value)} placeholder="Texto exacto del comentario" /></div>
        <div className="campo"><label>Captura de pantalla (recomendada: es la prueba)</label>
          <ElegirArchivo texto="📷 Elegir captura" onChange={(e) => e.target.files?.[0] && archivoAImagenBase64(e.target.files[0], 1600, 0.85).then(setCaptura)} />
          {captura && <img src={captura} alt="Vista previa de la captura" style={{ marginTop: 8, maxWidth: '100%', maxHeight: 220, borderRadius: 8, border: '1px solid var(--borde)' }} />}
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}

export default function RegistroComentarios() {
  const [datos, setDatos] = useState(null);
  const [propietarios, setPropietarios] = useState([]);
  const [error, setError] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [medio, setMedio] = useState('');
  const [verBorrados, setVerBorrados] = useState(false);
  const [anotar, setAnotar] = useState(false);
  const [captura, setCaptura] = useState(null);
  const [nota, setNota] = useState({}); // id -> texto de la nota en edición
  const [aviso, setAviso] = useState(null);

  const cargar = () => api.get(`/comentarios${verBorrados ? '?borrados=1' : ''}`).then((r) => { setDatos(r); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, [verBorrados]); // eslint-disable-line
  useEffect(() => { api.get('/comentarios/propietarios').then(setPropietarios).catch(() => {}); }, []);

  const lista = useMemo(() => {
    const p = palabrasBusqueda(buscar);
    return (datos?.comentarios || []).filter((c) => (!medio || c.medio === medio)
      && coincide(p, c.propietario_nombre, c.propiedad, c.autor_texto, c.texto, c.medio_detalle, ...c.notas.map((n) => n.texto)));
  }, [datos, buscar, medio]);

  async function guardarNota(c) {
    const texto = String(nota[c.id] || '').trim();
    if (!texto) return;
    try {
      const r = await api.post(`/comentarios/${c.id}/notas`, { texto });
      setDatos((x) => ({ ...x, comentarios: x.comentarios.map((y) => (y.id === c.id ? r : y)) }));
      setNota((x) => { const n = { ...x }; delete n[c.id]; return n; });
    } catch (e) { setAviso(e.message); }
  }
  async function borrar(c) {
    const motivo = window.prompt(`¿Por qué se borra el comentario de ${quienDijo(c)}? (queda guardado quién lo borró y por qué)`);
    if (motivo == null) return;
    try { await api.del(`/comentarios/${c.id}`, { motivo }); cargar(); } catch (e) { setAviso(e.message); }
  }

  if (error) return <p className="error">{error}</p>;
  if (!datos) return <div className="cargando">Cargando…</div>;
  const medios = datos.medios || {};

  return (
    <div className="registro-comentarios">
      <p className="descripcion">Comentarios de los propietarios con fecha, autor y captura, para tenerlos a mano si después se niegan. <strong>Solo lo ve la Directiva.</strong> Lo anotado no se cambia: si hay un error, agrega una nota.</p>
      <div className="acciones" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" onClick={() => setAnotar(true)}>+ Anotar comentario</button>
        {datos.puede_borrar && (
          <label className="mc-check-pasaporte" style={{ margin: 0 }}><input type="checkbox" checked={verBorrados} onChange={(e) => setVerBorrados(e.target.checked)} /> Ver los borrados</label>
        )}
      </div>
      <div className="fila" style={{ marginBottom: 8 }}>
        <input type="search" className="lista-buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="🔍 Persona, casa o palabra" />
        <select value={medio} onChange={(e) => setMedio(e.target.value)} aria-label="Dónde lo dijo">
          <option value="">Todos los medios</option>
          {Object.entries(medios).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
        </select>
      </div>
      {aviso && <p className="error">{aviso}</p>}
      {lista.length === 0 ? (
        <p className="descripcion">{datos.comentarios.length
          ? 'Ningún comentario coincide con la búsqueda. Prueba con otra palabra o elige «Todos los medios».'
          : verBorrados ? 'No hay comentarios borrados.' : 'Todavía no hay comentarios anotados. Toca «+ Anotar comentario» para guardar el primero.'}</p>
      ) : (
        <div style={{ display: 'grid', gap: 10 }}>
          {lista.map((c) => (
            <div key={c.id} className="card" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <strong>🗣️ {quienDijo(c)}</strong>
                <span className="badge gris">{medios[c.medio] || c.medio}{c.medio_detalle ? ` · ${c.medio_detalle}` : ''}</span>
              </div>
              <div style={{ fontSize: 14, color: 'var(--texto-suave)', margin: '2px 0 8px' }}>🗓️ {fechaBonita(c.fecha_comentario)}</div>
              <blockquote style={{ margin: 0, padding: '8px 12px', borderLeft: '4px solid var(--verde-claro)', background: 'var(--verde-muy-claro)', borderRadius: 6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.texto}</blockquote>
              <div style={{ fontSize: 13, color: 'var(--texto-suave)', marginTop: 6 }}>
                Anotado por {c.anotado_por_nombre || '—'} el {fechaHoraServidor(c.creado_en)}
                {c.tiene_captura && <> · <button type="button" className="enlace" onClick={() => setCaptura(c.id)}>📷 Ver captura</button></>}
                {!c.tiene_captura && ' · sin captura'}
              </div>
              {c.eliminado_en && <p className="esperados-falta" style={{ margin: '6px 0 0' }}>🗑️ Borrado por {c.eliminado_por_nombre} el {fechaHoraServidor(c.eliminado_en)}. Motivo: {c.motivo_eliminacion}</p>}
              {c.notas.map((n) => (
                <div key={n.id} style={{ fontSize: 14, marginTop: 6, paddingLeft: 10, borderLeft: '3px solid #e0b252' }}>
                  📝 <strong>Nota:</strong> <span style={{ whiteSpace: 'pre-wrap' }}>{n.texto}</span>
                  <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>{n.anotado_por_nombre || '—'} · {fechaHoraServidor(n.creado_en)}</div>
                </div>
              ))}
              {!c.eliminado_en && (nota[c.id] === undefined ? (
                <div className="acciones" style={{ gap: 8, marginTop: 8 }}>
                  <button type="button" className="secundario chico" onClick={() => setNota((x) => ({ ...x, [c.id]: '' }))}>📝 Agregar nota</button>
                  {datos.puede_borrar && <button type="button" className="peligro chico" onClick={() => borrar(c)}>Borrar</button>}
                </div>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <textarea rows={2} value={nota[c.id]} maxLength={2000} onChange={(e) => setNota((x) => ({ ...x, [c.id]: e.target.value }))} placeholder="Corrección o aclaración (no cambia el comentario)" style={{ width: '100%' }} />
                  <div className="acciones" style={{ gap: 8, marginTop: 4 }}>
                    <button type="button" className="chico" disabled={!String(nota[c.id]).trim()} onClick={() => guardarNota(c)}>Guardar nota</button>
                    <button type="button" className="secundario chico" onClick={() => setNota((x) => { const n = { ...x }; delete n[c.id]; return n; })}>Cancelar</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {anotar && <ModalAnotar medios={medios} propietarios={propietarios} onCerrar={() => setAnotar(false)}
        onGuardado={(r) => { setAnotar(false); setDatos((x) => ({ ...x, comentarios: [r, ...x.comentarios].sort((a, b) => String(b.fecha_comentario).localeCompare(String(a.fecha_comentario))) })); }} />}
      {captura && <VerCaptura id={captura} onCerrar={() => setCaptura(null)} />}
    </div>
  );
}
