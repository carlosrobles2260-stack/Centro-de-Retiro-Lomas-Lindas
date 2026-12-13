// Calendario de turnos para el supervisor (pedido de Carlos, 13-dic-2026):
// se toca un día y aparecen el turno de día, el de noche y los disponibles,
// cada persona en una tarjeta con su función. Todo con botones grandes y poco
// texto, para el personal de seguridad:
// - «✕ No puede»: se elige el motivo con un botón, la app propone quién lo
//   cubre (libre y descansado) y el supervisor confirma o elige a otro.
// - Cambiar la función (Jefe de garita, Patrulla, Supervisor), pasar de día a
//   noche, o subir a un disponible al turno.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { hoyLocal } from '../lib/format.jsx';

const PUESTOS = { jefe_garita: 'Jefe de garita', patrulla: 'Patrulla', supervisor: 'Supervisor', otro: 'Otro' };
const ICONO_PUESTO = { jefe_garita: '🚧', patrulla: '🏍️', supervisor: '⭐', otro: '👤' };
const ORDEN = { jefe_garita: 0, supervisor: 1, patrulla: 2, otro: 3 };
const MOTIVOS = ['🚑 Accidente', '🤒 Enfermo', '📝 Permiso', '🏖️ Vacaciones', '❓ No llegó'];
const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const masDias = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (f) => (new Date(f + 'T12:00:00Z').getUTCDay() + 6) % 7; // 0 = lunes
const esNoche = (t) => t.tipo === 'nocturno' || (t.hora_inicio || '') >= '18:00';
const fechaLarga = (f) => { const s = new Date(f + 'T12:00:00Z').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); return s.charAt(0).toUpperCase() + s.slice(1); };
// El apodo si lo tiene; si no, nombre y primer apellido.
function corto(n) {
  const s = String(n || '—');
  const alias = /\(([^)]+)\)\s*$/.exec(s);
  return alias ? alias[1] : s.split(/\s+/).slice(0, 2).join(' ');
}

// ===== Calendario de 4 semanas =====
export function CalendarioMes({ turnos, hayRot, elegido, onElegir }) {
  const hoy = hoyLocal();
  const ultimo = masDias(hoy, 27);
  const inicio = masDias(hoy, -diaSemana(hoy));
  const fin = masDias(ultimo, 6 - diaSemana(ultimo));
  const porDia = useMemo(() => {
    const m = {};
    for (const t of turnos || []) (m[t.fecha] ||= []).push(t);
    return m;
  }, [turnos]);
  const celdas = [];
  for (let f = inicio; f <= fin; f = masDias(f, 1)) celdas.push(f);
  return (
    <div className="tc-mes">
      {DIAS_SEMANA.map((d) => <div key={d} className="tc-cab">{d}</div>)}
      {celdas.map((f) => {
        const lista = porDia[f] || [];
        const activos = lista.filter((t) => t.estado !== 'cancelado');
        const dia = activos.filter((t) => !esNoche(t)).length;
        const noche = activos.filter(esNoche).length;
        const falta = lista.some((t) => t.estado === 'cancelado')
          || (hayRot && [false, true].some((n) => !activos.some((t) => esNoche(t) === n && t.puesto === 'jefe_garita')));
        const fuera = f < hoy || f > ultimo;
        return (
          <button type="button" key={f} disabled={fuera} onClick={() => onElegir(f)}
            className={`tc-celda ${f === elegido ? 'sel' : ''} ${f === hoy ? 'hoy' : ''} ${falta && !fuera ? 'falta' : ''}`}>
            <b>{Number(f.slice(8))}</b>
            {!fuera && <small>☀️{dia} 🌙{noche}</small>}
            {!fuera && falta && <i title="Falta gente">⚠</i>}
          </button>
        );
      })}
    </div>
  );
}

