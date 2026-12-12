// Agenda de actividades de la asociación: calendario del mes con los días
// marcados y, debajo, la lista de actividades. Quien programa (oficina,
// Presidencia y Directiva) puede crear, editar, cancelar y eliminar.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { TextoConTelefonos } from '../lib/telefonos.jsx';
import { TEMAS, NotaTemasOcultos } from './Temas.jsx';
import { EnlaceVisor } from './Visor.jsx';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import FiltroPeriodo, { rangoRapido, textoPeriodo } from './FiltroPeriodo.jsx';

export const TIPOS_ACTIVIDAD = {
  misa: { t: 'Misa', i: '⛪' },
  asamblea: { t: 'Asamblea', i: '🏛️' },
  reunion: { t: 'Reunión', i: '👥' },
  caminata: { t: 'Caminata', i: '🥾' },
  social: { t: 'Actividad social', i: '🎉' },
  deportiva: { t: 'Deportiva', i: '⚽' },
  limpieza: { t: 'Jornada de limpieza', i: '🧹' },
  otra: { t: 'Otra', i: '📌' },
};
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];

const dos = (n) => String(n).padStart(2, '0');
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
export function hora12(h) {
  if (!h) return '';
  const [H, M] = h.split(':').map(Number);
  return `${((H + 11) % 12) + 1}:${dos(M)} ${H < 12 ? 'a. m.' : 'p. m.'}`;
}
export function fechaLarga(iso) {
  const d = new Date(iso + 'T12:00:00');
  return d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
}
const horario = (a) => (a.hora ? hora12(a.hora) + (a.hora_fin ? ` a ${hora12(a.hora_fin)}` : '') : 'Todo el día');

// Archivo .ics para «Agregar a mi calendario» (Google, Apple, Outlook).
function descargarIcs(a) {
  const f = a.fecha.replace(/-/g, '');
  const h = (x) => x.replace(':', '') + '00';
  const fin = a.hora_fin || (a.hora ? `${dos(Math.min(23, Number(a.hora.slice(0, 2)) + 1))}:${a.hora.slice(3)}` : null);
  const esc = (s) => String(s || '').replace(/[\\,;]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const lineas = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lomas Lindas//Agenda//ES', 'BEGIN:VEVENT',
    `UID:actividad-${a.id}@lomaslindas`,
    a.hora ? `DTSTART;TZID=America/Santo_Domingo:${f}T${h(a.hora)}` : `DTSTART;VALUE=DATE:${f}`,
    a.hora ? `DTEND;TZID=America/Santo_Domingo:${f}T${h(fin)}` : null,
    `SUMMARY:${esc(a.titulo)}`,
    a.lugar ? `LOCATION:${esc(a.lugar)}, Lomas Lindas` : null,
    a.descripcion ? `DESCRIPTION:${esc(a.descripcion)}` : null,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(a.titulo)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  const url = URL.createObjectURL(new Blob([lineas.join('\r\n')], { type: 'text/calendar' }));
  const enlace = document.createElement('a');
  enlace.href = url; enlace.download = `${a.titulo.replace(/[^\w\sáéíóúñ-]/gi, '').trim() || 'actividad'}.ics`;
  document.body.appendChild(enlace); enlace.click(); enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function Formulario({ inicial, alGuardar, alCerrar }) {
  // Tema: «auto» en las nuevas (el servidor reconoce misas, elecciones…); en las existentes, el que tienen.
  const [f, setF] = useState(() => ({ titulo: '', tipo: 'misa', fecha: hoyISO(), hora: '', hora_fin: '', lugar: '', descripcion: '', cancelada: 0, ...inicial, tema: inicial?.id ? (inicial.tema || 'general') : 'auto' }));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const cambia = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value }));

  async function guardar(e) {
    e.preventDefault(); setError(null); setGuardando(true);
    try {
      if (f.id) await api.put(`/agenda/${f.id}`, f);
      else await api.post('/agenda', f);
      alGuardar();
    } catch (err) { setError(err.message); } finally { setGuardando(false); }
  }
  async function eliminar() {
    if (!window.confirm('¿Eliminar esta actividad de la agenda? Si solo cambió de fecha, mejor edítala.')) return;
    try { await api.del(`/agenda/${f.id}`); alGuardar(); } catch (err) { setError(err.message); }
  }

  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{f.id ? 'Editar actividad' : 'Nueva actividad'}</h3>
        <div className="campo"><label>Título *</label><input value={f.titulo} onChange={cambia('titulo')} placeholder="Ej.: Santa Misa dominical" required maxLength={120} /></div>
        <div className="campo"><label>Tipo</label>
          <select value={f.tipo} onChange={cambia('tipo')}>
            {Object.entries(TIPOS_ACTIVIDAD).map(([k, v]) => <option key={k} value={k}>{v.i} {v.t}</option>)}
          </select>
        </div>
        <div className="fila">
          <div className="campo"><label>Fecha *</label><input type="date" value={f.fecha} onChange={cambia('fecha')} required /></div>
          <div className="campo"><label>Hora</label><input type="time" value={f.hora || ''} onChange={cambia('hora')} /></div>
          <div className="campo"><label>Termina</label><input type="time" value={f.hora_fin || ''} onChange={cambia('hora_fin')} /></div>
        </div>
        <div className="campo"><label>Tema</label>
          <select value={f.tema} onChange={cambia('tema')}>
            {!f.id && <option value="auto">✨ Automático (reconoce misas, elecciones…)</option>}
            <option value="general">📢 General: la ven todos</option>
            {Object.entries(TEMAS).map(([k, v]) => <option key={k} value={k}>{v.i} {v.t}: la ocultan quienes lo desactivaron</option>)}
          </select>
        </div>
        <div className="campo"><label>Lugar</label><input value={f.lugar || ''} onChange={cambia('lugar')} placeholder="Ej.: Capilla, Club, Entrada principal" maxLength={120} /></div>
        <div className="campo"><label>Detalles</label><textarea rows={4} value={f.descripcion || ''} onChange={cambia('descripcion')} placeholder="Qué llevar, a quién va dirigida, orden del día…" maxLength={1500} /></div>
        {f.id && (
          <label className="ag-check"><input type="checkbox" checked={!!f.cancelada} onChange={cambia('cancelada')} /> Actividad cancelada (sigue en la agenda, tachada)</label>
        )}
        {!f.id && <p className="descripcion" style={{ marginTop: 0 }}>🔔 Al guardarla se avisa a los residentes y al equipo de seguridad; también reciben recordatorio un día antes y el mismo día.</p>}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {f.id && <button type="button" className="secundario ag-eliminar" onClick={eliminar}>Eliminar</button>}
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}

