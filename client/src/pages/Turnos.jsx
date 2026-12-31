// Turnos de seguridad (día 7 a. m.–6 p. m. y noche 6 p. m.–7 a. m.), automáticos según la
// rotación de cada persona. El supervisor cambia o cancela un turno indicando
// la razón (queda en el historial) y la rotación sigue sola.
import { useEffect, useMemo, useState } from 'react';
import TextoDictado from '../components/TextoDictado.jsx';
import { CalendarioMes, DiaTurnos } from '../components/TurnosCalendario.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { hoyLocal, nombreConAlias, fechaHora } from '../lib/format.jsx';

const PUESTOS = { supervisor: 'Supervisor', jefe_garita: 'Jefe de garita', patrulla: 'Patrulla', otro: 'Otro puesto' };
const COD = { D: { t: 'Día', i: '☀️', h: '7:00 a. m. – 6:00 p. m.' }, N: { t: 'Noche', i: '🌙', h: '6:00 p. m. – 7:00 a. m.' }, L: { t: 'Libre', i: '💤' } };
const PATRONES = [
  { p: 'D,D,N,N,L,L', t: '2 días · 2 noches · 2 libres' },
  { p: 'D,N,L', t: '1 día · 1 noche · 1 libre' },
  { p: 'D,N,L,L', t: '1 día · 1 noche · 2 libres' },
  { p: 'D,D,D,D,L,L,L,L', t: '4 días · 4 libres' },
  { p: 'N,N,N,N,L,L,L,L', t: '4 noches · 4 libres' },
  { p: 'D,D,D,D,D,D,L', t: 'Días de lunes a sábado (empezar un lunes)' },
];
const ACCION = { cambio: '✏️ Turno cambiado', cancelado: '🚫 Turno cancelado', agregado: '➕ Turno agregado', rotacion_nueva: '🔁 Rotación nueva', rotacion_cambiada: '🔁 Rotación cambiada', rotacion_pausada: '⏸️ Rotación pausada', ausencia: '🩹 Ausencia de varios días', quitado: '🗑️ Quitado del turno' };
// Puesto del turno según el cargo de la ficha del empleado (se puede cambiar).
const puestoDe = (e) => { const p = String(e?.puesto || '').toLowerCase(); return p.includes('supervisor') ? 'supervisor' : p.includes('garita') ? 'jefe_garita' : p.includes('patrull') ? 'patrulla' : 'otro'; };
const dos = (n) => String(n).padStart(2, '0');
const masDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; };
const fechaLarga = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });
const esNoche = (t) => t.tipo === 'nocturno' || (t.hora_inicio || '') >= '18:00';
const codigos = (p) => String(p || '').split(',').filter(Boolean);
const codigoEn = (r, f) => { const c = codigos(r.patron); const n = Math.round((Date.parse(f + 'T12:00:00') - Date.parse(r.inicio + 'T12:00:00')) / 86400000); return c.length ? c[((n % c.length) + c.length) % c.length] : 'L'; };

function Chips({ patron, onChange }) {
  const c = codigos(patron);
  const ciclo = { D: 'N', N: 'L', L: 'D' };
  return (
    <div className="tu-chips">
      {c.map((x, i) => (
        <button type="button" key={i} className={`tu-chip c-${x}`} disabled={!onChange} title={onChange ? 'Toca para cambiar' : COD[x].t}
          onClick={() => onChange && onChange(c.map((y, k) => (k === i ? ciclo[y] : y)).join(','))}>
          <span aria-hidden="true">{COD[x].i}</span><small>{i + 1}</small>
        </button>
      ))}
      {onChange && c.length < 28 && <button type="button" className="tu-chip mas" onClick={() => onChange([...c, 'L'].join(','))}>＋</button>}
      {onChange && c.length > 1 && <button type="button" className="tu-chip mas" onClick={() => onChange(c.slice(0, -1).join(','))}>－</button>}
    </div>
  );
}

