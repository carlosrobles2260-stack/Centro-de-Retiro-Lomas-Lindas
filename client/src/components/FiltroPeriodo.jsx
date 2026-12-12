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