const esFoto = (doc) => /\.(jpe?g|png|webp|gif)$/i.test(doc?.archivo || '');
// Palabras con significado de un título (sin tildes ni palabras cortas), para emparejar fotos.
const palabras = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .split(/[^a-z0-9ñ]+/).filter((w) => w.length >= 4 && !['para', 'entre', 'desde', 'lomas', 'lindas', 'actividad'].includes(w));

// Detalles de una actividad que ya pasó: sus datos y las fotos de ese día
// (las de «Actividades realizadas» con la misma fecha).
function Detalle({ a, fotos, verRealizadas, alCerrar, puedeEditar, onQuitarFoto }) {
  const tipo = TIPOS_ACTIVIDAD[a.tipo] || TIPOS_ACTIVIDAD.otra;
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <div className="modal ag-detalle" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={a.titulo}>
        <h3><span aria-hidden="true">{tipo.i}</span> {a.titulo}</h3>
        <div className="ag-meta">📅 {fechaLarga(a.fecha)} · 🕒 {horario(a)}{a.lugar ? <> · 📍 {a.lugar}</> : null}</div>
        {a.descripcion && <p className="ag-desc"><TextoConTelefonos texto={a.descripcion} /></p>}
        {fotos === null ? <div className="cargando">Cargando fotos…</div>
          : fotos.length === 0 ? <p className="descripcion">Aún no hay fotos de esta actividad.</p>
            : fotos.map((f) => (
              <figure key={f.id} className="ag-foto">
                <EnlaceVisor href={f.archivo} titulo={f.titulo || a.titulo}><img src={f.archivo} alt={f.titulo || a.titulo} loading="lazy" /></EnlaceVisor>
                {(() => {
                  // Pie de foto solo si dice algo distinto de lo que ya está arriba.
                  const tit = f.titulo && f.titulo !== a.titulo ? f.titulo : null;
                  const desc = f.descripcion && f.descripcion !== a.descripcion ? f.descripcion : null;
                  return tit || desc ? <figcaption>{tit ? <strong>{tit}. </strong> : null}{desc}</figcaption> : null;
                })()}
                {/* Quien programa puede quitar las fotos subidas desde la Agenda. */}
                {puedeEditar && Number(f.actividad_id) === Number(a.id) && (
                  <button type="button" className="av-link ag-quitar-foto" onClick={() => onQuitarFoto(f)}>🗑️ Quitar foto</button>
                )}
              </figure>
            ))}
        <div className="pie-modal">
          {verRealizadas && <button type="button" className="secundario" onClick={() => { alCerrar(); verRealizadas(); }}>Ver todas las realizadas</button>}
          <button type="button" onClick={alCerrar}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

function Tarjeta({ a, puedeEditar, onEditar, onDetalle, conFotos, onSubirFotos, subida }) {
  const tipo = TIPOS_ACTIVIDAD[a.tipo] || TIPOS_ACTIVIDAD.otra;
  const d = new Date(a.fecha + 'T12:00:00');
  const pasada = a.fecha < hoyISO();
  // Los detalles van recogidos: se despliegan al tocar «Más información».
  // (Las ya pasadas los muestran en «Ver detalles».)
  const [abierta, setAbierta] = useState(false);
  return (
    <div className={`ag-item card ${a.cancelada ? 'cancelada' : ''} ${pasada ? 'pasada' : ''}`}>
      <div className={`ag-fecha t-${a.tipo}`}>
        <span>{d.toLocaleDateString('es-DO', { weekday: 'short' }).replace('.', '')}</span>
        <strong>{d.getDate()}</strong>
      </div>
      <div className="ag-info">
        <div className="ag-tit"><span aria-hidden="true">{tipo.i}</span> <strong>{a.titulo}</strong>{a.cancelada ? <span className="badge rojo">Cancelada</span> : null}{puedeEditar && TEMAS[a.tema] ? <span className="badge tema-badge">{TEMAS[a.tema].i} {TEMAS[a.tema].t}</span> : null}</div>
        <div className="ag-meta">🕒 {horario(a)}{a.lugar ? <> · 📍 {a.lugar}</> : null}</div>
        {a.descripcion && !pasada && abierta && <p className="ag-desc"><TextoConTelefonos texto={a.descripcion} /></p>}
        <div className="ag-acciones">
          {a.descripcion && !pasada && (
            <button type="button" className="av-link" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
              {abierta ? '▴ Menos información' : 'ℹ️ Más información'}
            </button>
          )}
          {!a.cancelada && !pasada && <button type="button" className="av-link" onClick={() => descargarIcs(a)}>📅 Agregar a mi calendario</button>}
          {!a.cancelada && (pasada || conFotos) && <button type="button" className="av-link" onClick={() => onDetalle(a)}>{conFotos ? '📸 Ver detalles y fotos' : '📋 Ver detalles'}</button>}
          {puedeEditar && <button type="button" className="av-link" onClick={() => onEditar(a)}>✏️ Editar</button>}
          {/* Fotos desde la misma actividad (ya ocurrió o es hoy): se eligen varias de la galería. */}
          {puedeEditar && !a.cancelada && a.fecha <= hoyISO() && (
            <label className={`av-link ag-subir-fotos ${subida?.subiendo ? 'ocupado' : ''}`}>
              📷 Agregar fotos
              <input type="file" accept="image/*" multiple hidden disabled={!!subida?.subiendo}
                onChange={(e) => { const lista = [...e.target.files]; e.target.value = ''; if (lista.length) onSubirFotos(a, lista); }} />
            </label>
          )}
        </div>
        {subida && <p className={subida.error ? 'tel-contacto-aviso' : 'tel-contacto-ok'} role="status">{subida.texto}</p>}
      </div>
    </div>
  );
}

// fotosDe(fecha): fotos de «Actividades realizadas» de ese día (el portal ya
// las tiene). Si no se pasa (panel del personal), se piden a la API.
// irPreferencias: en el portal, lleva a Mi perfil si el residente ocultó algún tema.
export default function Agenda({ puedeEditar = false, fotosDe, verRealizadas, irPreferencias }) {
  const hoy = hoyISO();
  const [mes, setMes] = useState(hoy.slice(0, 7));
  const [lista, setLista] = useState(null);
  // Filtro: null = el mes que se ve. Si no, { clave, desde, hasta }: un día
  // tocado ('dia'), «Hoy», «Esta semana» o un periodo elegido en el calendario.
  const [periodo, setPeriodo] = useState(null);
  const [listaPeriodo, setListaPeriodo] = useState(null);
  const [eligiendo, setEligiendo] = useState(null); // { desde } mientras se marca el periodo
  const [soloRealizadas, setSoloRealizadas] = useState(false);
  const dia = periodo && periodo.desde === periodo.hasta ? periodo.desde : null;
  const [editando, setEditando] = useState(null);
  const [error, setError] = useState(null);
  const [detalle, setDetalle] = useState(null);
  const [fotosApi, setFotosApi] = useState(fotosDe ? [] : null);
  const cargarFotos = () => api.get('/documentos?categoria=actividades').then((r) => setFotosApi(Array.isArray(r) ? r : [])).catch(() => setFotosApi([]));
  useEffect(() => { if (!fotosDe) cargarFotos(); }, []);
  const [subidas, setSubidas] = useState({}); // por actividad: { subiendo, texto, error }
  // Sube las fotos una por una (achicadas), para no pasar el límite de tamaño
  // y poder decir cuántas van.
  async function subirFotos(a, archivos) {
    const marcar = (v) => setSubidas((x) => ({ ...x, [a.id]: v }));
    let hechas = 0;
    try {
      for (const [i, f] of archivos.entries()) {
        marcar({ subiendo: true, texto: `Subiendo foto ${i + 1} de ${archivos.length}…` });
        if (!/^image\//.test(f.type || 'image/')) throw new Error(`«${f.name}» no es una foto. Elige solo imágenes de tu galería.`);
        const datos = await archivoAImagenBase64(f, 1600, 0.82);
        await api.post(`/agenda/${a.id}/fotos`, { fotos: [datos] });
        hechas += 1;
      }
      marcar({ texto: `✓ ${hechas === 1 ? 'Foto agregada' : `${hechas} fotos agregadas`}. Ya salen en «Ver detalles y fotos» y en «Actividades realizadas» del portal.` });
    } catch (e) {
      marcar({ error: true, texto: `${hechas ? `Se subieron ${hechas}; ` : ''}${e.message || 'No se pudo subir la foto.'} Revisa tu internet y toca «📷 Agregar fotos» otra vez para las que faltan.` });
    }
    cargarFotos();
  }
  async function quitarFoto(a, f) {
    if (!confirm('¿Quitar esta foto? Ya no saldrá en la Agenda ni en «Actividades realizadas».')) return;
    try { await api.del(`/agenda/${a.id}/fotos/${f.id}`); cargarFotos(); }
    catch (e) { alert(e.message); }
  }
  // Fotos de una actividad: las de «Actividades realizadas» de su mismo día. Si
  // ese día hubo varias actividades, solo las fotos cuyo título se le parece.
  // Las subidas desde la Agenda van unidas a su actividad (actividad_id); las
  // demás se emparejan por día y, si ese día hubo varias, por el título.
  const fotosDeActividad = (a) => {
    const delDia = (fotosDe ? fotosDe(a.fecha) : (fotosApi || []).filter((d) => d.fecha === a.fecha && d.publicado !== 0)).filter(esFoto);
    const propias = delDia.filter((d) => Number(d.actividad_id) === Number(a.id));
    const sueltas = delDia.filter((d) => !d.actividad_id);
    const conocidas = new Map([...(lista || []), ...(listaPeriodo || [])].map((x) => [x.id, x]));
    const mismoDia = [...conocidas.values()].filter((x) => x.fecha === a.fecha && !x.cancelada);
    const clave = palabras(a.titulo);
    const parecidas = mismoDia.length <= 1 ? sueltas : sueltas.filter((d) => palabras(d.titulo).some((w) => clave.includes(w)));
    return [...parecidas, ...propias.sort((x, y) => (Number(x.orden) || 0) - (Number(y.orden) || 0))];
  };

  const cargar = () => api.get(`/agenda?mes=${mes}`).then((r) => { setLista(r); setError(null); }).catch((e) => setError(e.message));
  const cargarPeriodo = () => periodo && api.get(`/agenda?desde=${periodo.desde}&hasta=${periodo.hasta}`)
    .then((r) => { setListaPeriodo(r); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => {
    setLista(null); cargar();
    // Un día tocado se suelta al cambiar de mes; los periodos se mantienen.
    setPeriodo((p) => (p?.clave === 'dia' && p.desde.slice(0, 7) !== mes ? null : p));
  }, [mes]);
  useEffect(() => { setListaPeriodo(null); cargarPeriodo(); }, [periodo?.desde, periodo?.hasta]);

  // Botones del filtro.
  function elegirFiltro(k) {
    if (k === 'periodo') { setEligiendo(eligiendo ? null : { desde: null }); return; }
    setEligiendo(null);
    setMes(hoy.slice(0, 7));
    setPeriodo(k === 'mes' ? null : rangoRapido(k));
  }
  function tocarDia(c) {
    if (eligiendo) {
      if (!eligiendo.desde) { setEligiendo({ desde: c }); return; }
      const [desde, hasta] = c < eligiendo.desde ? [c, eligiendo.desde] : [eligiendo.desde, c];
      setEligiendo(null); setPeriodo({ clave: 'periodo', desde, hasta });
      return;
    }
    setPeriodo(dia === c && periodo.clave === 'dia' ? null : { clave: 'dia', desde: c, hasta: c });
  }
  const filtroActivo = eligiendo ? 'periodo'
    : periodo ? (periodo.clave === 'dia' ? null : periodo.clave)
      : (mes === hoy.slice(0, 7) ? 'mes' : null);

  const [anio, m] = mes.split('-').map(Number);
  const porDia = useMemo(() => {
    const mapa = {};
    for (const a of lista || []) (mapa[a.fecha] ||= []).push(a);
    return mapa;
  }, [lista]);

  const celdas = [];
  const primero = (new Date(anio, m - 1, 1).getDay() + 6) % 7; // lunes = 0
  const total = new Date(anio, m, 0).getDate();
  for (let i = 0; i < primero; i++) celdas.push(null);
  for (let d = 1; d <= total; d++) celdas.push(`${mes}-${dos(d)}`);

  const mover = (n) => { const d = new Date(anio, m - 1 + n, 1); setMes(`${d.getFullYear()}-${dos(d.getMonth() + 1)}`); };
  // Lo que se lista: el mes que se ve, o el periodo filtrado.
  const base = periodo ? listaPeriodo : lista;
  const ahora = new Date();
  const horaAhora = `${dos(ahora.getHours())}:${dos(ahora.getMinutes())}`;
  // Realizada: no cancelada y de un día pasado (o de hoy, si ya empezó o es de todo el día).
  const yaRealizada = (a) => !a.cancelada && (a.fecha < hoy || (a.fecha === hoy && (!a.hora || String(a.hora).slice(0, 5) <= horaAhora)));
  const visibles = (base || []).filter((a) => !soloRealizadas || yaRealizada(a));
  if (soloRealizadas) visibles.reverse(); // la más reciente primero
  const marca = eligiendo ? null : periodo; // periodo pintado en el calendario
  const titulo = !periodo ? `Actividades de ${MESES[m - 1]}`
    : periodo.clave === 'hoy' ? `Hoy, ${fechaLarga(hoy)}`
      : periodo.clave === 'semana' ? `Esta semana (${textoPeriodo(periodo).replace(/^Del /, 'del ')})`
        : textoPeriodo(periodo);
  const vacio = soloRealizadas
    ? 'No hay actividades realizadas en estas fechas. Quita la marca «Solo las ya realizadas» o toca «📅 Elegir periodo» para buscar en otras fechas.'
    : dia ? 'No hay actividades este día.'
      : periodo ? 'No hay actividades en estas fechas. Toca «📅 Elegir periodo» para buscar en otras fechas.'
        : 'No hay actividades programadas este mes.';

  return (
    <div className="agenda">
      <FiltroPeriodo activo={filtroActivo} onElegir={elegirFiltro} />
      <label className="ag-check ag-solo-realizadas">
        <input type="checkbox" checked={soloRealizadas} onChange={(e) => setSoloRealizadas(e.target.checked)} />
        Solo las ya realizadas (la más reciente primero)
      </label>
      <div className="ag-cal card">
        {eligiendo && (
          <div className="ag-eligiendo" role="status">
            <span>{eligiendo.desde
              ? `👆 Empieza el ${fechaLarga(eligiendo.desde)}. Ahora toca el último día. ¿Termina en otro mes? Cámbialo con ‹ ›.`
              : '👆 Toca en el calendario el primer día del periodo.'}</span>
            <button type="button" className="av-link" onClick={() => setEligiendo(null)}>Cancelar</button>
          </div>
        )}
        <div className="ag-cab">
          <button type="button" className="secundario ag-nav" onClick={() => mover(-1)} aria-label="Mes anterior">‹</button>
          <strong>{MESES[m - 1]} {anio}</strong>
          <button type="button" className="secundario ag-nav" onClick={() => mover(1)} aria-label="Mes siguiente">›</button>
        </div>
        <div className="ag-grid">
          {DIAS.map((d) => <div key={d} className="ag-dsem">{d}</div>)}
          {celdas.map((c, i) => {
            if (!c) return <div key={`v${i}`} />;
            const acts = (porDia[c] || []).filter((a) => !a.cancelada);
            const extremo = (marca && (c === marca.desde || c === marca.hasta)) || eligiendo?.desde === c;
            const dentro = marca && c > marca.desde && c < marca.hasta;
            return (
              <button type="button" key={c}
                className={`ag-dia ${c === hoy ? 'hoy' : ''} ${acts.length ? 'con' : ''} ${extremo ? 'sel' : ''} ${dentro ? 'rango' : ''}`}
                onClick={() => tocarDia(c)}
                aria-label={`${Number(c.slice(8))}${acts.length ? `, ${acts.length} actividad(es)` : ''}`}>
                <span>{Number(c.slice(8))}</span>
                {acts.length > 0 && <i className="ag-puntos">{acts.slice(0, 3).map((a) => <b key={a.id} className={`t-${a.tipo}`} />)}</i>}
              </button>
            );
          })}
        </div>
        {(mes !== hoy.slice(0, 7)) && <button type="button" className="av-link ag-hoy" onClick={() => setMes(hoy.slice(0, 7))}>Volver a hoy</button>}
      </div>

      <div className="ag-lista-cab">
        <h3>{titulo}</h3>
        {periodo && <button type="button" className="av-link" onClick={() => setPeriodo(null)}>{periodo.clave === 'dia' ? 'Ver todo el mes' : '✕ Quitar filtro'}</button>}
        {puedeEditar && <button type="button" className="ag-nueva" onClick={() => setEditando({ fecha: dia || (mes === hoy.slice(0, 7) ? hoy : `${mes}-01`) })}>+ Nueva actividad</button>}
      </div>
      {base && (periodo || soloRealizadas) && visibles.length > 0 && (
        <p className="ag-cuenta">{visibles.length} {visibles.length === 1 ? 'actividad' : 'actividades'}{soloRealizadas ? (visibles.length === 1 ? ' realizada' : ' realizadas') : ''}</p>
      )}
      {error && <p className="error">{error}</p>}
      {irPreferencias && <NotaTemasOcultos alCambiar={irPreferencias} />}
      {!base ? <div className="cargando">Cargando…</div>
        : visibles.length === 0
          ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>{vacio}</p></div>
          : visibles.map((a) => <Tarjeta key={a.id} a={a} puedeEditar={puedeEditar} onEditar={setEditando} onDetalle={setDetalle} conFotos={fotosDeActividad(a).length > 0}
            onSubirFotos={subirFotos} subida={subidas[a.id]} />)}

      {editando && <Formulario inicial={editando} alCerrar={() => setEditando(null)} alGuardar={() => { setEditando(null); cargar(); cargarPeriodo(); }} />}
      {detalle && <Detalle a={detalle} fotos={fotosDe || fotosApi ? fotosDeActividad(detalle) : null} verRealizadas={verRealizadas} alCerrar={() => setDetalle(null)}
        puedeEditar={puedeEditar} onQuitarFoto={(f) => quitarFoto(detalle, f)} />}
    </div>
  );
}

// Próximas actividades (para el Inicio del portal y el panel del ERP).
export function ProximasActividades({ alVerTodo, limite = 3 }) {
  const [lista, setLista] = useState(null);
  useEffect(() => { api.get(`/agenda?limite=${limite}`).then(setLista).catch(() => setLista([])); }, [limite]);
  if (!lista || lista.length === 0) return null;
  return (
    <div className="card ag-proximas">
      <div className="ag-prox-cab">
        <strong>🗓️ Próximas actividades</strong>
        {alVerTodo && <button type="button" className="av-link" onClick={alVerTodo}>Ver agenda →</button>}
      </div>
      {lista.map((a) => {
        const tipo = TIPOS_ACTIVIDAD[a.tipo] || TIPOS_ACTIVIDAD.otra;
        const d = new Date(a.fecha + 'T12:00:00');
        return (
          <div key={a.id} className="ag-prox">
            <div className={`ag-fecha chica t-${a.tipo}`}><span>{d.toLocaleDateString('es-DO', { month: 'short' }).replace('.', '')}</span><strong>{d.getDate()}</strong></div>
            <div>
              <strong>{tipo.i} {a.titulo}</strong>
              <div className="ag-meta">{a.fecha === hoyISO() ? 'Hoy' : fechaLarga(a.fecha)} · {horario(a)}{a.lugar ? ` · ${a.lugar}` : ''}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