// ===== Un día: Día, Noche y Disponibles =====
export function DiaTurnos({ fecha, escribe, onCambio }) {
  const [datos, setDatos] = useState(null);
  const [marcados, setMarcados] = useState({}); // turno_id -> { motivo, cubre }
  const [llenar, setLlenar] = useState(null);    // turno cancelado que se va a llenar
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  const cargar = () => api.get(`/turnos/dia?fecha=${fecha}`).then((d) => { setDatos(d); setError(null); }).catch((e) => setError(e.message));
  useEffect(() => { setDatos(null); setMarcados({}); setLlenar(null); setAviso(null); cargar(); }, [fecha]); // eslint-disable-line react-hooks/exhaustive-deps

  const turnos = datos?.turnos || [];
  const todos = datos?.disponibles || [];
  const disponibles = todos.filter((d) => !d.ausente);
  const porId = Object.fromEntries(turnos.map((t) => [t.id, t]));

  // Propuesta para cada marcado: libre y descansado para esa tanda, primero
  // los de la misma función y los que menos turnos tienen esos días; sin
  // repetir a nadie entre los marcados.
  const propuestas = useMemo(() => {
    const usados = new Set(Object.values(marcados).map((m) => Number(m.cubre)).filter(Boolean));
    const r = {};
    for (const id of Object.keys(marcados)) {
      const t = porId[id]; if (!t) continue;
      const elegido = marcados[id].cubre;
      const opciones = disponibles.filter((d) => (esNoche(t) ? d.puede_noche : d.puede_dia))
        .sort((a, b) => ((b.puesto_rot === t.puesto) - (a.puesto_rot === t.puesto)) || a.carga - b.carga || a.nombre.localeCompare(b.nombre));
      let sugerido = null;
      if (elegido === undefined) {
        sugerido = opciones.find((d) => !usados.has(d.id)) || null;
        if (sugerido) usados.add(sugerido.id);
      }
      r[id] = { opciones, sugerido };
    }
    return r;
  }, [marcados, datos]); // eslint-disable-line react-hooks/exhaustive-deps

  const cubreDe = (id) => {
    const m = marcados[id];
    if (m?.cubre !== undefined) return m.cubre; // elegido a mano ('' = sin cubrir)
    return propuestas[id]?.sugerido ? String(propuestas[id].sugerido.id) : '';
  };

  async function hacer(fn, ok) {
    setOcupado(true); setError(null); setAviso(null);
    try { await fn(); if (ok) setAviso(ok); await cargar(); onCambio?.(); } catch (e) { setError(e.message); } finally { setOcupado(false); }
  }

  const confirmar = (ids) => hacer(async () => {
    for (const id of ids) {
      const t = porId[id]; const m = marcados[id]; const cubre = cubreDe(id);
      if (!m?.motivo) throw new Error(`Toca el motivo por el que ${corto(t.empleado_nombre)} no puede venir.`);
      const motivo = m.motivo.replace(/^\S+\s/, '').toLowerCase();
      if (cubre) {
        await api.post('/turnos/sustituir', { ausente_id: t.empleado_id, cubre_id: Number(cubre), fecha, tipo: esNoche(t) ? 'nocturno' : 'diurno', motivo });
      } else {
        await api.post(`/turnos/${id}/cancelar`, { motivo: `SIN CUBRIR: ${t.empleado_nombre} no puede (${motivo}).` });
      }
      setMarcados((x) => { const n = { ...x }; delete n[id]; return n; });
    }
  }, ids.length > 1 ? `✓ Listo: ${ids.length} cambios guardados.` : '✓ Cambio guardado.');

  const cambiarPuesto = (t, puesto) => hacer(() => api.put(`/turnos/${t.id}`, { puesto, motivo: `Cambio de función: ahora ${PUESTOS[puesto]}` }));
  const cambiarTanda = (t) => hacer(() => api.put(`/turnos/${t.id}`, { tipo: esNoche(t) ? 'diurno' : 'nocturno', motivo: `Pasado al turno de ${esNoche(t) ? 'día' : 'noche'}` }));
  const agregar = (d, noche) => hacer(() => api.post('/turnos', { empleado_id: d.id, fecha, tipo: noche ? 'nocturno' : 'diurno', puesto: d.puesto_rot || 'patrulla', motivo: 'Agregado desde el calendario' }), `✓ ${corto(d.nombre)} agregado al turno de ${noche ? 'noche' : 'día'}.`);
  const ponerEnHueco = (t, d) => hacer(async () => { await api.put(`/turnos/${t.id}`, { empleado_id: d.id, motivo: `Cubre a ${t.empleado_nombre}` }); setLlenar(null); }, `✓ ${corto(d.nombre)} cubre el turno.`);

  if (error && !datos) return <p className="error">{error}</p>;
  if (!datos) return <div className="cargando">Cargando…</div>;

  const marcadosIds = Object.keys(marcados);
  const Tanda = ({ noche }) => {
    const lista = turnos.filter((t) => t.noche === noche).sort((a, b) => (a.estado === 'cancelado') - (b.estado === 'cancelado') || (ORDEN[a.puesto] ?? 9) - (ORDEN[b.puesto] ?? 9));
    const activos = lista.filter((t) => t.estado !== 'cancelado');
    const sinJefe = !activos.some((t) => t.puesto === 'jefe_garita');
    return (
      <section className={`tc-tanda ${noche ? 'noche' : ''}`}>
        <h4>{noche ? '🌙 Noche' : '☀️ Día'} <small>{noche ? '6 p. m. – 7 a. m.' : '7 a. m. – 6 p. m.'}</small> <span className="tc-cuenta">{activos.length} 👤</span></h4>
        {sinJefe && <p className="tc-alerta">⚠️ Falta el jefe de garita</p>}
        {lista.length === 0 && <p className="tu-vacio">Nadie en este turno.</p>}
        {lista.map((t) => {
          if (t.estado === 'cancelado') {
            return (
              <div key={t.id} className="tc-tarjeta hueco">
                <div className="tc-nombre">⚠️ Sin cubrir <small>era de {corto(t.empleado_nombre)} · {ICONO_PUESTO[t.puesto]} {PUESTOS[t.puesto]}</small></div>
                {t.motivo && <div className="tc-motivo">{t.motivo}</div>}
                {escribe && (llenar === t.id ? (
                  <div className="tc-chips">
                    {disponibles.filter((d) => (noche ? d.puede_noche : d.puede_dia)).map((d) => (
                      <button type="button" key={d.id} className="tc-chip persona" disabled={ocupado} onClick={() => ponerEnHueco(t, d)}>{corto(d.nombre)}</button>
                    ))}
                    {!disponibles.some((d) => (noche ? d.puede_noche : d.puede_dia)) && <span className="tc-nota">No hay nadie libre y descansado para este turno.</span>}
                    <button type="button" className="tc-chip" onClick={() => setLlenar(null)}>Cancelar</button>
                  </div>
                ) : <button type="button" className="tc-boton" onClick={() => setLlenar(t.id)}>👤 Poner a alguien</button>)}
              </div>
            );
          }
          const m = marcados[t.id];
          const p = propuestas[t.id];
          const cubre = m ? cubreDe(t.id) : '';
          return (
            <div key={t.id} className={`tc-tarjeta ${m ? 'marcada' : ''}`}>
              <div className="tc-nombre">{ICONO_PUESTO[t.puesto] || '👤'} {corto(t.empleado_nombre)} <small>{t.empleado_nombre}</small></div>
              {t.motivo && !m && <div className="tc-motivo">✏️ {t.motivo}</div>}
              {escribe && !m && (
                <>
                  <div className="tc-chips">
                    {Object.entries(PUESTOS).filter(([k]) => k !== 'otro').map(([k, v]) => (
                      <button type="button" key={k} className={`tc-chip ${t.puesto === k ? 'sel' : ''}`} disabled={ocupado || t.puesto === k} onClick={() => cambiarPuesto(t, k)}>{ICONO_PUESTO[k]} {v}</button>
                    ))}
                  </div>
                  <div className="tc-acciones">
                    <button type="button" className="tc-boton" disabled={ocupado} onClick={() => cambiarTanda(t)}>{noche ? '☀️ Pasar a día' : '🌙 Pasar a noche'}</button>
                    <button type="button" className="tc-boton rojo" disabled={ocupado} onClick={() => setMarcados((x) => ({ ...x, [t.id]: {} }))}>✕ No puede</button>
                  </div>
                </>
              )}
              {m && (
                <div className="tc-marcado">
                  <p>¿Por qué no puede?</p>
                  <div className="tc-chips">
                    {MOTIVOS.map((mo) => <button type="button" key={mo} className={`tc-chip ${m.motivo === mo ? 'sel' : ''}`} onClick={() => setMarcados((x) => ({ ...x, [t.id]: { ...x[t.id], motivo: mo } }))}>{mo}</button>)}
                  </div>
                  <p>¿Quién lo cubre? {p?.sugerido && m.cubre === undefined && <span className="tc-nota">(la app propone a {corto(p.sugerido.nombre)})</span>}</p>
                  <div className="tc-chips">
                    {(p?.opciones || []).map((d) => (
                      <button type="button" key={d.id} className={`tc-chip persona ${String(d.id) === cubre ? 'sel' : ''}`}
                        onClick={() => setMarcados((x) => ({ ...x, [t.id]: { ...x[t.id], cubre: String(d.id) } }))}>
                        {String(d.id) === cubre ? '✓ ' : ''}{corto(d.nombre)}{d.puesto_rot ? ` ${ICONO_PUESTO[d.puesto_rot] || ''}` : ''}
                      </button>
                    ))}
                    <button type="button" className={`tc-chip ${cubre === '' ? 'sel' : ''}`} onClick={() => setMarcados((x) => ({ ...x, [t.id]: { ...x[t.id], cubre: '' } }))}>⚠️ Nadie (sin cubrir)</button>
                  </div>
                  {!p?.opciones.length && <p className="tc-nota">No hay nadie libre y descansado para este turno. Puedes dejarlo sin cubrir.</p>}
                  <div className="tc-acciones">
                    <button type="button" className="tc-boton" onClick={() => setMarcados((x) => { const n = { ...x }; delete n[t.id]; return n; })}>Volver</button>
                    <button type="button" className="tc-boton verde" disabled={ocupado || !m.motivo} onClick={() => confirmar([String(t.id)])}>✓ Confirmar</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
    );
  };

  return (
    <div className="tc-dia">
      <h3 className="tc-fecha">{fecha === hoyLocal() ? 'Hoy · ' : fecha === masDias(hoyLocal(), 1) ? 'Mañana · ' : ''}{fechaLarga(fecha)}</h3>
      {aviso && <p className="ok-msg">{aviso}</p>}
      {error && <p className="error">{error}</p>}
      {marcadosIds.length > 1 && (
        <button type="button" className="tc-boton verde grande" disabled={ocupado || marcadosIds.some((id) => !marcados[id].motivo)} onClick={() => confirmar(marcadosIds)}>
          ✓ Confirmar los {marcadosIds.length} cambios
        </button>
      )}
      <Tanda noche={false} />
      <Tanda noche />
      <section className="tc-tanda libres">
        <h4>👥 Disponibles <small>libres este día</small></h4>
        {todos.length === 0 && <p className="tu-vacio">Todo el equipo trabaja este día.</p>}
        {todos.filter((d) => d.ausente).map((d) => (
          <div key={d.id} className="tc-tarjeta ausente">
            <div className="tc-nombre">🚑 {corto(d.nombre)} <small>{d.nombre}</small></div>
            <div className="tc-motivo">No puede este día: {d.ausente}</div>
          </div>
        ))}
        {disponibles.map((d) => (
          <div key={d.id} className="tc-tarjeta libre">
            <div className="tc-nombre">{ICONO_PUESTO[d.puesto_rot] || '👤'} {corto(d.nombre)} <small>{d.nombre}{d.puesto_rot ? ` · ${PUESTOS[d.puesto_rot]}` : ''}</small></div>
            {escribe && (
              <div className="tc-acciones">
                <button type="button" className="tc-boton" disabled={ocupado || !d.puede_dia} onClick={() => agregar(d, false)}>{d.puede_dia ? '＋ ☀️ Día' : '☀️ sin descanso'}</button>
                <button type="button" className="tc-boton" disabled={ocupado || !d.puede_noche} onClick={() => agregar(d, true)}>{d.puede_noche ? '＋ 🌙 Noche' : '🌙 sin descanso'}</button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
