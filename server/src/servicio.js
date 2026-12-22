// Acceso solo en turno: los patrulleros y los jefes de garita usan la app solo
// mientras están de servicio (de 30 min antes del turno a 1 h después).
// Fuera de ese horario la app les muestra solo su próximo turno.
//
// - El supervisor y la oficina entran siempre.
// - A quien todavía no tiene turnos cargados (ni rotación activa) no se le
//   bloquea: así nadie queda fuera mientras el supervisor carga las rotaciones.
// - Un turno extra o un cambio que el supervisor registre en Turnos abre el
//   acceso automáticamente para ese horario.
// - Se puede apagar con la configuración `turno_control_activo` = '0'.
// - Cobertura de garita: un patrullero con un turno de puesto «Jefe de garita»
//   (p. ej., cubre las vacaciones de un jefe de garita) tiene las funciones de
//   jefe de garita (Portón, escáner QR) SOLO durante ese turno (rolEfectivo).
//   Esa cobertura no le pone horario a su trabajo de patrulla.
import db from './db.js';
import { isoFecha } from './fechaIso.js';

export const ROLES_CON_TURNO = ['patrullero', 'jefe_garita', 'seguridad'];
const RD = -4 * 3600 * 1000; // República Dominicana: UTC-4 todo el año

async function config(clave, defecto) {
  const f = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [clave]);
  return f?.valor ?? defecto;
}

// yyyy-mm-dd + hh:mm (hora de RD) → milisegundos UTC
const instante = (fecha, hora) => Date.parse(`${isoFecha(fecha)}T${String(hora).slice(0, 5)}:00Z`) - RD;
const fechaRD = (ms) => new Date(ms + RD).toISOString().slice(0, 10);
const masDias = (f, n) => fechaRD(Date.parse(`${f}T12:00:00Z`) - RD + n * 864e5);

function ventana(t, antes, despues) {
  const ini = instante(t.fecha, t.hora_inicio);
  let fin = instante(t.fecha, t.hora_fin);
  if (fin <= ini) fin += 864e5; // turno de noche: termina al día siguiente
  return { ini, fin, desde: ini - antes * 60000, hasta: fin + despues * 60000 };
}

const cache = new Map(); // usuarioId → { t, r }
const VIGENCIA_MS = 60 * 1000;
export function olvidarServicio(usuarioId) {
  if (usuarioId == null) cache.clear(); else cache.delete(Number(usuarioId));
}

// → { controlado: false } si no aplica, o
//   { controlado: true, deServicio, sinHorario?, turno?, hasta?, proximo? }
export async function estadoServicio(usuario, ahora = Date.now()) {
  if (!usuario || !ROLES_CON_TURNO.includes(usuario.rol)) return { controlado: false };
  const c = cache.get(Number(usuario.id));
  if (c && ahora - c.t < VIGENCIA_MS) return c.r;
  const r = await calcular(usuario, ahora);
  cache.set(Number(usuario.id), { t: ahora, r });
  return r;
}

async function calcular(usuario, ahora) {
  if ((await config('turno_control_activo', '1')) !== '1') return { controlado: false };
  const antes = Number(await config('turno_margen_antes', '30')) || 0;
  const despues = Number(await config('turno_margen_despues', '60')) || 0;

  const emp = await db.get('SELECT id FROM empleados WHERE usuario_id = ? AND activo = 1', [usuario.id]);
  if (!emp) return { controlado: true, deServicio: true, sinHorario: true };

  const hoy = fechaRD(ahora);
  const turnos = await db.all(
    "SELECT fecha, hora_inicio, hora_fin, puesto, tipo FROM turnos WHERE empleado_id = ? AND fecha BETWEEN ? AND ? AND COALESCE(estado, 'programado') <> 'cancelado' ORDER BY fecha, hora_inicio",
    [emp.id, masDias(hoy, -1), masDias(hoy, 28)]
  );

  for (const t of turnos) t.fecha = isoFecha(t.fecha); // la app la compara como texto

  let proximo = null;
  for (const t of turnos) {
    const v = ventana(t, antes, despues);
    if (ahora >= v.desde && ahora <= v.hasta) {
      return { controlado: true, deServicio: true, turno: { ...t, desde: v.desde, hasta: v.hasta }, hasta: v.hasta };
    }
    if (!proximo && v.desde > ahora) proximo = { ...t, desde: v.desde, inicio: v.ini, fin: v.fin };
  }

  // ¿Tiene horario? (rotación activa o algún turno reciente o próximo)
  // Las coberturas de garita de un patrullero no cuentan como su horario.
  const rot = await db.get('SELECT id FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [emp.id]);
  const reciente = await db.get(
    `SELECT id FROM turnos WHERE empleado_id = ? AND fecha BETWEEN ? AND ? AND COALESCE(estado, 'programado') <> 'cancelado'
       ${usuario.rol === 'patrullero' ? "AND COALESCE(puesto, '') <> 'jefe_garita'" : ''}`,
    [emp.id, masDias(hoy, -7), masDias(hoy, 28)]
  );
  if (!rot && !reciente) return { controlado: true, deServicio: true, sinHorario: true };

  return { controlado: true, deServicio: false, proximo, margen: { antes, despues } };
}

// Rol con el que trabaja ahora: el patrullero que está de servicio en un turno
// de «Jefe de garita» trabaja como jefe de garita mientras dure ese turno.
export function rolEfectivo(rol, estado) {
  if (rol === 'patrullero' && estado?.deServicio && estado.turno?.puesto === 'jefe_garita') return 'jefe_garita';
  return rol;
}

// Rutas que se permiten fuera de turno: saber quién es (para mostrar su
// próximo turno), crear su contraseña y su vínculo de Telegram.
const PERMITIDAS = [/^\/api\/auth\/me$/, /^\/api\/auth\/latido$/, /^\/api\/auth\/cambiar-password$/, /^\/api\/telegram\/(mio|vincular)$/];
export function rutaPermitidaFueraDeTurno(url) {
  const ruta = String(url || '').split('?')[0];
  return PERMITIDAS.some((r) => r.test(ruta));
}

// Datos que necesita la pantalla «No está de servicio».
export function resumenFueraDeTurno(e) {
  if (!e?.controlado || e.deServicio) return null;
  return { proximo: e.proximo || null, margen: e.margen || null };
}
