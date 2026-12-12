// Filtro por periodo: «Hoy», «Esta semana», «Este mes» o un periodo elegido.
// Lo usan la Agenda (el periodo se marca en su calendario) y «Actividades
// realizadas» del portal (el periodo se escribe en «Desde» y «Hasta»).
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dos = (n) => String(n).padStart(2, '0');
export const aISO = (d) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

// Desde y hasta de las opciones rápidas (la semana va de lunes a domingo, como el calendario).
export function rangoRapido(clave, ahora = new Date()) {
  const h = aISO(ahora);
  if (clave === 'hoy') return { clave, desde: h, hasta: h };
  if (clave === 'semana') {
    const lunes = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - ((ahora.getDay() + 6) % 7));
    const domingo = new Date(lunes.getFullYear(), lunes.getMonth(), lunes.getDate() + 6);
    return { clave, desde: aISO(lunes), hasta: aISO(domingo) };
  }
  if (clave === 'mes') {
    const fin = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0);
    return { clave, desde: `${h.slice(0, 7)}-01`, hasta: aISO(fin) };
  }
  return null;
}

// «Del 7 al 13 de diciembre», «Del 28 de noviembre al 4 de diciembre»…
export function textoPeriodo({ desde, hasta }) {
  const [a1, m1, d1] = desde.split('-').map(Number);
  const [a2, m2, d2] = hasta.split('-').map(Number);
  if (desde === hasta) return new Date(desde + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', year: a1 === new Date().getFullYear() ? undefined : 'numeric' });
  const anio = (a) => (a1 !== a2 || a1 !== new Date().getFullYear() ? ` de ${a}` : '');
  if (a1 === a2 && m1 === m2) return `Del ${d1} al ${d2} de ${MESES[m2 - 1]}${anio(a2)}`;
  return `Del ${d1} de ${MESES[m1 - 1]}${a1 !== a2 ? ` de ${a1}` : ''} al ${d2} de ${MESES[m2 - 1]}${anio(a2)}`;
}

const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const diaLargo = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long' });

// Calendario del mes donde se toca un día o se marca un periodo (primer y
// último día; puede cruzar meses). Lo comparten la Agenda y «Actividades realizadas».
//  mes 'aaaa-mm' y onMes(nuevoMes) · marca: periodo pintado { desde, hasta }
//  eligiendo: { desde } mientras se marca un periodo · onCancelar: deja de marcar
//  onTocarDia(dia) · puntosDe(dia): [{ id, clase }] para los puntitos del día
export function CalendarioPeriodo({ mes, onMes, marca, eligiendo, onCancelar, onTocarDia, puntosDe, nombre = 'actividad(es)' }) {
  const hoy = aISO(new Date());
  const [anio, m] = mes.split('-').map(Number);
  const celdas = [];
  const primero = (new Date(anio, m - 1, 1).getDay() + 6) % 7; // lunes = 0
  const total = new Date(anio, m, 0).getDate();
  for (let i = 0; i < primero; i++) celdas.push(null);
  for (let d = 1; d <= total; d++) celdas.push(`${mes}-${dos(d)}`);
  const mover = (n) => { const d = new Date(anio, m - 1 + n, 1); onMes(`${d.getFullYear()}-${dos(d.getMonth() + 1)}`); };
  const pinta = eligiendo ? null : marca;
  return (
    <div className="ag-cal card">
      {eligiendo && (
        <div className="ag-eligiendo" role="status">
          <span>{eligiendo.desde
            ? `👆 Empieza el ${diaLargo(eligiendo.desde)}. Ahora toca el último día. ¿Termina en otro mes? Cámbialo con ‹ ›.`
            : '👆 Toca en el calendario el primer día del periodo.'}</span>
          <button type="button" className="av-link" onClick={onCancelar}>Cancelar</button>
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
          const puntos = puntosDe ? puntosDe(c) : [];
          const extremo = (pinta && (c === pinta.desde || c === pinta.hasta)) || eligiendo?.desde === c;
          const dentro = pinta && c > pinta.desde && c < pinta.hasta;
          return (
            <button type="button" key={c}
              className={`ag-dia ${c === hoy ? 'hoy' : ''} ${puntos.length ? 'con' : ''} ${extremo ? 'sel' : ''} ${dentro ? 'rango' : ''}`}
              onClick={() => onTocarDia(c)}
              aria-label={`${Number(c.slice(8))}${puntos.length ? `, ${puntos.length} ${nombre}` : ''}`}>
              <span>{Number(c.slice(8))}</span>
              {puntos.length > 0 && <i className="ag-puntos">{puntos.slice(0, 3).map((p) => <b key={p.id} className={p.clase || ''} />)}</i>}
            </button>
          );
        })}
      </div>
      {mes !== hoy.slice(0, 7) && <button type="button" className="av-link ag-hoy" onClick={() => onMes(hoy.slice(0, 7))}>Volver a hoy</button>}
    </div>
  );
}

// Toque de un día: mientras se marca un periodo, el primero lo empieza y el
// segundo lo termina; si no, filtra solo ese día (o lo suelta si ya estaba).
export function tocarDiaPeriodo(c, { eligiendo, setEligiendo, periodo, setPeriodo }) {
  if (eligiendo) {
    if (!eligiendo.desde) { setEligiendo({ desde: c }); return; }
    const [desde, hasta] = c < eligiendo.desde ? [c, eligiendo.desde] : [eligiendo.desde, c];
    setEligiendo(null); setPeriodo({ clave: 'periodo', desde, hasta });
    return;
  }
  setPeriodo(periodo?.clave === 'dia' && periodo.desde === c ? null : { clave: 'dia', desde: c, hasta: c });
}

// ¿La fecha cae dentro del periodo? (Sin periodo, todo entra.)
export const enPeriodo = (fecha, p) => !p || (!!fecha && fecha >= p.desde && fecha <= p.hasta);

// Fila de botones. «activo» es la clave elegida ('todas', 'hoy', 'semana', 'mes', 'periodo').
export default function FiltroPeriodo({ activo, onElegir, conTodas = false, etiquetaTodas = 'Todas' }) {
  const opciones = [
    ...(conTodas ? [['todas', etiquetaTodas]] : []),
    ['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['periodo', '📅 Elegir periodo'],
  ];
  return (
    <div className="periodo-chips" role="group" aria-label="Ver por periodo">
      {opciones.map(([k, t]) => (
        <button type="button" key={k} className={`periodo-chip ${activo === k ? 'sel' : ''}`} aria-pressed={activo === k} onClick={() => onElegir(k)}>{t}</button>
      ))}
    </div>
  );
}
