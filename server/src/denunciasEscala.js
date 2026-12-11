// Denuncias sin atender (v150). Pedido de la Directiva (10-dic-2026): «¿Qué
// pasa si hago la denuncia a la 1 de la mañana? ¿Quién la atiende? ¿Cómo
// garantizamos una respuesta?».
// Si una denuncia de un residente sigue «Abierta» y sin respuesta 10 minutos
// después, se vuelve a avisar (campanita y celular) al supervisor, a la garita
// y a la patrulla, y se le dice al residente que se insistió. Una sola vez por
// denuncia. Solo mira las de las últimas 2 horas (al desplegar no avisa por
// denuncias viejas que quedaron abiertas).
import db from './db.js';
import { avisar } from './alertas.js';

export const MINUTOS_ESPERA = 10;
const VENTANA_MIN = 120;
const ROLES = ['supervisor', 'jefe_garita', 'patrullero'];

// SQLite guarda «AAAA-MM-DD HH:MM:SS» en UTC; PostgreSQL entrega un Date.
function fechaDe(v) {
  if (v instanceof Date) return v;
  const s = String(v || '').trim().replace(' ', 'T');
  if (!s) return null;
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : s + 'Z');
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function revisarDenunciasSinAtender(ahora = Date.now()) {
  const abiertas = await db.all(
    "SELECT id, tipo, descripcion, fecha, reportado_por FROM incidentes WHERE origen = 'residente' AND estado = 'abierto' AND respondido_en IS NULL"
  );
  let n = 0;
  for (const d of abiertas) {
    const t = fechaDe(d.fecha);
    if (!t) continue;
    const min = (ahora - t.getTime()) / 60000;
    if (min < MINUTOS_ESPERA || min > VENTANA_MIN) continue;
    const destinos = await db.all(`SELECT id FROM usuarios WHERE activo = 1 AND rol IN (${ROLES.map(() => '?').join(', ')})`, ROLES);
    let alguno = false;
    for (const u of destinos) {
      const ok = await avisar(u.id, {
        tipo: 'denuncia', clave: `den-escala:${d.id}`, enlace: '/incidentes',
        titulo: `⏰ Denuncia sin atender (${Math.round(min)} min): ${d.tipo || 'Denuncia'}`,
        mensaje: `Nadie la ha tomado todavía. Ábrela, márcala «En proceso» y atiéndela. ${String(d.descripcion || '').slice(0, 100)}`,
      }).catch(() => false);
      alguno = alguno || ok;
    }
    if (alguno && d.reportado_por) {
      await avisar(d.reportado_por, {
        tipo: 'denuncia', clave: `den-escala:${d.id}`, enlace: '/?vista=denuncias',
        titulo: 'Tu denuncia sigue pendiente',
        mensaje: 'Nadie la ha tomado todavía, así que volvimos a avisar al supervisor, a la garita y a la patrulla. Te avisaremos cuando la tomen.',
      }).catch(() => {});
    }
    if (alguno) n++;
  }
  return n;
}

export function iniciarEscalaDenuncias() {
  const correr = () => revisarDenunciasSinAtender().catch((e) => console.warn('Denuncias sin atender:', e.message));
  setTimeout(correr, 60 * 1000).unref?.();
  setInterval(correr, 2 * 60 * 1000).unref?.();
}