function ModalRotacion({ inicial, empleados, alCerrar, alGuardar }) {
  const [f, setF] = useState(() => ({ empleado_id: '', puesto: 'patrulla', patron: PATRONES[0].p, inicio: hoyLocal(), notas: '', motivo: '', activo: 1, ...inicial }));
  const [error, setError] = useState(null);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const proximos = Array.from({ length: 14 }, (_, i) => masDias(hoyLocal(), i));
  async function guardar(e) {
    e.preventDefault(); setError(null);
    try {
      if (f.id) await api.put(`/turnos/rotaciones/${f.id}`, f); else await api.post('/turnos/rotaciones', f);
      alGuardar();
    } catch (err) { setError(err.message); }
  }
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{f.id ? 'Cambiar rotación' : 'Nueva rotación'}</h3>
        <div className="campo"><label>Persona *</label>
          <select value={f.empleado_id} onChange={(e) => { const v = e.target.value; const emp = empleados.find((x) => String(x.id) === v); setF((x) => ({ ...x, empleado_id: v, ...(emp ? { puesto: puestoDe(emp) } : {}) })); }} required disabled={!!f.id}>
            <option value="">Seleccionar…</option>
            {empleados.map((e) => <option key={e.id} value={e.id}>{nombreConAlias(e)}</option>)}
          </select>
        </div>
        <div className="campo"><label>Puesto</label>
          <select value={f.puesto} onChange={(e) => pon('puesto', e.target.value)}>{Object.entries(PUESTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="campo"><label>Patrón de turnos (día y noche)</label>
          <select value={PATRONES.some((x) => x.p === f.patron) ? f.patron : ''} onChange={(e) => e.target.value && pon('patron', e.target.value)}>
            <option value="">Personalizado</option>
            {PATRONES.map((x) => <option key={x.p} value={x.p}>{x.t}</option>)}
          </select>
          <Chips patron={f.patron} onChange={(v) => pon('patron', v)} />
          <p className="descripcion" style={{ margin: '4px 0 0' }}>Toca un día para cambiarlo: ☀️ día → 🌙 noche → 💤 libre. El ciclo se repite.</p>
        </div>
        <div className="campo"><label>El día 1 del ciclo es *</label><input type="date" value={f.inicio} onChange={(e) => pon('inicio', e.target.value)} required /></div>
        <div className="campo"><label>Próximos 14 días</label>
          <div className="tu-vista">{proximos.map((d) => { const c = codigoEn(f, d); return (
            <div key={d} className={`c-${c}`}><small>{new Date(d + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'short' }).replace('.', '')}</small><b>{Number(d.slice(8))}</b><span aria-hidden="true">{COD[c].i}</span></div>
          ); })}</div>
        </div>
        {f.id && (
          <>
            <label className="ag-check"><input type="checkbox" checked={!f.activo} onChange={(e) => pon('activo', e.target.checked ? 0 : 1)} /> Pausar esta rotación (no genera más turnos)</label>
            <div className="campo"><label>Razón del cambio *</label><textarea rows={2} value={f.motivo} onChange={(e) => pon('motivo', e.target.value)} placeholder="Ej.: pasa a turno de noche por solicitud del supervisor" required /></div>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>
    </div>
  );
}

function ModalTurno({ turno, empleados, alCerrar, alGuardar }) {
  const nuevo = !turno.id;
  const [f, setF] = useState(() => ({ empleado_id: turno.empleado_id || '', puesto: turno.puesto || 'patrulla', fecha: turno.fecha || hoyLocal(), tipo: turno.tipo || 'diurno', motivo: '', compensa: false, compensar_fecha: '' }));
  const [error, setError] = useState(null);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));
  async function guardar(e) {
    e.preventDefault(); setError(null);
    try {
      if (nuevo && f.compensa && !f.compensar_fecha) { setError('Indica qué día se le compensa.'); return; }
      if (nuevo) await api.post('/turnos', { ...f, compensar_fecha: f.compensa ? f.compensar_fecha : '' });
      else await api.put(`/turnos/${turno.id}`, { empleado_id: f.empleado_id, puesto: f.puesto, motivo: f.motivo });
      alGuardar();
    } catch (err) { setError(err.message); }
  }
  async function cancelar() {
    setError(null);
    if (!f.motivo.trim()) return setError('Escribe la razón para cancelar el turno.');
    try { await api.post(`/turnos/${turno.id}/cancelar`, { motivo: f.motivo }); alGuardar(); } catch (err) { setError(err.message); }
  }
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>{nuevo ? 'Agregar turno' : 'Cambiar turno'}</h3>
        {!nuevo && <p className="descripcion" style={{ marginTop: 0 }}>{fechaLarga(turno.fecha)} · {esNoche(turno) ? '🌙 Noche' : '☀️ Día'} · era de <b>{turno.empleado_nombre}</b></p>}
        {nuevo && (
          <div className="fila">
            <div className="campo"><label>Fecha *</label><input type="date" value={f.fecha} onChange={(e) => pon('fecha', e.target.value)} required /></div>
            <div className="campo"><label>Turno</label><select value={f.tipo} onChange={(e) => pon('tipo', e.target.value)}><option value="diurno">☀️ Día (7 a. m. – 6 p. m.)</option><option value="nocturno">🌙 Noche (6 p. m. – 7 a. m.)</option></select></div>
          </div>
        )}
        <div className="campo"><label>{nuevo ? 'Persona *' : 'Quién cubre el turno *'}</label>
          <select value={f.empleado_id} onChange={(e) => pon('empleado_id', e.target.value)} required>
            <option value="">Seleccionar…</option>
            {empleados.map((e) => <option key={e.id} value={e.id}>{nombreConAlias(e)}</option>)}
          </select>
        </div>
        <div className="campo"><label>Puesto</label><select value={f.puesto} onChange={(e) => pon('puesto', e.target.value)}>{Object.entries(PUESTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {nuevo && (
          <>
            <label className="ag-check"><input type="checkbox" checked={f.compensa} onChange={(e) => pon('compensa', e.target.checked)} /> Es un día libre que trabaja: se le compensa con otro día</label>
            {f.compensa && <div className="campo"><label>Día libre compensado *</label><input type="date" value={f.compensar_fecha} min={hoyLocal()} onChange={(e) => pon('compensar_fecha', e.target.value)} />
              <p className="descripcion" style={{ margin: '4px 0 0' }}>Ese día se le cancela su turno automáticamente y queda anotado en el historial.</p></div>}
          </>
        )}
        <div className="campo"><label>Razón {nuevo ? '(opcional)' : '*'}</label>
          <TextoDictado rows={2} value={f.motivo} onChange={(v) => pon('motivo', v)} required={!nuevo}
            placeholder={nuevo ? 'Ej.: refuerzo por la asamblea' : 'Ej.: Jhon está enfermo; lo cubre Elisandro'} />
        </div>
        {!nuevo && <p className="descripcion" style={{ marginTop: 0 }}>El cambio queda en el historial. Los turnos siguientes continúan según la rotación.</p>}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {!nuevo && <button type="button" className="secundario ag-eliminar" onClick={cancelar}>Cancelar turno</button>}
          <button type="button" className="secundario" onClick={alCerrar}>Cerrar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>
    </div>
  );
}

// «Sustituir a alguien»: quién no viene, quién lo cubre, el día y la tanda. Si
// la persona tiene turno, pasa a nombre de quien cubre; si no lo tiene cargado,
// se agrega el turno de quien cubre (pedido de Carlos, 13-dic-2026).
function ModalSustituir({ turnos, rotaciones, empleados, alCerrar, alGuardar }) {
  const [f, setF] = useState(() => ({ ausente_id: '', cubre_id: '', fecha: hoyLocal(), tipo: new Date().getHours() >= 12 ? 'nocturno' : 'diurno', puesto: '', motivo: '' }));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const noche = f.tipo === 'nocturno';
  const delTurno = (turnos || []).filter((t) => t.fecha === f.fecha && t.estado !== 'cancelado' && esNoche(t) === noche);
  const enTurno = new Set(delTurno.map((t) => t.empleado_id));
  const suyo = delTurno.find((t) => t.empleado_id === Number(f.ausente_id));
  const rot = rotaciones.find((r) => r.activo && r.empleado_id === Number(f.ausente_id));
  const puesto = f.puesto || rot?.puesto || 'patrulla';
  const nombre = (id) => { const e = empleados.find((x) => x.id === Number(id)); return e ? nombreConAlias(e) : ''; };
  const tanda = `${noche ? '🌙 la noche' : '☀️ el día'} del ${fechaLarga(f.fecha)}`;
  // Primero, quienes trabajan en ese turno (los que pueden faltar).
  const ordenAusente = [...empleados].sort((a, b) => (enTurno.has(b.id) ? 1 : 0) - (enTurno.has(a.id) ? 1 : 0));

  async function guardar(e) {
    e.preventDefault(); setError(null); setGuardando(true);
    try {
      await api.post('/turnos/sustituir', { ...f, puesto: suyo ? undefined : puesto });
      alGuardar();
    } catch (err) { setError(err.message); }
    finally { setGuardando(false); }
  }
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>🔄 Sustituir a alguien</h3>
        <div className="fila">
          <div className="campo"><label>Día *</label><input type="date" value={f.fecha} min={hoyLocal()} onChange={(e) => pon('fecha', e.target.value)} required /></div>
          <div className="campo"><label>Turno *</label><select value={f.tipo} onChange={(e) => pon('tipo', e.target.value)}><option value="diurno">☀️ Día (7 a. m. – 6 p. m.)</option><option value="nocturno">🌙 Noche (6 p. m. – 7 a. m.)</option></select></div>
        </div>
        <div className="campo"><label>¿Quién no puede venir? *</label>
          <select value={f.ausente_id} onChange={(e) => pon('ausente_id', e.target.value)} required>
            <option value="">Seleccionar…</option>
            {ordenAusente.map((e) => <option key={e.id} value={e.id}>{nombreConAlias(e)}{enTurno.has(e.id) ? ' — en este turno' : ''}</option>)}
          </select>
        </div>
        <div className="campo"><label>¿Quién lo cubre? *</label>
          <select value={f.cubre_id} onChange={(e) => pon('cubre_id', e.target.value)} required>
            <option value="">Seleccionar…</option>
            {empleados.filter((e) => e.id !== Number(f.ausente_id)).map((e) => (
              <option key={e.id} value={e.id} disabled={enTurno.has(e.id)}>{nombreConAlias(e)}{enTurno.has(e.id) ? ' — ya está en este turno' : ''}</option>
            ))}
          </select>
        </div>
        {f.ausente_id && !suyo && (
          <div className="campo"><label>Puesto de quien cubre</label>
            <select value={puesto} onChange={(e) => pon('puesto', e.target.value)}>{Object.entries(PUESTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
        )}
        <div className="campo"><label>Razón *</label>
          <TextoDictado rows={2} value={f.motivo} onChange={(v) => pon('motivo', v)} required placeholder="Ej.: tuvo un accidente" />
        </div>
        {f.ausente_id && f.cubre_id && (
          <p className="tu-regla" style={{ marginTop: 0 }}>
            {suyo
              ? <>El turno de <b>{nombre(f.ausente_id)}</b> ({PUESTOS[suyo.puesto] || '—'}) de {tanda} pasa a <b>{nombre(f.cubre_id)}</b>.</>
              : <><b>{nombre(f.ausente_id)}</b> no tiene turno cargado {noche ? 'esa noche' : 'ese día'}: se agrega a <b>{nombre(f.cubre_id)}</b> como {PUESTOS[puesto]} en {tanda}.</>}
            {' '}A {nombre(f.cubre_id)} se le abre la app en ese horario. Queda en el historial.
          </p>
        )}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={alCerrar}>Cerrar</button>
          <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}

// Ausencia de varios días: la app propone quién cubre cada turno (libre y
// descansado) y el supervisor confirma o cambia (decisión de Carlos, 13-dic-2026).
function ModalAusencia({ empleados, alCerrar, alGuardar }) {
  const [f, setF] = useState(() => ({ empleado_id: '', desde: hoyLocal(), hasta: masDias(hoyLocal(), 6), motivo: '' }));
  const [prop, setProp] = useState(null); // propuesta del servidor
  const [asig, setAsig] = useState({});
  const [error, setError] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const pon = (k, v) => { setF((x) => ({ ...x, [k]: v })); setProp(null); };
  const seguridad = empleados.filter((e) => e.departamento === 'seguridad');

  async function verTurnos() {
    setError(null); setOcupado(true);
    try {
      const r = await api.get(`/turnos/ausencia?empleado_id=${f.empleado_id}&desde=${f.desde}&hasta=${f.hasta}`);
      setProp(r);
      setAsig(Object.fromEntries(r.turnos.map((t) => [t.id, t.propuesto_id ? String(t.propuesto_id) : ''])));
    } catch (err) { setError(err.message); } finally { setOcupado(false); }
  }
  async function guardar(e) {
    e.preventDefault();
    if (!prop) return verTurnos();
    setError(null); setOcupado(true);
    try {
      await api.post('/turnos/ausencia', { ...f, asignaciones: Object.fromEntries(Object.entries(asig).map(([k, v]) => [k, v ? Number(v) : null])) });
      alGuardar();
    } catch (err) { setError(err.message); } finally { setOcupado(false); }
  }
  const sinCubrir = prop ? prop.turnos.filter((t) => !asig[t.id]).length : 0;
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={guardar}>
        <h3>🩹 Ausente varios días</h3>
        <p className="descripcion" style={{ marginTop: 0 }}>Para un accidente, enfermedad o licencia. La app propone quién cubre cada turno (alguien libre y descansado); tú lo confirmas o lo cambias. Al volver, la persona sigue con su rotación de siempre.</p>
        <div className="campo"><label>¿Quién no puede trabajar? *</label>
          <select value={f.empleado_id} onChange={(e) => pon('empleado_id', e.target.value)} required>
            <option value="">Seleccionar…</option>
            {seguridad.map((e) => <option key={e.id} value={e.id}>{nombreConAlias(e)}</option>)}
          </select>
        </div>
        <div className="fila">
          <div className="campo"><label>Desde *</label><input type="date" value={f.desde} min={hoyLocal()} onChange={(e) => pon('desde', e.target.value)} required /></div>
          <div className="campo"><label>Hasta *</label><input type="date" value={f.hasta} min={f.desde} max={masDias(hoyLocal(), 27)} onChange={(e) => pon('hasta', e.target.value)} required /></div>
        </div>
        <div className="campo"><label>Razón *</label>
          <TextoDictado rows={2} value={f.motivo} onChange={(v) => setF((x) => ({ ...x, motivo: v }))} required placeholder="Ej.: tuvo un accidente" />
        </div>
        {prop && (prop.turnos.length === 0
          ? <p className="tu-regla">{prop.empleado} no tiene turnos en esos días: no hay nada que cubrir.</p>
          : (
            <div className="tu-aus-lista">
              <p className="descripcion" style={{ margin: '0 0 6px' }}>Turnos de <b>{prop.empleado}</b> y quién los cubre (✓ = propuesto por la app):</p>
              {prop.turnos.map((t) => (
                <div key={t.id} className="tu-aus-fila">
                  <span>{fechaLarga(t.fecha).replace(/^(\w+),/, '$1')}<br /><small>{t.tipo === 'nocturno' ? '🌙 Noche' : '☀️ Día'} · {PUESTOS[t.puesto] || '—'}</small></span>
                  <select value={asig[t.id] || ''} onChange={(e) => setAsig((a) => ({ ...a, [t.id]: e.target.value }))}>
                    <option value="">⚠ Dejar sin cubrir</option>
                    {t.opciones.map((o) => <option key={o.id} value={o.id}>{o.id === t.propuesto_id ? '✓ ' : ''}{o.nombre}{o.puesto_rot ? ` (${PUESTOS[o.puesto_rot] || o.puesto_rot})` : ''}</option>)}
                  </select>
                </div>
              ))}
              {prop.turnos.some((t) => t.opciones.length === 0) && <p className="aviso-limite">Algún turno no tiene a nadie libre y descansado. Déjalo sin cubrir (sale en rojo en el calendario) y, si alguien acepta doblar, agrégalo con «＋ Agregar a este turno».</p>}
              {sinCubrir > 0 && <p className="aviso-limite">{sinCubrir === 1 ? 'Queda 1 turno sin cubrir' : `Quedan ${sinCubrir} turnos sin cubrir`}: saldrán en rojo en el calendario.</p>}
            </div>
          ))}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={alCerrar}>Cerrar</button>
          {!prop
            ? <button type="button" disabled={ocupado || !f.empleado_id} onClick={verTurnos}>{ocupado ? 'Buscando…' : 'Ver sus turnos →'}</button>
            : prop.turnos.length > 0 && <button type="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button>}
        </div>
      </form>
    </div>
  );
}

export default function Turnos() {
  const { puede } = useAuth();
  const escribe = puede('turnos', 'escribir');
  const [vista, setVista] = useState(() => (['rotaciones', 'historial'].includes(new URLSearchParams(window.location.search).get('vista')) ? new URLSearchParams(window.location.search).get('vista') : 'calendario'));
  const [turnos, setTurnos] = useState(null);
  const [rotaciones, setRotaciones] = useState([]);
  const [historial, setHistorial] = useState(null);
  const [empleados, setEmpleados] = useState([]);
  const [yo, setYo] = useState(null);
  // null = automático: quien solo consulta ve sus turnos; quien edita ve a todos.
  const [eleccion, setEleccion] = useState(null);
  const [semana, setSemana] = useState(0); // 0 = esta semana … 3
  const [modalTurno, setModalTurno] = useState(null);
  const [modalRot, setModalRot] = useState(null);
  const [ausencia, setAusencia] = useState(false);
  const [diaElegido, setDiaElegido] = useState(() => hoyLocal());
  const [sustituir, setSustituir] = useState(() => {
    const si = new URLSearchParams(window.location.search).get('sustituir') === '1';
    if (si) { try { window.history.replaceState(null, '', '/turnos'); } catch { /* */ } }
    return si;
  });
  const [error, setError] = useState(null);

  const cargar = () => {
    // Desde ayer: el calendario deja corregir el día anterior.
    api.get(`/turnos?desde=${masDias(hoyLocal(), -1)}&hasta=${masDias(hoyLocal(), 27)}`).then(setTurnos).catch((e) => setError(e.message));
    api.get('/turnos/rotaciones').then(setRotaciones).catch(() => {});
  };
  useEffect(() => {
    cargar();
    api.get('/empleados').then((l) => setEmpleados(l.filter((e) => e.activo).sort((a, b) => (a.departamento === 'seguridad' ? 0 : 1) - (b.departamento === 'seguridad' ? 0 : 1) || a.nombre.localeCompare(b.nombre)))).catch(() => {});
    api.get('/empleados/yo').then(setYo).catch(() => {});
  }, []);
  useEffect(() => { if (vista === 'historial') api.get('/turnos/historial').then(setHistorial).catch((e) => setError(e.message)); }, [vista]);

  const soloMios = eleccion ?? (!!yo && !escribe);
  // Personal de seguridad que todavía no tiene una rotación activa.
  const sinRotacion = empleados.filter((e) => e.departamento === 'seguridad' && !rotaciones.some((r) => r.activo && r.empleado_id === e.id));
  const setSoloMios = setEleccion;
  const dias = useMemo(() => {
    const m = {};
    for (const t of turnos || []) {
      if (soloMios && yo && t.empleado_id !== yo.id) continue;
      const d = (m[t.fecha] ||= { D: [], N: [] }); d[esNoche(t) ? 'N' : 'D'].push(t);
    }
    return Array.from({ length: 7 }, (_, i) => masDias(hoyLocal(), semana * 7 + i)).filter((f) => m[f] || (!soloMios && rotaciones.some((r) => r.activo))).map((f) => [f, m[f] || { D: [], N: [] }]);
  }, [turnos, soloMios, yo, rotaciones, semana]);
  const rango = `${new Date(masDias(hoyLocal(), semana * 7) + 'T12:00:00').toLocaleDateString('es-DO', { day: 'numeric', month: 'short' })} – ${new Date(masDias(hoyLocal(), semana * 7 + 6) + 'T12:00:00').toLocaleDateString('es-DO', { day: 'numeric', month: 'short' })}`.replace(/\./g, '');
  const Semanas = () => (
    <div className="tu-semanas">
      <button type="button" className="secundario" disabled={semana === 0} onClick={() => { setSemana((s) => s - 1); window.scrollTo(0, 0); }}>‹ Anterior</button>
      <strong>{semana === 0 ? 'Esta semana' : `Semana ${semana + 1}`}<small>{rango}</small></strong>
      <button type="button" className="secundario" disabled={semana === 3} onClick={() => { setSemana((s) => s + 1); window.scrollTo(0, 0); }}>Siguiente ›</button>
    </div>
  );
  const hayRot = rotaciones.some((r) => r.activo);
  const guardado = () => { setModalTurno(null); setModalRot(null); setSustituir(false); setAusencia(false); cargar(); if (vista === 'historial') api.get('/turnos/historial').then(setHistorial); };

  const Bloque = ({ fecha, cod, lista }) => {
    if (soloMios && lista.length === 0) return null; // en «mis turnos», solo donde le toca
    const activos = lista.filter((t) => t.estado !== 'cancelado');
    const sinJefe = hayRot && !soloMios && !activos.some((t) => t.puesto === 'jefe_garita');
    return (
      <div className={`tu-bloque ${cod === 'N' ? 'noche' : ''}`}>
        <div className="tu-bloque-cab"><span>{COD[cod].i} {COD[cod].t}</span><small>{COD[cod].h}</small>
          {sinJefe && <span className="badge rojo">⚠️ Sin jefe de garita</span>}
        </div>
        {lista.length === 0 ? <p className="tu-vacio">Sin turnos</p> : lista.map((t) => (
          <button type="button" key={t.id} className={`tu-turno ${t.estado === 'cancelado' ? 'cancelado' : ''} ${yo && t.empleado_id === yo.id ? 'mio' : ''}`}
            disabled={!escribe || t.estado === 'cancelado'} onClick={() => setModalTurno(t)}>
            <span className="tu-nombre">{t.empleado_nombre}</span>
            <span className={`badge ${t.puesto === 'jefe_garita' ? 'azul' : t.puesto === 'supervisor' ? 'amarillo' : 'verde'}`}>{PUESTOS[t.puesto] || '—'}</span>
            {t.motivo && <span className="tu-motivo">{t.estado === 'cancelado' ? '🚫' : '✏️'} {t.motivo}</span>}
          </button>
        ))}
        {escribe && !soloMios && <button type="button" className="av-link" onClick={() => setModalTurno({ fecha, tipo: cod === 'N' ? 'nocturno' : 'diurno', ...(sinJefe ? { puesto: 'jefe_garita' } : {}) })}>＋ Agregar a este turno</button>}
      </div>
    );
  };

  return (
    <div className="turnos">
      <h2>Turnos</h2>
      <p className="descripcion">Turnos de día (7 a. m.–6 p. m.) y de noche (6 p. m.–7 a. m.) que se generan solos según la rotación de cada persona. Cada cambio pide la razón y queda en el historial.</p>
      {escribe && (
        <p className="tu-regla">🔒 <b>Acceso solo en turno:</b> los patrulleros y jefes de garita pueden usar la app desde 30 min antes de su turno hasta 1 h después. Si alguien cubre un turno o trabaja un día extra, regístrelo aquí y la app se le abre en ese horario. Si alguien entra fuera de turno, le llega un aviso.</p>
      )}
      {escribe && (
        <div className="tu-acciones">
          <button type="button" className="tu-sustituir" onClick={() => setSustituir(true)}>
            🔄 Sustituir a alguien <small>No viene a un turno: elige quién lo cubre</small>
          </button>
          <button type="button" className="tu-sustituir secundario" onClick={() => setAusencia(true)}>
            🩹 Ausente varios días <small>Accidente, enfermedad o licencia</small>
          </button>
        </div>
      )}
      <div className="tu-tabs">
        <button type="button" className={vista === 'calendario' ? 'sel' : ''} onClick={() => setVista('calendario')}>📅 Calendario</button>
        <button type="button" className={vista === 'rotaciones' ? 'sel' : ''} onClick={() => setVista('rotaciones')}>🔁 Rotaciones</button>
        <button type="button" className={vista === 'historial' ? 'sel' : ''} onClick={() => setVista('historial')}>📝 Historial</button>
      </div>
      {error && <p className="error">{error}</p>}

      {vista === 'calendario' && (
        <>
          {yo && <label className="ag-check"><input type="checkbox" checked={soloMios} onChange={(e) => setSoloMios(e.target.checked)} /> Ver solo mis turnos</label>}
          {hayRot && escribe && sinRotacion.length > 0 && <div className="card tu-falta"><p className="descripcion" style={{ margin: 0 }}>⚠️ {sinRotacion.length === 1 ? 'Falta 1 persona' : `Faltan ${sinRotacion.length} personas`} del equipo sin rotación. <button type="button" className="av-link" onClick={() => setVista('rotaciones')}>Cargarlas →</button></p></div>}
          {!hayRot && escribe && <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay rotaciones. Ve a <b>🔁 Rotaciones</b> y define el patrón de cada persona: los turnos de las próximas 4 semanas se crearán solos.</p></div>}
          {!soloMios && (!turnos ? <div className="cargando">Cargando…</div> : (
            <>
              <p className="descripcion" style={{ margin: '4px 0 8px' }}>Toca un día para ver quién trabaja de día y de noche, y quién está libre.</p>
              <CalendarioMes turnos={turnos} hayRot={hayRot} elegido={diaElegido} onElegir={(f) => { setDiaElegido(f); setTimeout(() => document.querySelector('.tc-dia')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }} />
              <DiaTurnos fecha={diaElegido} escribe={escribe} onCambio={cargar} />
            </>
          ))}
          {soloMios && <Semanas />}
          {!soloMios ? null : !turnos ? <div className="cargando">Cargando…</div> : dias.length === 0 ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>No hay turnos esta semana.</p></div>
            : dias.map(([f, d]) => (
              <div key={f} className="card tu-dia">
                <div className="tu-fecha">{f === hoyLocal() ? 'Hoy · ' : ''}{fechaLarga(f)}</div>
                <div className="tu-bloques"><Bloque fecha={f} cod="D" lista={d.D} /><Bloque fecha={f} cod="N" lista={d.N} /></div>
              </div>
            ))}
          {soloMios && dias.length > 2 && <Semanas />}
        </>
      )}

      {vista === 'rotaciones' && (
        <>
          {escribe && <button className="tu-nueva" onClick={() => setModalRot({})}>+ Nueva rotación</button>}
          {escribe && sinRotacion.length > 0 && (
            <div className="card tu-falta">
              <strong>Falta su rotación ({sinRotacion.length})</strong>
              <p className="descripcion" style={{ margin: '2px 0 8px' }}>Toca a cada persona, elige sus días de ☀️ día, 🌙 noche y 💤 libre, y guarda. Sus turnos se crean solos.</p>
              {sinRotacion.map((e) => (
                <button type="button" key={e.id} className="tu-falta-fila" onClick={() => setModalRot({ empleado_id: String(e.id), puesto: puestoDe(e) })}>
                  <span>{nombreConAlias(e)}<small>{PUESTOS[puestoDe(e)]}</small></span><b>Cargar ›</b>
                </button>
              ))}
            </div>
          )}
          {rotaciones.length === 0 ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay rotaciones.</p></div> : rotaciones.map((r) => (
            <div key={r.id} className={`card tu-rot ${r.activo ? '' : 'pausada'}`}>
              <div className="tu-rot-cab"><strong>{r.empleado_nombre}</strong> <span className={`badge ${r.puesto === 'jefe_garita' ? 'azul' : r.puesto === 'supervisor' ? 'amarillo' : 'verde'}`}>{PUESTOS[r.puesto]}</span>{!r.activo && <span className="badge gris">Pausada</span>}</div>
              <Chips patron={r.patron} />
              <div className="ag-meta">Ciclo de {codigos(r.patron).length} días desde el {fechaLarga(r.inicio)}{PATRONES.find((x) => x.p === r.patron) ? ` · ${PATRONES.find((x) => x.p === r.patron).t}` : ''}</div>
              {escribe && <button type="button" className="av-link" onClick={() => setModalRot({ ...r, motivo: '' })}>✏️ Cambiar rotación</button>}
            </div>
          ))}
        </>
      )}

      {vista === 'historial' && (!historial ? <div className="cargando">Cargando…</div> : historial.length === 0
        ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay cambios registrados.</p></div>
        : historial.map((h) => (
          <div key={h.id} className="card tu-hist">
            <div className="tu-hist-cab"><strong>{ACCION[h.accion] || h.accion}</strong><small>{fechaHora(h.creado_en)}</small></div>
            {h.detalle && <div>{h.detalle}</div>}
            {h.motivo && <div className="tu-hist-motivo">Razón: «{h.motivo}»</div>}
            <small className="ag-meta">Por {h.usuario_nombre || 'el sistema'}</small>
          </div>
        )))}

      {modalTurno && <ModalTurno turno={modalTurno} empleados={empleados} alCerrar={() => setModalTurno(null)} alGuardar={guardado} />}
      {ausencia && escribe && <ModalAusencia empleados={empleados} alCerrar={() => setAusencia(false)} alGuardar={guardado} />}
      {sustituir && escribe && <ModalSustituir turnos={turnos} rotaciones={rotaciones} empleados={empleados} alCerrar={() => setSustituir(false)} alGuardar={guardado} />}
      {modalRot && <ModalRotacion inicial={modalRot} empleados={empleados} alCerrar={() => setModalRot(null)} alGuardar={guardado} />}
    </div>
  );
}
