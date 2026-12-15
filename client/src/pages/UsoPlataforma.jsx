// Uso de la plataforma (pedido de Carlos, 13-dic-2026; solo el administrador):
// quién entró, cuántas veces y cuánto tiempo, por grupo y por fechas.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { hoyLocal } from '../lib/format.jsx';

const GRUPOS = [
  { k: 'directiva', t: '🏛️ Directiva' },
  { k: 'propietario', t: '🏡 Propietarios' },
  { k: 'personal', t: '👮‍♂️ Personal y oficina' },
  { k: 'todos', t: 'Todos' },
];
const masDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const PERIODOS = [
  { k: 'hoy', t: 'Hoy', desde: () => hoyLocal() },
  { k: '7', t: '7 días', desde: () => masDias(hoyLocal(), -6) },
  { k: '30', t: '30 días', desde: () => masDias(hoyLocal(), -29) },
  { k: 'todo', t: 'Todo', desde: () => null },
];

export function duracion(seg) {
  const s = Number(seg) || 0;
  if (s < 60) return 'menos de 1 min';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
const cuando = (iso) => (iso ? new Date(iso).toLocaleString('es-DO', {
  timeZone: 'America/Santo_Domingo', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}) : '—');

function Detalle({ persona, desde, hasta }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    const q = new URLSearchParams({ ...(desde ? { desde } : {}), hasta });
    api.get(`/uso/${persona.id}?${q}`).then(setD).catch((e) => setError(e.message));
  }, [persona.id, desde, hasta]);
  if (error) return <p className="error">{error}</p>;
  if (!d) return <div className="cargando">Cargando…</div>;
  return (
    <ul className="uso-entradas">
      {d.entradas.map((e, i) => (
        <li key={i}><span>{cuando(e.inicio)}</span><b>{duracion(e.segundos)}</b></li>
      ))}
      {d.entradas.length >= 300 && <li className="uso-nota">Se muestran las 300 más recientes. Elige menos días para ver las anteriores.</li>}
    </ul>
  );
}

export default function UsoPlataforma() {
  const [grupo, setGrupo] = useState('directiva');
  const [periodo, setPeriodo] = useState('30');
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [abierto, setAbierto] = useState(null);
  const [verSin, setVerSin] = useState(false);

  const hasta = hoyLocal();
  const desde = PERIODOS.find((p) => p.k === periodo).desde();
  useEffect(() => {
    setDatos(null); setAbierto(null);
    const q = new URLSearchParams({ ...(desde ? { desde } : {}), hasta });
    api.get(`/uso?${q}`).then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  }, [periodo]); // eslint-disable-line react-hooks/exhaustive-deps

  const lista = useMemo(() => (datos?.personas || []).filter((p) => grupo === 'todos' || p.grupo === grupo), [datos, grupo]);
  const con = lista.filter((p) => p.entradas > 0).sort((a, b) => b.entradas - a.entradas || b.segundos - a.segundos);
  const sin = lista.filter((p) => p.entradas === 0).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const totalEntradas = con.reduce((s, p) => s + p.entradas, 0);
  const totalSeg = con.reduce((s, p) => s + p.segundos, 0);

  return (
    <div>
      <div className="barra"><div><h2>⏱️ Uso de la plataforma</h2></div></div>
      <p className="uso-nota">
        Cada vez que alguien abre la app cuenta como una entrada; si la deja más de 5 minutos, la próxima vez es otra.
        El tiempo es aproximado (al minuto).
        {datos && (datos.registro_desde
          ? <> Se registra desde el <b>{cuando(datos.registro_desde)}</b>: lo anterior no quedó guardado.</>
          : <> Todavía no hay entradas registradas: se empiezan a anotar desde esta versión.</>)}
      </p>
      <div className="uso-chips">
        {PERIODOS.map((p) => <button type="button" key={p.k} className={`tc-chip ${periodo === p.k ? 'sel' : ''}`} onClick={() => setPeriodo(p.k)}>{p.t}</button>)}
      </div>
      <div className="uso-chips">
        {GRUPOS.map((g) => <button type="button" key={g.k} className={`tc-chip ${grupo === g.k ? 'sel' : ''}`} onClick={() => setGrupo(g.k)}>{g.t}</button>)}
      </div>
      {error && <p className="error">{error}</p>}
      {!datos && !error && <div className="cargando">Cargando…</div>}
      {datos && (
        <>
          <div className="uso-resumen">
            <div><b>{con.length}</b><small>de {lista.length} entraron</small></div>
            <div><b>{totalEntradas}</b><small>entradas</small></div>
            <div><b>{duracion(totalSeg)}</b><small>en total</small></div>
          </div>
          {con.length === 0 && <p className="tu-vacio">Nadie de este grupo entró en estas fechas.</p>}
          {con.map((p) => (
            <div key={p.id} className={`uso-persona ${abierto === p.id ? 'abierta' : ''}`}>
              <button type="button" className="uso-fila" onClick={() => setAbierto(abierto === p.id ? null : p.id)}>
                <span className="uso-nombre">{p.nombre}{p.cargo && <small>{p.cargo}</small>}</span>
                <span className="uso-datos">
                  <b>🔁 {p.entradas} {p.entradas === 1 ? 'entrada' : 'entradas'}</b>
                  <span>⏱️ {duracion(p.segundos)} en total · {duracion(p.segundos / p.entradas)} cada vez</span>
                  <span>Última: {cuando(p.ultima)}</span>
                </span>
              </button>
              {abierto === p.id && <Detalle persona={p} desde={desde} hasta={hasta} />}
            </div>
          ))}
          {sin.length > 0 && (
            <div className="uso-sin">
              <button type="button" className="tc-boton" onClick={() => setVerSin(!verSin)}>
                😴 No han entrado en estas fechas: {sin.length} {verSin ? '▲' : '▼'}
              </button>
              {verSin && <ul>{sin.map((p) => <li key={p.id}>{p.nombre}{p.cargo ? ` · ${p.cargo}` : ''}</li>)}</ul>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
