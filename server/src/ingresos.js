// Registro de entradas a la plataforma (pedido de Carlos, 13-dic-2026).
// Mientras la app está en pantalla, el celular manda un «latido» cada minuto
// (POST /api/auth/latido). Cada entrada empieza con el primer latido y
// termina con el último; si pasan más de 5 minutos sin latidos (la persona
// cerró la app o la dejó en segundo plano), el siguiente abre otra entrada.
import db from './db.js';

export const PAUSA_MS = 5 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString();

const abiertas = new Map(); // usuario_id -> { id, inicio, fin } (ms)
const colas = new Map();    // usuario_id -> promesa (un latido a la vez por persona)

async function anotar(usuarioId, ahora) {
  let a = abiertas.get(usuarioId);
  if (!a) {
    // Tras reiniciar el servidor: seguir la última entrada si sigue abierta.
    const u = await db.get('SELECT id, inicio, fin FROM ingresos_usuario WHERE usuario_id = ? ORDER BY id DESC LIMIT 1', [usuarioId]);
    if (u) a = { id: u.id, inicio: Date.parse(u.inicio), fin: Date.parse(u.fin) };
  }
  if (a && ahora >= a.fin && ahora - a.fin <= PAUSA_MS) {
    a.fin = ahora;
    await db.run('UPDATE ingresos_usuario SET fin = ?, segundos = ? WHERE id = ?', [iso(ahora), Math.round((ahora - a.inicio) / 1000), a.id]);
  } else if (!a || ahora > a.fin) {
    const info = await db.run('INSERT INTO ingresos_usuario (usuario_id, inicio, fin, segundos) VALUES (?, ?, ?, 0)', [usuarioId, iso(ahora), iso(ahora)]);
    a = { id: info.lastID, inicio: ahora, fin: ahora };
  }
  abiertas.set(usuarioId, a);
}

export function anotarLatido(usuarioId, ahora = Date.now()) {
  const id = Number(usuarioId);
  const previa = colas.get(id) || Promise.resolve();
  const esta = previa.catch(() => {}).then(() => anotar(id, ahora));
  colas.set(id, esta);
  esta.finally(() => { if (colas.get(id) === esta) colas.delete(id); }).catch(() => {});
  return esta;
}

// Solo para las pruebas.
export function olvidarEntradasAbiertas() { abiertas.clear(); }
