// Proveedores de servicios para los propietarios y calificación del servicio.
// Cada servicio se representa con un ícono (filtros, tarjetas y calificación).
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { hoyLocal } from '../lib/format.jsx';
import { numeroParaMarcar, numeroWhatsApp, TextoConTelefonos } from '../lib/telefonos.jsx';
import { ActivarNotificaciones } from './Avisos.jsx';

export const SERVICIOS_HOGAR = {
  plomeria: { t: 'Plomería', i: '🚿' },
  aire: { t: 'Aire acondicionado', i: '❄️' },
  electricidad: { t: 'Electricidad', i: '⚡' },
  gas: { t: 'Gas GLP', i: '🔥' },
  jardineria: { t: 'Jardinería', i: '🌿' },
  piscina: { t: 'Piscina', i: '🏊' },
  limpieza: { t: 'Limpieza', i: '🧽' },
  cocina: { t: 'Cocina', i: '🍳' },
  pintura: { t: 'Pintura', i: '🎨' },
  construccion: { t: 'Construcción', i: '🧱' },
  herreria: { t: 'Herrería', i: '⚒️' },
  carpinteria: { t: 'Carpintería', i: '🪚' },
  cerrajeria: { t: 'Cerrajería', i: '🔑' },
  fumigacion: { t: 'Fumigación', i: '🐜' },
  tecnologia: { t: 'Internet y cámaras', i: '📡' },
  mudanza: { t: 'Mudanzas y transporte', i: '🚚' },
  colmado: { t: 'Colmado', i: '🛒' },
  comida: { t: 'Comida y restaurantes', i: '🍽️' },
  agua: { t: 'Agua (botellones)', i: '💧' },
  hospedaje: { t: 'Hospedaje', i: '🏨' },
  taxi: { t: 'Taxi', i: '🚕' },
  motoconcho: { t: 'Motoconcho', i: '🛵' },
  medico: { t: 'Médicos', i: '🩺' },
  farmacia: { t: 'Farmacia', i: '💊' },
  veterinario: { t: 'Veterinario', i: '🐾' },
  mecanico: { t: 'Mecánico y gomero', i: '🔧' },
  lavanderia: { t: 'Lavandería', i: '🧺' },
  belleza: { t: 'Salón y barbería', i: '💇' },
  masajes: { t: 'Masajes', i: '💆' },
  otro: { t: 'Otros servicios', i: '🛠️' },
};
const servicio = (c) => SERVICIOS_HOGAR[c] || SERVICIOS_HOGAR.otro;
const CRITERIOS = [
  { k: 'puntualidad', t: 'Puntualidad', i: '⏰' },
  { k: 'calidad', t: 'Calidad del trabajo', i: '🔧' },
  { k: 'precio', t: 'Precio justo', i: '💵' },
  { k: 'limpieza', t: 'Orden y limpieza', i: '🧹' },
];

