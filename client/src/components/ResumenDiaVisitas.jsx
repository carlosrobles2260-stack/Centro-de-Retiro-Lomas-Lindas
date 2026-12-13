import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

// Resumen del día en «Registro de visitas» (13-dic-2026): de los visitantes
// que entraron hoy (Portón con QR + garita), cuántos salieron, quiénes, y
// quiénes siguen dentro. Aparte, los que siguen «dentro» desde otro día
// (casi siempre: se fueron sin que nadie marcara su salida).

// «3:45 p. m.» en hora de RD (el servidor guarda la hora universal).
function hora(f) {
  if (!f) return '—';
  const s = String(f);
  const t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return Number.isNaN(t.getTime()) ? '—' : t.toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' });
}
function diaCorto(f) {
  const s = String(f || '');
  const t = new Date(/Z$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return Number.isNaN(t.getTime()) ? '' : t.toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short' });
}
const casa = (p) => (p.propietario ? `🏠 ${p.propietario}${p.propiedad ? ` · ${p.propiedad}` : ''}` : p.institucion ? `🏛️ ${p.institucion}` : 'Sin propietario (servicios)');

// Invitados de hoy agrupados por propietario (o institución), con su estado:
// dentro, ya salieron del residencial y aún no llegan. Igual que el resumen
// que cada propietario ve en su portal.
function porPropietario(r) {
  const mapa = new Map();
  const poner = (p, estado) => {
    const clave = p.propietario ? `p:${p.propietario}` : p.institucion ? `i:${p.institucion}` : 'sin';
    const g = mapa.get(clave) || { clave, nombre: p.propietario, institucion: p.institucion, propiedad: p.propiedad, personas: [], dentro: 0, salio: 0, espera: 0, acomp: 0 };
    g.personas.push({ ...p, estado });
    g[estado] += 1;
    g.acomp += Number(estado === 'espera' ? p.acompanantes : estado === 'dentro' ? p.acompanantes_dentro : 0) || 0;
    if (!g.propiedad && p.propiedad) g.propiedad = p.propiedad;
    mapa.set(clave, g);
  };
  r.siguen_lista.forEach((p) => poner(p, 'dentro'));
  r.salieron_lista.forEach((p) => poner(p, 'salio'));
  r.no_ingresaron_lista.forEach((p) => poner(p, 'espera'));
  const orden = { dentro: 0, espera: 1, salio: 2 };
  return [...mapa.values()]
    .map((g) => ({ ...g, personas: g.personas.sort((a, b) => orden[a.estado] - orden[b.estado] || String(a.nombre).localeCompare(String(b.nombre))) }))
    .sort((a, b) => b.personas.length - a.personas.length || String(a.nombre || a.institucion || 'zz').localeCompare(String(b.nombre || b.institucion || 'zz')));
}
const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const via = (p) => (p.origen === 'porton' ? '📲 QR' : '📝 Garita');

export default function ResumenDiaVisitas({ recarga, onVer }) {
  const [r, setR] = useState(null);
  const [abierto, setAbierto] = useState('');
  const [buscar, setBuscar] = useState('');
  useEffect(() => { api.get('/visitas/resumen-dia').then(setR).catch(() => setR(null)); }, [recarga]);
  if (!r) return null;
  const alternar = (k) => setAbierto((a) => (a === k ? '' : k));
  const pl = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  return (
    <div className="card rv-resumen">
      <h3>📊 Visitas de hoy</h3>
      <div className="rv-cifras">
        <div className="rv-cifra total">
          <span className="rv-num">{r.total}</span><span>👥 total de invitados</span>
          <small>entraron + no ingresaron</small>
        </div>
        <button type="button" className={`rv-cifra dentro ${abierto === 'siguen' ? 'sel' : ''}`} onClick={() => alternar('siguen')} disabled={!r.entraron}>
          <span className="rv-num">{r.entraron}</span><span>⬇️ entraron</span>
          <small>🟢 {r.siguen_dentro} {r.siguen_dentro === 1 ? 'sigue' : 'siguen'} dentro{r.acompanantes_dentro > 0 ? ` (+${r.acompanantes_dentro} acomp.)` : ''}</small>
        </button>
        <button type="button" className={`rv-cifra ${abierto === 'salieron' ? 'sel' : ''}`} onClick={() => alternar('salieron')} disabled={!r.salieron}>
          <span className="rv-num">{r.salieron}</span><span>👋 salieron</span>
          <small>de los que entraron hoy</small>
        </button>
        <button type="button" className={`rv-cifra espera ${abierto === 'no' ? 'sel' : ''}`} onClick={() => alternar('no')} disabled={!r.no_ingresaron}>
          <span className="rv-num">{r.no_ingresaron}</span><span>⏳ no ingresaron</span>
          <small>tienen invitación para hoy</small>
        </button>
      </div>
      <p className="rv-nota">Cuenta personas, no acompañantes. Toca una cifra para ver quiénes son.</p>

      {(() => {
        const todos = porPropietario(r);
        if (!todos.length) return null;
        const q = sinTildes(buscar).trim();
        const grupos = q ? todos.filter((g) => [g.nombre, g.institucion, g.propiedad, ...g.personas.map((p) => p.nombre)].some((t) => sinTildes(t).includes(q))) : todos;
        return (
          <div className="rv-props">
            <h4>🏠 Por propietario <small>({todos.length})</small></h4>
            {todos.length > 5 && <input className="rv-buscar" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="🔍 Propietario o invitado" />}
            {grupos.length === 0 && <p className="rv-nota">Nadie coincide con esa búsqueda. Revisa cómo lo escribiste.</p>}
            {grupos.map((g) => (
              <details key={g.clave} className="dentro-grupo rv-prop">
                <summary>
                  <span className="dentro-prop">
                    <strong>{g.institucion && !g.nombre ? `🏛️ ${g.institucion}` : g.nombre || 'Sin propietario (servicios)'}</strong>
                    {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
                    <span className="rv-prop-estados">
                      {g.dentro > 0 && <span className="badge verde">🟢 {g.dentro} dentro</span>}
                      {g.salio > 0 && <span className="badge gris">👋 {g.salio} {g.salio === 1 ? 'salió' : 'salieron'}</span>}
                      {g.espera > 0 && <span className="badge amarillo">⏳ {g.espera} sin llegar</span>}
                      {g.acomp > 0 && <span className="dentro-suave">+{g.acomp} acomp.</span>}
                    </span>
                  </span>
                  <span className="dentro-num" title="Total de invitados de hoy">{g.personas.length}</span>
                </summary>
                <ul className="rv-lista">
                  {g.personas.map((p) => (
                    <li key={`${p.estado}-${p.via || p.origen}-${p.visitante_id}`}>
                      <strong>{p.nombre}</strong>
                      {p.estado === 'dentro' && <span>🟢 Dentro · entró {hora(p.entrada)}{p.entro_con ? ` en el carro de ${p.entro_con}` : ''}{p.acompanantes_dentro > 0 ? ` · con ${pl(p.acompanantes_dentro, 'acompañante', 'acompañantes')}` : ''}</span>}
                      {p.estado === 'salio' && <span>👋 Ya salió · entró {hora(p.entrada)} · salió {hora(p.salida)}</span>}
                      {p.estado === 'espera' && <span>⏳ Aún no ha llegado{p.acompanantes > 0 ? ` · viene con ${pl(p.acompanantes, 'acompañante', 'acompañantes')}` : ''}{p.datos_completos ? '' : ' · le faltan datos (cédula o placa)'}</span>}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        );
      })()}

      {abierto === 'no' && (
        <ul className="rv-lista">
          {r.no_ingresaron_lista.map((p) => (
            <li key={`${p.via}-${p.visitante_id}`}>
              <strong>{p.nombre}</strong> <span className="rv-via">{p.via === 'garita' ? '📝 Anotado en garita' : '✉️ Invitación'}</span>
              <span>{casa(p)}</span>
              <span>{p.datos_completos ? '✅ Datos completos: puede entrar' : '⏳ Le faltan datos (cédula o placa)'}{p.acompanantes > 0 ? ` · viene con ${pl(p.acompanantes, 'acompañante', 'acompañantes')}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      {abierto === 'salieron' && (
        <ul className="rv-lista">
          {r.salieron_lista.map((p) => (
            <li key={p.visitante_id}>
              <strong>{p.nombre}</strong> <span className="rv-via">{via(p)}</span>
              <span>{casa(p)}</span>
              <span>⬇️ Entró {hora(p.entrada)} · ⬆️ Salió {hora(p.salida)}</span>
            </li>
          ))}
        </ul>
      )}
      {abierto === 'siguen' && (
        <ul className="rv-lista">
          {r.siguen_lista.length > 0 && <li className="rv-sub">🟢 Siguen dentro ({r.siguen_lista.length})</li>}
          {r.siguen_lista.map((p) => (
            <li key={p.visitante_id}>
              <strong>{p.nombre}</strong> <span className="rv-via">{via(p)}</span>
              <span>{casa(p)}</span>
              <span>⬇️ Entró {hora(p.entrada)}{p.entro_con ? ` en el carro de ${p.entro_con}` : ''}{p.acompanantes_dentro > 0 ? ` · con ${pl(p.acompanantes_dentro, 'acompañante', 'acompañantes')}` : ''}</span>
            </li>
          ))}
          {r.salieron_lista.length > 0 && <li className="rv-sub">👋 Ya salieron ({r.salieron_lista.length})</li>}
          {r.salieron_lista.map((p) => (
            <li key={`s-${p.visitante_id}`}>
              <strong>{p.nombre}</strong> <span className="rv-via">{via(p)}</span>
              <span>{casa(p)}</span>
              <span>⬇️ Entró {hora(p.entrada)} · ⬆️ Salió {hora(p.salida)}</span>
            </li>
          ))}
        </ul>
      )}
      {(abierto === 'salieron' || abierto === 'siguen') && onVer && (
        <button type="button" className="enlace" onClick={() => onVer(abierto === 'salieron' ? 'finalizada' : 'dentro')}>
          Ver en la lista de abajo →
        </button>
      )}

      {r.dentro_de_antes > 0 && (
        <details className="rv-antes">
          <summary>⚠️ {pl(r.dentro_de_antes, 'persona sigue', 'personas siguen')} «dentro» desde otro día</summary>
          <p className="rv-nota">Casi siempre se fueron sin escanear y nadie marcó su salida. Si ya no están, toca «Marcar salida» en «👥 Personas dentro ahora» (arriba) o «Registrar salida» en la lista.</p>
          <ul className="rv-lista">
            {r.antes_lista.map((p) => (
              <li key={p.visitante_id}>
                <strong>{p.nombre}</strong> <span className="rv-via">{via(p)}</span>
                <span>{casa(p)}</span>
                <span>⬇️ Entró el {diaCorto(p.entrada)} a las {hora(p.entrada)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
