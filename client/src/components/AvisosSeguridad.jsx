// Avisos de seguridad para los residentes (sin nombres) y su tarjeta en el Inicio.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { fechaHora } from '../lib/format.jsx';
import { TextoConTelefonos } from '../lib/telefonos.jsx';
import { TEMAS } from './Temas.jsx';

export const NIVEL = { informativo: ['ℹ️', 'Informativo', 'azul'], precaucion: ['⚠️', 'Precaución', 'amarillo'], urgente: ['🚨', 'Urgente', 'rojo'] };

// Recogido: solo el título; al tocarlo se despliega el detalle. Los urgentes
// vienen abiertos para que se lean sin tocar.
export function AvisoTarjeta({ a, acciones }) {
  const [i, t, c] = NIVEL[a.nivel] || NIVEL.precaucion;
  return (
    <details className={`card avs-item plegable n-${a.nivel}`} open={a.nivel === 'urgente'}>
      <summary className="plegable-cab">
        <strong className="plegable-tit"><span aria-hidden="true">{i}</span> {a.titulo}</strong>
        <span className="plegable-flecha" aria-hidden="true">›</span>
      </summary>
      <div className="plegable-cuerpo">
        <div className="avs-etiquetas"><span className={`badge ${c}`}>{t}</span>{acciones && TEMAS[a.tema] ? <span className="badge tema-badge">{TEMAS[a.tema].i} {TEMAS[a.tema].t}</span> : null}</div>
        <p className="ag-desc"><TextoConTelefonos texto={a.mensaje} /></p>
        <small className="ag-meta">{fechaHora(a.creado_en)}{a.vigente_hasta ? ` · vigente hasta el ${new Date(a.vigente_hasta + 'T12:00:00').toLocaleDateString('es-DO', { day: 'numeric', month: 'long' })}` : ''}{a.publicado_por_nombre ? ` · ${a.publicado_por_nombre}` : ''}</small>
        {acciones}
      </div>
    </details>
  );
}

// Lista completa (portal).
export default function AvisosSeguridad() {
  const [lista, setLista] = useState(null);
  useEffect(() => { api.get('/avisos-seguridad').then(setLista).catch(() => setLista([])); }, []);
  return (
    <div className="avisos-seg">
      <p className="descripcion">Avisos del equipo de seguridad y de la oficina sobre situaciones en Lomas Lindas. Te llegan también a la campanita 🔔.</p>
      {!lista ? <div className="cargando">Cargando…</div> : lista.length === 0
        ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>No hay avisos de seguridad.</p></div>
        : lista.map((a) => <AvisoTarjeta key={a.id} a={a} />)}
    </div>
  );
}

// Inicio: solo los vigentes; nada si no hay.
export function AvisosVigentes({ alVerTodo }) {
  const [lista, setLista] = useState([]);
  useEffect(() => { api.get('/avisos-seguridad?vigentes=1').then(setLista).catch(() => {}); }, []);
  if (!lista.length) return null;
  return (
    <div className="avs-vigentes">
      {lista.slice(0, 3).map((a) => <AvisoTarjeta key={a.id} a={a} />)}
      {lista.length > 3 && <button type="button" className="av-link" onClick={alVerTodo}>Ver los {lista.length} avisos →</button>}
    </div>
  );
}