// Estrellas de solo lectura: ★★★★☆ 4.2 (12)
export function Estrellas({ valor, total, chico = false }) {
  if (valor == null) return <span className="pv-sin">☆ Sin calificaciones aún</span>;
  const llenas = Math.round(valor);
  return (
    <span className={`pv-estrellas ${chico ? 'chico' : ''}`} aria-label={`${valor} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => <b key={n} className={n <= llenas ? 'on' : ''}>★</b>)}
      <strong>{Number(valor).toFixed(1)}</strong>
      {total != null && <small>({total} {total === 1 ? 'calificación' : 'calificaciones'})</small>}
    </span>
  );
}

function SelectorEstrellas({ valor, onChange, etiqueta }) {
  return (
    <div className="pv-selector" role="radiogroup" aria-label={etiqueta}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button type="button" key={n} className={n <= (valor || 0) ? 'on' : ''} aria-label={`${n} estrella${n > 1 ? 's' : ''}`}
          aria-checked={valor === n} role="radio" onClick={() => onChange(valor === n ? null : n)}>★</button>
      ))}
    </div>
  );
}

// «hace 5 min», «hace 2 h», «ayer»: cuándo se publicó una novedad.
export function haceCuanto(fecha) {
  const t = fecha instanceof Date ? fecha.getTime() : Date.parse(String(fecha).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(fecha)) ? '' : 'Z'));
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (min < 1) return 'ahora mismo';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return h < 48 ? 'ayer' : `hace ${Math.round(h / 24)} días`;
}

// Una novedad de proveedor: «🛒 Colmado Lomas Lindas · hace 5 min — Llegó el hielo».
export function NovedadTarjeta({ n, alQuitar }) {
  const wa = numeroWhatsApp(n.whatsapp || n.telefono);
  return (
    <div className="pv-novedad">
      <div className="pv-nov-cab"><span aria-hidden="true">{servicio(n.categorias?.[0]).i}</span> <strong>{n.proveedor}</strong> <small>· {haceCuanto(n.creado_en)}</small></div>
      <p>{n.texto}</p>
      <div className="pv-nov-acciones">
        {n.telefono && <a href={`tel:${numeroParaMarcar(n.telefono)}`}>📞 Llamar</a>}
        {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>}
        {alQuitar && <button type="button" className="av-link pv-nov-quitar" onClick={() => alQuitar(n)}>Quitar aviso</button>}
      </div>
    </div>
  );
}

// Inicio del portal: las novedades vigentes de los proveedores (nada si no hay).
export function NovedadesProveedores({ alVerTodo }) {
  const [lista, setLista] = useState([]);
  useEffect(() => { api.get('/proveedores/novedades').then(setLista).catch(() => {}); }, []);
  if (!lista.length) return null;
  return (
    <div className="card pv-novedades">
      <h3>🛒 Novedades de los proveedores</h3>
      {lista.slice(0, 3).map((n) => <NovedadTarjeta key={n.id} n={n} />)}
      <button type="button" className="av-link" onClick={alVerTodo}>{lista.length > 3 ? `Ver las ${lista.length} novedades →` : '🔔 Elegir de quién recibir avisos →'}</button>
    </div>
  );
}

const TEXTO_GENERAL = { 1: 'Muy malo', 2: 'Malo', 3: 'Regular', 4: 'Bueno', 5: 'Excelente' };

function Calificar({ proveedor, alCerrar, alGuardar }) {
  const [f, setF] = useState({ servicio: proveedor.categorias[0] || 'otro', fecha_servicio: hoyLocal(), general: null, puntualidad: null, calidad: null, precio: null, limpieza: null, recomendaria: null, comentario: '' });
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));

  async function enviar(e) {
    e.preventDefault(); setError(null);
    if (!f.general) return setError('Elige la calificación general (de 1 a 5 estrellas).');
    if (f.general <= 2 && !f.comentario.trim()) return setError('Cuéntanos brevemente qué pasó: nos ayuda a mejorar el servicio.');
    setEnviando(true);
    try { await api.post(`/proveedores/${proveedor.id}/calificar`, f); alGuardar(); } catch (err) { setError(err.message); } finally { setEnviando(false); }
  }

  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal pv-calificar" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Calificar a {proveedor.nombre}</h3>
        <div className="campo"><label>¿Qué servicio recibiste?</label>
          <div className="pv-chips">
            {proveedor.categorias.map((c) => (
              <button type="button" key={c} className={`pv-chip ${f.servicio === c ? 'sel' : ''}`} onClick={() => pon('servicio', c)}>
                <span aria-hidden="true">{servicio(c).i}</span> {servicio(c).t}
              </button>
            ))}
          </div>
        </div>
        <div className="campo"><label>Fecha del servicio</label><input type="date" value={f.fecha_servicio} max={hoyLocal()} onChange={(e) => pon('fecha_servicio', e.target.value)} /></div>
        <div className="campo pv-general"><label>Calificación general *</label>
          <SelectorEstrellas valor={f.general} onChange={(v) => pon('general', v)} etiqueta="Calificación general" />
          <span className="pv-texto-gral">{f.general ? TEXTO_GENERAL[f.general] : 'Toca las estrellas'}</span>
        </div>
        {CRITERIOS.map((c) => (
          <div key={c.k} className="pv-criterio">
            <span><span aria-hidden="true">{c.i}</span> {c.t}</span>
            <SelectorEstrellas valor={f[c.k]} onChange={(v) => pon(c.k, v)} etiqueta={c.t} />
          </div>
        ))}
        <div className="campo"><label>¿Lo recomendarías a otros vecinos?</label>
          <div className="pv-sino">
            <button type="button" className={f.recomendaria === true ? 'sel si' : ''} onClick={() => pon('recomendaria', f.recomendaria === true ? null : true)}>👍 Sí</button>
            <button type="button" className={f.recomendaria === false ? 'sel no' : ''} onClick={() => pon('recomendaria', f.recomendaria === false ? null : false)}>👎 No</button>
          </div>
        </div>
        <div className="campo"><label>Comentario {f.general && f.general <= 2 ? '*' : '(opcional)'}</label>
          <textarea rows={3} maxLength={1000} value={f.comentario} onChange={(e) => pon('comentario', e.target.value)}
            placeholder="¿Qué te gustó? ¿Qué se puede mejorar? Llegó a tiempo, dejó limpio, cobró lo acordado…" />
        </div>
        <p className="descripcion" style={{ marginTop: 0 }}>🔒 Tu comentario lo ven solo la oficina y la Directiva. Los vecinos ven el promedio de estrellas.</p>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar calificación'}</button>
        </div>
      </form>
    </div>
  );
}

// Directorio para el portal del residente.
export default function DirectorioProveedores({ propiedad }) {
  const { usuario } = useAuth();
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('');
  const [calificando, setCalificando] = useState(null);
  const [gracias, setGracias] = useState(null);
  const [error, setError] = useState(null);

  const [novedades, setNovedades] = useState([]);
  const cargar = () => api.get('/proveedores').then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); api.get('/proveedores/novedades').then(setNovedades).catch(() => {}); }, []);
  const esResidente = ['propietario', 'inquilino'].includes(usuario?.rol);
  async function avisarme(p) {
    setError(null);
    try {
      const r = await api.post(`/proveedores/${p.id}/avisarme`, { activo: !p.me_avisa });
      setLista((l) => l.map((x) => (x.id === p.id ? { ...x, me_avisa: r.me_avisa } : x)));
    } catch (err) { setError(err.message); }
  }

  const disponibles = useMemo(() => {
    const set = new Set(); (lista || []).forEach((p) => p.categorias.forEach((c) => set.add(c)));
    return Object.keys(SERVICIOS_HOGAR).filter((c) => set.has(c));
  }, [lista]);
  const visibles = (lista || []).filter((p) => !filtro || p.categorias.includes(filtro));

  return (
    <div className="proveedores">
      <p className="descripcion">Proveedores recomendados para tu casa y tu familia: técnicos, comida, transporte, salud y más. Después de cada servicio, <strong>califícalo</strong>: así la Directiva monitorea la calidad y los vecinos eligen mejor.</p>
      {error && <p className="error">{error}</p>}
      {gracias && <div className="card pv-gracias">⭐ ¡Gracias por calificar a <strong>{gracias}</strong>! Tu opinión ayuda a mantener la calidad del servicio en Lomas Lindas.</div>}
      {disponibles.length > 1 && (
        <div className="pv-filtros">
          <button type="button" className={`pv-cat ${!filtro ? 'sel' : ''}`} onClick={() => setFiltro('')}><span aria-hidden="true">🏠</span><small>Todos</small></button>
          {disponibles.map((c) => (
            <button type="button" key={c} className={`pv-cat ${filtro === c ? 'sel' : ''}`} onClick={() => setFiltro(filtro === c ? '' : c)}>
              <span aria-hidden="true">{servicio(c).i}</span><small>{servicio(c).t}</small>
            </button>
          ))}
        </div>
      )}
      {!lista ? <div className="cargando">Cargando…</div>
        : visibles.length === 0 ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay proveedores en esta categoría.</p></div>
          : visibles.map((p) => {
            const wa = numeroWhatsApp(p.whatsapp || p.telefono);
            const texto = `Hola, ${p.contacto || p.nombre}. Soy ${usuario?.nombre || ''}${propiedad ? `, de ${propiedad}` : ''} en Lomas Lindas. Necesito un servicio de `;
            return (
              <div key={p.id} className="card pv-card">
                <div className="pv-iconos" aria-hidden="true">{p.categorias.slice(0, 3).map((c) => <span key={c}>{servicio(c).i}</span>)}</div>
                <div className="pv-info">
                  <strong className="pv-nombre">{p.nombre}</strong>
                  {p.contacto && <div className="ag-meta">Contacto: {p.contacto}</div>}
                  <Estrellas valor={p.stats?.promedio} total={p.stats?.total} />
                  {p.stats?.recomiendan_pct != null && <div className="ag-meta">👍 {p.stats.recomiendan_pct}% lo recomienda</div>}
                  <div className="pv-chips">{p.categorias.map((c) => <span key={c} className="pv-chip"><span aria-hidden="true">{servicio(c).i}</span> {servicio(c).t}</span>)}</div>
                  {p.descripcion && <p className="ag-desc"><TextoConTelefonos texto={p.descripcion} /></p>}
                  {p.horario && <div className="ag-meta">🕒 {p.horario}</div>}
                  {novedades.filter((n) => n.proveedor_id === p.id).map((n) => (
                    <div key={n.id} className="pv-nov-propia">📢 {n.texto} <small>· {haceCuanto(n.creado_en)}</small></div>
                  ))}
                  <div className="pv-botones">
                    {p.telefono && <a className="pv-llamar" href={`tel:${numeroParaMarcar(p.telefono)}`}>📞 Llamar</a>}
                    {wa && <a className="pv-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer">WhatsApp</a>}
                    <button type="button" className="pv-calificar-btn" onClick={() => { setGracias(null); setCalificando(p); }}>⭐ Calificar servicio</button>
                  </div>
                  {p.mi_ultima && <div className="ag-meta">✔️ Ya lo calificaste antes. Puedes calificar cada servicio nuevo.</div>}
                  {esResidente && (
                    <button type="button" className={`pv-avisarme ${p.me_avisa ? 'on' : ''}`} onClick={() => avisarme(p)}>
                      {p.me_avisa ? '🔔 Te avisamos cuando publique (toca para dejar de recibir)' : '🔕 Avisarme cuando publique novedades'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      {esResidente && (lista || []).some((p) => p.me_avisa) && (
        <div className="card pv-pie">
          <p className="descripcion" style={{ marginTop: 0 }}>🔔 Para que los avisos te lleguen al celular, las notificaciones deben estar activadas aquí:</p>
          <ActivarNotificaciones compacto />
        </div>
      )}
      <p className="descripcion pv-pie">¿Conoces un proveedor serio y de calidad? Recomiéndalo a la oficina para evaluarlo e incluirlo.</p>
      {calificando && <Calificar proveedor={calificando} alCerrar={() => setCalificando(null)} alGuardar={() => { setGracias(calificando.nombre); setCalificando(null); cargar(); try { window.scrollTo(0, 0); } catch { /* */ } }} />}
    </div>
  );
}
