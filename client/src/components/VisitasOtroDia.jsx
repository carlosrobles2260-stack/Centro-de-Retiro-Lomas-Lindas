import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { coincide, palabrasBusqueda } from '../lib/buscarTexto.js';
import { Telefono } from '../lib/telefonos.jsx';

// Visitas de OTRO día, por propietario y solo para consultar (13-dic-2026):
// - Un día futuro: las visitas planificadas (⏳ por llegar).
// - Un día pasado: quién vino (con su hora de entrada y salida) y quién
//   estaba invitado y no vino.
// - Próximos días: todo lo planificado desde mañana, día por día.
// Los botones de entrada y salida solo están en «Hoy».

export const hoyRD = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
export const sumarDias = (dia, n) => new Date(Date.parse(`${dia}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export function nombreDia(dia) {
  const hoy = hoyRD();
  if (dia === hoy) return 'hoy';
  if (dia === sumarDias(hoy, 1)) return 'mañana';
  if (dia === sumarDias(hoy, -1)) return 'ayer';
  const d = new Date(`${dia}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? dia : d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}
function ms(f) {
  if (!f) return 0;
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? 0 : t;
}
const hora = (f) => (ms(f) ? new Date(ms(f)).toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' }) : '—');
// «el sábado 20 de diciembre» / «mañana»
export const conArticulo = (dia, art = 'el') => { const n = nombreDia(dia); return ['hoy', 'mañana', 'ayer'].includes(n) ? n : `${art} ${n}`; };
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const claveDe = (prop, inst) => (inst && !prop ? `i:${inst}` : prop ? `p:${prop}` : 'sin');

// Invitados planificados (respuesta de /acceso/esperados) → filas comunes.
const deEsperados = (personas) => (personas || []).map((p) => {
  const inst = p.institucion || null;
  return {
    propietario: inst ? null : p.propietario_nombre, institucion: inst, propiedad: p.propiedad, estado: 'espera',
    nombre: p.nombre, acomp: Number(p.acompanantes) || 0, placa: p.placa, a_pie: p.a_pie, grupo: p.grupo,
    via: p.via, falta: !p.datos_completos, telefono: p.telefono || null,
  };
});

function agrupar(filas) {
  const mapa = new Map();
  for (const f of filas) {
    const k = claveDe(f.propietario, f.institucion);
    if (!mapa.has(k)) mapa.set(k, { clave: k, nombre: f.propietario || null, institucion: f.institucion || null, propiedad: f.propiedad || null, filas: [] });
    const g = mapa.get(k);
    if (!g.propiedad && f.propiedad) g.propiedad = f.propiedad;
    g.filas.push(f);
  }
  return [...mapa.values()].map((g) => {
    const n = (e) => g.filas.filter((f) => f.estado === e).length;
    return { ...g, espera: n('espera'), vino: n('vino') + n('sigue'), sigue: n('sigue'), novino: n('novino'), acomp: g.filas.reduce((t, f) => t + (f.estado === 'espera' || f.estado === 'novino' ? f.acomp : 0), 0) };
  }).sort((a, b) => b.filas.length - a.filas.length || String(a.nombre || a.institucion || 'zz').localeCompare(String(b.nombre || b.institucion || 'zz'), 'es'));
}

export default function VisitasOtroDia({ modo, fecha }) {
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    setDatos(null); setError(null); setFiltro('');
    const pasado = modo !== 'proximos' && fecha < hoyRD();
    const pedido = modo === 'proximos'
      ? api.get('/acceso/proximos').then((r) => ({ tipo: 'proximos', dias: (r.dias || []).map((d) => ({ fecha: d.fecha, filas: deEsperados(d.personas) })) }))
      : pasado
        ? api.get(`/visitas/resumen-dia?fecha=${fecha}`).then((r) => ({
          tipo: 'pasado',
          dias: [{
            fecha,
            filas: [
              ...(r.salieron_lista || []).map((p) => ({ ...p, estado: 'vino', acomp: 0 })),
              ...(r.siguen_lista || []).map((p) => ({ ...p, estado: 'sigue', acomp: Number(p.acompanantes_dentro) || 0 })),
              ...(r.no_ingresaron_lista || []).map((p) => ({ ...p, estado: 'novino', acomp: Number(p.acompanantes) || 0 })),
            ],
          }],
        }))
        : api.get(`/acceso/esperados?fecha=${fecha}`).then((r) => ({ tipo: 'futuro', dias: [{ fecha, filas: deEsperados(r.personas) }] }));
    pedido.then(setDatos).catch((e) => setError(e.message));
  }, [modo, fecha]);

  if (error) return <p className="error">{error} Toca otro día o vuelve a «Hoy» y prueba otra vez.</p>;
  if (!datos) return <p className="dentro-suave">Cargando…</p>;

  const palabras = palabrasBusqueda(buscar);
  const todas = datos.dias.flatMap((d) => d.filas);
  const pasa = (f) => (!filtro || (filtro === 'vino' ? f.estado === 'vino' || f.estado === 'sigue' : f.estado === filtro))
    && (!palabras.length || coincide(palabras, f.nombre, f.propietario, f.institucion, f.propiedad, f.placa, f.grupo));
  const dias = datos.dias.map((d) => ({ ...d, grupos: agrupar(d.filas.filter(pasa)) })).filter((d) => d.grupos.length);

  const propietarios = new Set(todas.map((f) => claveDe(f.propietario, f.institucion))).size;
  const cuenta = (e) => todas.filter((f) => f.estado === e).length;
  const acomp = todas.reduce((t, f) => t + (f.estado === 'espera' || f.estado === 'novino' ? f.acomp : 0), 0);
  const elegir = (f) => setFiltro((x) => (x === f ? '' : f));
  const cifra = (num, et, clase = '', f = null) => (
    <button type="button" className={`vh-cifra ${clase} ${f && filtro === f ? 'sel' : ''}`} onClick={() => (f ? elegir(f) : setFiltro(''))}>
      <span className="vh-num">{num}</span><span className="vh-et">{et}</span>
    </button>
  );
  const nombreGrupo = (g) => (g.institucion && !g.nombre ? `🏛️ ${g.institucion}` : g.nombre || 'Sin propietario (servicio / áreas comunes)');

  const tarjeta = (g) => (
    <details key={g.clave} className="dentro-grupo vh-grupo" open={palabras.length > 0}>
      <summary>
        <span className="dentro-prop">
          <strong>{nombreGrupo(g)}</strong>
          {g.propiedad && <span className="dentro-suave"> · {g.propiedad}</span>}
          <span className="rv-prop-estados">
            {g.espera > 0 && <span className="badge amarillo">⏳ {g.espera} por llegar{g.acomp > 0 ? ` (+${g.acomp})` : ''}</span>}
            {g.vino > 0 && <span className="badge verde">✅ {g.vino} {g.vino === 1 ? 'vino' : 'vinieron'}</span>}
            {g.novino > 0 && <span className="badge gris">❌ {g.novino} no {g.novino === 1 ? 'vino' : 'vinieron'}</span>}
            {g.sigue > 0 && <span className="dentro-viejo">🟢 {g.sigue} sigue{g.sigue === 1 ? '' : 'n'} dentro</span>}
          </span>
        </span>
        <span className="dentro-num">{g.filas.length}</span>
      </summary>
      <ul>
        {g.filas.map((f, i) => (
          <li key={i}>
            {f.estado === 'espera' ? '⏳' : f.estado === 'novino' ? '❌' : f.estado === 'sigue' ? '🟢' : '✅'}{' '}
            <strong>{f.nombre || 'Invitación sin abrir (aún no escribe su nombre)'}</strong>
            {f.acomp > 0 && <span className="badge azul" style={{ marginLeft: 6 }}>+{f.acomp}</span>}
            {f.placa && <span className="dentro-placa">🚗 {f.placa}</span>}
            {f.a_pie && <span className="dentro-suave"> · 🚶 a pie</span>}
            {f.grupo && <span className="dentro-suave"> · 👥 {f.grupo}</span>}
            {f.estado === 'vino' && <span className="dentro-suave"> · entró {hora(f.entrada)} · salió {hora(f.salida)}</span>}
            {f.estado === 'sigue' && <span className="dentro-suave"> · entró {hora(f.entrada)} · sigue dentro (para marcar su salida, toca «Hoy»)</span>}
            {f.estado === 'espera' && f.falta && <span className="esperados-falta"> · falta su cédula o vehículo</span>}
            {f.estado === 'espera' && f.telefono && <span className="vh-tel"><Telefono numero={f.telefono} /></span>}
          </li>
        ))}
      </ul>
    </details>
  );

  const vacio = datos.tipo === 'proximos'
    ? 'No hay visitas planificadas para los próximos 60 días. Cuando un propietario invite a alguien con fecha, aparecerá aquí.'
    : datos.tipo === 'futuro'
      ? `No hay visitas planificadas para ${conArticulo(fecha)}. Elige otro día en el calendario o mira «Próximos días».`
      : `No hubo visitas ${conArticulo(fecha)}. Elige otro día en el calendario.`;

  return (
    <>
      {todas.length > 0 && (
        <div className="vh-tablero">
          {datos.tipo === 'proximos' && cifra(datos.dias.length, '📅 Días')}
          {cifra(propietarios, '🏠 Propietarios')}
          {datos.tipo === 'pasado' ? <>
            {cifra(todas.length, '👥 Invitados')}
            {cifra(cuenta('vino') + cuenta('sigue'), '✅ Vinieron', 'dentro', 'vino')}
            {cifra(cuenta('novino'), '❌ No vinieron', 'salio', 'novino')}
          </> : <>
            {cifra(todas.length, '⏳ Invitados', 'espera')}
            {cifra(todas.length + acomp, '👥 Personas')}
          </>}
        </div>
      )}
      {datos.tipo !== 'pasado' && acomp > 0 && <p className="vh-extra">Personas = invitados + {plural(acomp, 'acompañante', 'acompañantes')}</p>}
      {datos.tipo === 'pasado' && cuenta('sigue') > 0 && <p className="vh-extra">🟢 {plural(cuenta('sigue'), 'persona de ese día sigue', 'personas de ese día siguen')} dentro: mira «Hoy».</p>}

      {todas.length > 0 && (
        <input type="search" className="lista-buscar" value={buscar} autoComplete="off"
          placeholder="🔍 Nombre, propietario o placa" onChange={(e) => setBuscar(e.target.value)} />
      )}

      {todas.length === 0 ? <p className="dentro-vacio">{vacio}</p>
        : dias.length === 0 ? <p className="dentro-vacio">Nadie coincide. Revisa cómo lo escribiste o toca «Ver todos». <button type="button" className="enlace" onClick={() => { setBuscar(''); setFiltro(''); }}>Ver todos</button></p>
          : (
            <div className="dentro-lista">
              {dias.map((d) => (
                <div key={d.fecha} className="vh-dia">
                  {datos.tipo === 'proximos' && (
                    <h4 className="vh-dia-tit">📅 {mayus(nombreDia(d.fecha))} <span className="dentro-suave">· {plural(d.grupos.reduce((t, g) => t + g.filas.length, 0), 'invitado', 'invitados')}</span></h4>
                  )}
                  {d.grupos.map(tarjeta)}
                </div>
              ))}
            </div>
          )}
      <p className="dentro-nota">
        {datos.tipo === 'pasado'
          ? 'Solo para consultar. «No vino» = estaba invitado ese día y no entró.'
          : 'Solo para consultar: las entradas y salidas se marcan en «Hoy». Toca un propietario para ver a sus invitados.'}
      </p>
    </>
  );
}
