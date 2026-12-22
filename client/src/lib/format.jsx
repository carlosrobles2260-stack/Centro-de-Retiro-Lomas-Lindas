export function dinero(n) {
  return new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP' }).format(Number(n) || 0);
}

export function fecha(iso) {
  if (!iso) return '—';
  const d = new Date(iso.includes('T') || iso.includes(' ') ? iso.replace(' ', 'T') : iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fechaHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso.replace(' ', 'T'));
  if (isNaN(d)) return iso;
  return d.toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

// Fecha y hora que el servidor guarda en UTC (CURRENT_TIMESTAMP, sin zona),
// mostrada en hora de República Dominicana.
export function fechaHoraServidor(f) {
  if (!f) return '';
  const s = String(f).replace(' ', 'T');
  const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
  return Number.isNaN(t) ? '' : new Date(t).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Devuelve la clase de badge según el estado.
const COLORES = {
  pendiente: 'amarillo', autorizada: 'azul', dentro: 'verde', finalizada: 'gris', rechazada: 'rojo',
  pagada: 'verde', vencida: 'rojo', anulada: 'gris',
  abierto: 'rojo', en_proceso: 'amarillo', cerrado: 'verde',
  baja: 'gris', media: 'amarillo', alta: 'rojo', critica: 'rojo',
  normal: 'verde', novedad: 'amarillo', activo: 'verde', inactivo: 'gris', pagado: 'verde', vigente: 'amarillo',
  enviada: 'verde', simulada: 'azul', error: 'rojo',
};
export function colorEstado(estado) {
  return COLORES[estado] || 'gris';
}
export function Badge({ estado }) {
  if (!estado) return <span>—</span>;
  return <span className={`badge ${colorEstado(estado)}`}>{String(estado).replace('_', ' ')}</span>;
}

// Edad en años a partir de una fecha (yyyy-mm-dd). null si no hay fecha.
export function edad(fecha) {
  if (!fecha) return null;
  const n = new Date(String(fecha).slice(0, 10) + 'T12:00:00');
  if (isNaN(n)) return null;
  const h = new Date();
  let a = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) a -= 1;
  return a >= 0 ? a : null;
}

// Fecha de hoy (yyyy-mm-dd) según el reloj del equipo (hora de RD). No usar
// toISOString(): da el día UTC, que en RD cambia a las 8 p. m.
export function hoyLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// «Nombre (Alias)» si la persona tiene alias (p. ej. «Frandivel Silva Victorino (Wilson)»).
export function nombreConAlias(o) {
  if (!o) return '';
  if (!o.alias) return o.nombre;
  // No repetir el alias si ya es una palabra del nombre (p. ej. «Jhoseth» en «Jhoseth Acevedo»).
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const palabras = norm(o.nombre).split(/\s+/);
  return palabras.includes(norm(o.alias)) ? o.nombre : `${o.nombre} (${o.alias})`;
}
