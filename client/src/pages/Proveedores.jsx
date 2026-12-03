// ERP: proveedores de servicios para los propietarios y monitoreo de la calidad
// según las calificaciones de los residentes. La oficina administra el
// directorio; la Directiva y la Presidencia consultan el monitoreo.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fecha } from '../lib/format.jsx';
import { Telefono } from '../lib/telefonos.jsx';
import { SERVICIOS_HOGAR, Estrellas } from '../components/Proveedores.jsx';

const ESTADOS = { aprobado: ['Aprobado', 'verde'], en_evaluacion: ['En evaluación', 'amarillo'], suspendido: ['Suspendido', 'rojo'] };
const servicio = (c) => SERVICIOS_HOGAR[c] || SERVICIOS_HOGAR.otro;
const CRIT = [['puntualidad', '⏰ Puntualidad'], ['calidad', '🔧 Calidad'], ['precio', '💵 Precio'], ['limpieza', '🧹 Limpieza']];

// Teléfono y WhatsApp del proveedor. Si son el mismo número se muestra una sola
// vez; si son distintos, los dos (el fijo sin botón de WhatsApp).
const soloCifras = (t) => String(t || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
function ContactoProveedor({ p }) {
  if (!p.telefono && !p.whatsapp) return <div className="ag-meta">📞 Sin teléfono</div>;
  if (!p.telefono || !p.whatsapp || soloCifras(p.telefono) === soloCifras(p.whatsapp)) {
    return <div className="ag-meta"><Telefono numero={p.whatsapp || p.telefono} /></div>;
  }
  return (
    <div className="ag-meta pv-telefonos">
      <span>Tel.: <Telefono numero={p.telefono} sinWhatsApp /></span>
      <span>WhatsApp: <Telefono numero={p.whatsapp} /></span>
    </div>
  );
}

function Barra({ valor }) {
  if (valor == null) return <span className="pv-sin">—</span>;
  const c = valor >= 4 ? 'verde' : valor >= 3 ? 'amarillo' : 'rojo';
  return <span className="pv-barra"><span className="pv-pista"><i className={c} style={{ width: `${(valor / 5) * 100}%` }} /></span><b>{valor.toFixed(1)}</b></span>;
}

function Formulario({ inicial, alCerrar, alGuardar }) {
  const [f, setF] = useState(() => ({ nombre: '', contacto: '', telefono: '', whatsapp: '', categorias: [], descripcion: '', horario: '', estado: 'aprobado', recomendado_por: '', notas_internas: '', ...inicial }));
  const [error, setError] = useState(null);
  const cambia = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const alterna = (c) => setF((x) => ({ ...x, categorias: x.categorias.includes(c) ? x.categorias.filter((y) => y !== c) : [...x.categorias, c] }));
  async function guardar(e) {
    e.preventDefault(); setError(null);
    try { if (f.id) await api.put(`/proveedores/${f.id}`, f); else await api.post('/proveedores', f); alGuardar(); } catch (err) { setError(err.message); }
  }
  async function eliminar() {
    if (!window.confirm(`¿Eliminar a ${f.nombre} del directorio?`)) return;
    try { await api.del(`/proveedores/${f.id}`); alGuardar(); } catch (err) { setError(err.message); }
  }
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{f.id ? 'Editar proveedor' : 'Nuevo proveedor'}</h3>
        <div className="campo"><label>Empresa o nombre del técnico *</label><input value={f.nombre} onChange={cambia('nombre')} required maxLength={100} /></div>
        <div className="campo"><label>Persona de contacto</label><input value={f.contacto || ''} onChange={cambia('contacto')} maxLength={80} /></div>
        <div className="fila">
          <div className="campo"><label>Teléfono</label><input value={f.telefono || ''} onChange={cambia('telefono')} inputMode="tel" placeholder="809-000-0000" /></div>
          <div className="campo"><label>WhatsApp</label><input value={f.whatsapp || ''} onChange={cambia('whatsapp')} inputMode="tel" placeholder="829-000-0000" /></div>
        </div>
        <div className="campo"><label>Servicios que ofrece *</label>
          <div className="pv-chips">
            {Object.entries(SERVICIOS_HOGAR).map(([k, v]) => (
              <button type="button" key={k} className={`pv-chip ${f.categorias.includes(k) ? 'sel' : ''}`} onClick={() => alterna(k)}><span aria-hidden="true">{v.i}</span> {v.t}</button>
            ))}
          </div>
        </div>
        <div className="campo"><label>Descripción (la ven los residentes)</label><textarea rows={3} value={f.descripcion || ''} onChange={cambia('descripcion')} maxLength={600} /></div>
        <div className="campo"><label>Horario de trabajo</label><input value={f.horario || ''} onChange={cambia('horario')} placeholder="Ej.: lunes a sábado, 8:00 a. m. a 5:00 p. m." maxLength={120} /></div>
        <div className="fila">
          <div className="campo"><label>Estado</label>
            <select value={f.estado} onChange={cambia('estado')}>{Object.entries(ESTADOS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select>
          </div>
          <div className="campo"><label>Recomendado por</label><input value={f.recomendado_por || ''} onChange={cambia('recomendado_por')} maxLength={80} /></div>
        </div>
        <div className="campo"><label>Notas internas (solo oficina y Directiva)</label><textarea rows={2} value={f.notas_internas || ''} onChange={cambia('notas_internas')} maxLength={1000} /></div>
        <p className="descripcion" style={{ marginTop: 0 }}>Solo los proveedores «Aprobados» aparecen en el portal de los residentes.</p>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {f.id && <button type="button" className="secundario ag-eliminar" onClick={eliminar}>Eliminar</button>}
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>
    </div>
  );
}

function Comentarios({ id }) {
  const [lista, setLista] = useState(null);
  useEffect(() => { api.get(`/proveedores/${id}/calificaciones`).then(setLista).catch(() => setLista([])); }, [id]);
  if (!lista) return <div className="cargando">Cargando…</div>;
  if (!lista.length) return <p className="descripcion">Aún no tiene calificaciones.</p>;
  return (
    <div className="pv-comentarios">
      {lista.map((c) => (
        <div key={c.id} className={`pv-comentario ${c.general <= 2 ? 'baja' : ''}`}>
          <div className="pv-com-cab">
            <Estrellas valor={c.general} chico />
            {c.servicio && <span className="pv-chip">{servicio(c.servicio).i} {servicio(c.servicio).t}</span>}
            {c.recomendaria === 1 && <span title="Lo recomendaría">👍</span>}{c.recomendaria === 0 && <span title="No lo recomendaría">👎</span>}
          </div>
          {c.comentario && <p>«{c.comentario}»</p>}
          <small>{c.usuario_nombre || 'Residente'}{c.propiedad ? ` · ${c.propiedad}` : ''} · {c.fecha_servicio ? `servicio del ${fecha(c.fecha_servicio)}` : fecha(c.creado_en)}</small>
        </div>
      ))}
    </div>
  );
}

export default function ProveedoresPagina() {
  const { usuario } = useAuth();
  const esOficina = ['admin', 'administracion'].includes(usuario?.rol);
  const [lista, setLista] = useState(null);
  const [orden, setOrden] = useState('atencion');
  const [abierto, setAbierto] = useState(null);
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);
  const cargar = () => api.get('/proveedores').then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  const ordenada = [...(lista || [])].sort((a, b) => {
    if (orden === 'nombre') return a.nombre.localeCompare(b.nombre);
    if (orden === 'servicios') return (b.stats.total || 0) - (a.stats.total || 0);
    // «Requieren atención»: primero los de peor promedio (los sin calificar, al final).
    const pa = a.stats.promedio ?? 99; const pb = b.stats.promedio ?? 99;
    return pa - pb || (b.stats.bajas || 0) - (a.stats.bajas || 0);
  });
  const conCalif = (lista || []).filter((p) => p.stats.total);
  const totalCalif = conCalif.reduce((s, p) => s + p.stats.total, 0);
  const promGeneral = totalCalif ? conCalif.reduce((s, p) => s + p.stats.promedio * p.stats.total, 0) / totalCalif : null;
  const alerta = (p) => p.stats.total > 0 && (p.stats.promedio < 3 || p.stats.bajas > 0);

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Proveedores de servicios</h2>
          <p className="descripcion">Directorio para los propietarios y monitoreo de la calidad según sus calificaciones. Cuando llega una calificación de 1 o 2 estrellas, la oficina, la Directiva y la Presidencia reciben un aviso.</p>
        </div>
        {esOficina && <button onClick={() => setEditando({})}>+ Nuevo proveedor</button>}
      </div>
      {error && <p className="error">{error}</p>}
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="etiqueta">Proveedores</div><div className="valor">{lista ? lista.length : '…'}</div></div>
        <div className="card stat"><div className="etiqueta">Calificaciones</div><div className="valor">{totalCalif}</div></div>
        <div className="card stat"><div className="etiqueta">Promedio general</div><div className="valor verde">{promGeneral ? `${promGeneral.toFixed(1)} ★` : '—'}</div></div>
        <div className="card stat"><div className="etiqueta">Requieren atención</div><div className="valor rojo">{(lista || []).filter(alerta).length}</div></div>
      </div>
      <div className="filtros" style={{ marginBottom: 12 }}>
        <select value={orden} onChange={(e) => setOrden(e.target.value)}>
          <option value="atencion">Ordenar: requieren atención primero</option>
          <option value="servicios">Ordenar: más calificados</option>
          <option value="nombre">Ordenar: por nombre</option>
        </select>
      </div>
      {!lista ? <div className="cargando">Cargando…</div> : ordenada.map((p) => (
        <div key={p.id} className={`card pv-mon ${alerta(p) ? 'alerta' : ''}`}>
          <div className="pv-mon-cab">
            <div className="pv-iconos" aria-hidden="true">{p.categorias.slice(0, 3).map((c) => <span key={c}>{servicio(c).i}</span>)}</div>
            <div className="pv-info">
              <strong className="pv-nombre" style={{ display: 'inline' }}>{p.nombre}</strong> <span className={`badge ${ESTADOS[p.estado]?.[1] || 'gris'}`}>{ESTADOS[p.estado]?.[0] || p.estado}</span>
              {alerta(p) && <span className="badge rojo" style={{ marginLeft: 6 }}>⚠️ Revisar</span>}
              <div className="ag-meta">{p.contacto ? `${p.contacto} · ` : ''}{p.categorias.map((c) => servicio(c).t).join(', ')}</div>
              <ContactoProveedor p={p} />
              <Estrellas valor={p.stats.promedio} total={p.stats.total} />
            </div>
          </div>
          {p.stats.total > 0 && (
            <div className="pv-criterios">
              {CRIT.map(([k, t]) => <div key={k}><span>{t}</span><Barra valor={p.stats[k]} /></div>)}
              <div><span>👍 Lo recomiendan</span><b>{p.stats.recomiendan_pct != null ? `${p.stats.recomiendan_pct}%` : '—'}</b></div>
              <div><span>⚠️ Calificaciones de 1–2★</span><b className={p.stats.bajas ? 'rojo' : ''}>{p.stats.bajas}</b></div>
            </div>
          )}
          {p.notas_internas && <p className="ag-desc">📝 {p.notas_internas}</p>}
          <div className="ag-acciones">
            <button type="button" className="av-link" onClick={() => setAbierto(abierto === p.id ? null : p.id)}>{abierto === p.id ? 'Ocultar comentarios' : `💬 Ver comentarios (${p.stats.total || 0})`}</button>
            {esOficina && <button type="button" className="av-link" onClick={() => setEditando({ ...p })}>✏️ Editar</button>}
          </div>
          {abierto === p.id && <Comentarios id={p.id} />}
        </div>
      ))}
      {editando && <Formulario inicial={editando} alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); cargar(); }} />}
    </div>
  );
}
