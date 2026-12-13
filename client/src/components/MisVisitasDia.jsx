import { useEffect, useRef, useState } from 'react';
import { hoyRD, sumarDias, nombreDia, conArticulo } from './VisitasOtroDia.jsx';

// Los invitados del PROPIETARIO con el mismo formato que «Visitas» del ERP
// (13-dic-2026): arriba se elige el día (Hoy, Otro día, Próximos días o
// Todas), luego un tablero de solo números que se toca para filtrar, y debajo
// sus invitados de ese día con sus botones de siempre (WhatsApp, Ver, Quitar).

function fechaGuardada(iso) {
  const t = String(iso || '');
  return new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(t) ? t.replace(' ', 'T') + 'Z' : t);
}
function diaRDde(iso) {
  const f = fechaGuardada(iso);
  return iso && !Number.isNaN(f.getTime()) ? f.toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' }) : '';
}
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const mayus = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// Día de la invitación: su fecha, o (sin fecha) el día en que se creó.
const diaDe = (v) => (v.fecha_visita ? String(v.fecha_visita).slice(0, 10) : diaRDde(v.creado_en));
const vinoEl = (v, dia) => (v.dias_entrada || []).includes(dia) || (!!v.ultima_entrada && diaRDde(v.ultima_entrada) === dia);
const acomp = (v) => Number(v.acompanantes) || 0;
const hora = (iso) => {
  const f = fechaGuardada(iso);
  return iso && !Number.isNaN(f.getTime()) ? f.toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' }) : '';
};
// «7:41 p. m.» si fue hoy; «ayer 7:41 p. m.» o «10 dic 7:41 p. m.» si fue otro día.
const cuando = (iso) => {
  const d = diaRDde(iso);
  if (!d) return '';
  const h = hoyRD();
  const pre = d === h ? '' : d === sumarDias(h, -1) ? 'ayer ' : `${fechaGuardada(iso).toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short' })} `;
  return pre + hora(iso);
};
const sinAbrir = (v) => Number(v.nombre_pendiente) === 1;
const completo = (v) => !sinAbrir(v) && !!v.documento && (!!v.placa_vehiculo || !!v.datos_invitado_en);

// Devuelve { cabecera, cuerpo }: la cabecera (días + números) va al inicio de
// «Invitados»; el cuerpo (la lista) va más abajo, en «Invitados autorizados».
export function useMisVisitasDia({ lista, pintar: pintarCompleto, todas }) {
  const hoy = hoyRD();
  // Una línea corta por invitado (nombre y estado); al tocarla, el detalle con sus botones.
  const pintar = (v, dia = null) => {
    const vino = dia && dia !== hoy ? vinoEl(v, dia) : null;
    const nombre = sinAbrir(v) ? (v.para_quien ? `📲 Para ${v.para_quien}` : v.nombre_borrador ? `📲 ${v.nombre_borrador}` : '📲 Invitación sin abrir') : v.nombre;
    return (
      <details key={v.id} className="dentro-grupo vh-grupo mc-vd-fila">
        <summary>
          <span className="dentro-prop">
            <strong>{nombre}</strong>
            <span className="rv-prop-estados">
              {v.dentro ? <span className="badge verde">🟢 Dentro{Number(v.acompanantes_dentro) > 0 ? ` (+${v.acompanantes_dentro})` : ''} · {cuando(v.dentro_desde || v.ultima_entrada)}</span>
                : vino === true ? <span className="badge verde">✅ Vino</span>
                  : vino === false ? <span className="badge gris">❌ No vino</span>
                    : v.ultima_salida && diaRDde(v.ultima_salida) === hoy ? <span className="badge gris">👋 Salió {hora(v.ultima_salida)}</span>
                      : <span className="badge amarillo">⏳ {diaDe(v) > hoy ? 'Por venir' : 'Sin llegar'}{acomp(v) > 0 ? ` (+${acomp(v)})` : ''}</span>}
              {!v.dentro && !v.ya_entro && diaDe(v) >= hoy && !completo(v) && <span className="badge amarillo">⚠️ Faltan sus datos</span>}
            </span>
          </span>
        </summary>
        <div className="mc-vd-detalle">{pintarCompleto(v)}</div>
      </details>
    );
  };
  const [modo, setModo] = useState(null); // 'hoy' | 'dia' | 'proximos' | 'todas'
  const [fechaSel, setFechaSel] = useState(() => sumarDias(hoy, 1));
  const [filtro, setFiltro] = useState('');
  const elegido = useRef(false);
  const refLista = useRef(null);

  // La primera vez: «Hoy» si tiene invitados hoy; si no, los próximos días; si no, todas.
  const deHoy = lista.filter((v) => v.dentro || vinoEl(v, hoy) || diaDe(v) === hoy);
  const proximos = lista.filter((v) => v.fecha_visita && String(v.fecha_visita).slice(0, 10) > hoy && !v.dentro);
  useEffect(() => {
    if (elegido.current || !lista.length) return;
    elegido.current = true;
    setModo(deHoy.length ? 'hoy' : proximos.length ? 'proximos' : 'todas');
  }, [lista.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (m) => { setModo(m); setFiltro(''); };
  const m = modo || 'hoy';

  const selector = (
    <div className="vh-modos">
      <button type="button" className={`vh-modo ${m === 'hoy' ? 'sel' : ''}`} onClick={() => cambiar('hoy')}>📅 Hoy</button>
      <button type="button" className={`vh-modo ${m === 'dia' ? 'sel' : ''}`} onClick={() => cambiar('dia')}>🗓️ Otro día</button>
      <button type="button" className={`vh-modo ${m === 'proximos' ? 'sel' : ''}`} onClick={() => cambiar('proximos')}>🔜 Próximos</button>
      <button type="button" className={`vh-modo ${m === 'todas' ? 'sel' : ''}`} onClick={() => cambiar('todas')}>📚 Todas</button>
      {m === 'dia' && (
        <label className="vh-fecha">Día:
          <input type="date" value={fechaSel} onChange={(e) => { if (e.target.value) { setFechaSel(e.target.value); setFiltro(''); } }} />
        </label>
      )}
    </div>
  );
  const seccion = (clave, titulo, items, ayuda = null, dia = null) => items.length > 0 && (!filtro || filtro === clave) && (
    <section key={clave} className="mc-vd-seccion">
      <h4 className="mc-inv-seccion">{titulo} ({items.length})</h4>
      {ayuda && <p className="mc-inv-seccion-ayuda">{ayuda}</p>}
      {items.map((v) => pintar(v, dia))}
    </section>
  );
  const porNombre = (a, b) => String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es');

  const irALista = () => setTimeout(() => refLista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  const elegirYIr = (f) => { setFiltro((x) => (x === f ? '' : f)); irALista(); };
  const cifraIr = (num, et, clase = '', f = null) => (
    <button type="button" className={`vh-cifra ${clase} ${f && filtro === f ? 'sel' : ''}`} onClick={() => (f ? elegirYIr(f) : (setFiltro(''), irALista()))}>
      <span className="vh-num">{num}</span><span className="vh-et">{et}</span>
    </button>
  );

  // tablero (arriba, siempre, con 0 si no hay) + cuerpo (la lista, más abajo)
  let tablero = null;
  let extra = null;
  let cuerpo = null;
  if (m === 'todas') {
    const ac = lista.reduce((t, v) => t + acomp(v), 0);
    const dentro = lista.filter((v) => v.dentro).length;
    tablero = <>{cifraIr(lista.length, '👥 Invitados')}{cifraIr(lista.length + ac, '🧑‍🤝‍🧑 Personas')}{cifraIr(dentro, '🟢 Dentro', 'dentro')}</>;
    cuerpo = lista.length ? todas : null;
  } else if (m === 'hoy') {
    const dentro = lista.filter((v) => v.dentro).sort(porNombre);
    const salieron = lista.filter((v) => !v.dentro && vinoEl(v, hoy)).sort(porNombre);
    const sinLlegar = lista.filter((v) => !v.dentro && !vinoEl(v, hoy) && diaDe(v) === hoy).sort(porNombre);
    const acompDentro = dentro.reduce((t, v) => t + (Number(v.acompanantes_dentro) || 0), 0);
    const acompEspera = sinLlegar.reduce((t, v) => t + acomp(v), 0);
    const deAntes = dentro.filter((v) => diaRDde(v.dentro_desde || v.ultima_entrada) !== hoy).length;
    const total = dentro.length + salieron.length + sinLlegar.length;
    tablero = <>
      {cifraIr(total, '👥 Invitados')}
      {cifraIr(dentro.length, '🟢 Dentro', 'dentro', 'dentro')}
      {cifraIr(sinLlegar.length, '⏳ Sin llegar', 'espera', 'espera')}
      {cifraIr(salieron.length, '👋 Salieron', 'salio', 'salieron')}
    </>;
    extra = <>
      {(acompDentro > 0 || acompEspera > 0) && (
        <p className="vh-extra">{[acompDentro > 0 && `+${acompDentro} acompañantes dentro`, acompEspera > 0 && `+${acompEspera} acompañantes por llegar`].filter(Boolean).join(' · ')}</p>
      )}
      {total === 0 && proximos.length > 0 && <p className="vh-extra">Tienes {plural(proximos.length, 'invitado', 'invitados')} para los próximos días: <button type="button" className="enlace" onClick={() => cambiar('proximos')}>verlos</button>.</p>}
      {deAntes > 0 && <p className="mc-inv-hoy-antes">⚠️ {plural(deAntes, 'invitado aparece', 'invitados aparecen')} dentro desde otro día: casi siempre se fueron sin escanear al salir. Si ya no están, avisa a la garita para que marque su salida.</p>}
    </>;
    cuerpo = total === 0 ? null : (
      <>
        {seccion('dentro', '🟢 Dentro ahora', dentro)}
        {seccion('espera', '⏳ Aún no llegan', sinLlegar)}
        {seccion('salieron', '👋 Ya salieron hoy', salieron)}
      </>
    );
  } else if (m === 'proximos') {
    const porDia = new Map();
    for (const v of [...proximos].sort((a, b) => diaDe(a).localeCompare(diaDe(b)) || porNombre(a, b))) {
      if (!porDia.has(diaDe(v))) porDia.set(diaDe(v), []);
      porDia.get(diaDe(v)).push(v);
    }
    const personas = proximos.reduce((t, v) => t + 1 + acomp(v), 0);
    tablero = <>{cifraIr(porDia.size, '📅 Días')}{cifraIr(proximos.length, '⏳ Invitados', 'espera')}{cifraIr(personas, '👥 Personas')}</>;
    extra = proximos.length === 0
      ? <p className="vh-extra">No tienes invitados para los próximos días. Al invitar a alguien, elige su día y aparecerá aquí.</p>
      : personas > proximos.length && <p className="vh-extra">Personas = invitados + {plural(personas - proximos.length, 'acompañante', 'acompañantes')}</p>;
    cuerpo = proximos.length === 0 ? null : [...porDia.entries()].map(([dia, items]) => (
      <section key={dia}>
        <h4 className="vh-dia-tit">📅 {mayus(nombreDia(dia))} <span className="dentro-suave">· {plural(items.length, 'invitado', 'invitados')}</span></h4>
        {items.map((v) => pintar(v))}
      </section>
    ));
  } else {
    const dia = fechaSel;
    if (dia === hoy) {
      extra = <p className="vh-extra">Ese día es hoy: <button type="button" className="enlace" onClick={() => cambiar('hoy')}>ver «Hoy»</button>.</p>;
    } else if (dia > hoy) {
      const items = lista.filter((v) => diaDe(v) === dia).sort(porNombre);
      const personas = items.reduce((t, v) => t + 1 + acomp(v), 0);
      tablero = <>{cifraIr(items.length, '⏳ Invitados', 'espera')}{cifraIr(personas, '👥 Personas')}</>;
      if (!items.length) extra = <p className="vh-extra">No tienes invitados para {conArticulo(dia)}. Elige otro día o mira «Próximos».</p>;
      cuerpo = items.length ? items.map((v) => pintar(v)) : null;
    } else {
      const items = lista.filter((v) => diaDe(v) === dia || vinoEl(v, dia));
      const vinieron = items.filter((v) => vinoEl(v, dia)).sort(porNombre);
      const noVinieron = items.filter((v) => !vinoEl(v, dia)).sort(porNombre);
      tablero = <>
        {cifraIr(items.length, '👥 Invitados')}
        {cifraIr(vinieron.length, '✅ Vinieron', 'dentro', 'vino')}
        {cifraIr(noVinieron.length, '❌ No vinieron', 'salio', 'novino')}
      </>;
      if (!items.length) extra = <p className="vh-extra">No tuviste invitados {conArticulo(dia)}. Elige otro día en el calendario.</p>;
      cuerpo = items.length ? <>
        {seccion('vino', '✅ Vinieron', vinieron, null, dia)}
        {seccion('novino', '❌ No vinieron', noVinieron, 'Estaban invitados ese día y no entraron.', dia)}
      </> : null;
    }
  }

  const titulo = m === 'hoy' ? 'Hoy' : m === 'proximos' ? 'Próximos días' : m === 'todas' ? 'Todas mis invitaciones'
    : mayus(conArticulo(fechaSel, '').trim());
  const cabecera = (
    <div className="card mc-vd-cab">
      <p className="mc-vd-tit">📊 Mis invitados · <span>{titulo}</span></p>
      {selector}
      {tablero && <div className="vh-tablero">{tablero}</div>}
      {extra}
    </div>
  );
  const cuerpoFinal = cuerpo && (
    <div className="mc-visitas-dia" ref={refLista}>
      {filtro && <p className="rv-nota">Mostrando solo un grupo. <button type="button" className="enlace" onClick={() => setFiltro('')}>Ver todos</button></p>}
      {cuerpo}
    </div>
  );
  return { cabecera, cuerpo: cuerpoFinal };
}
