// Alertas y recordatorios: crea avisos (campanita del portal) y los envía como
// notificación al celular. Una revisión automática corre cada 30 minutos y,
// entre 8:00 a. m. y 8:00 p. m. (hora de RD), genera los recordatorios del día:
//  - Cuota de mantenimiento: 5 días antes, el día que vence y semanal si vence.
//  - Actividades programadas: 1 día antes y el mismo día.
//  - Servicios (luz, agua, internet…): 3 días antes y el día de pago, salvo
//    que el mes ya esté marcado como pagado.
// La «clave» de cada aviso evita repetirlo aunque la revisión corra varias veces.
import db from './db.js';
import { enviarPush } from './push.js';
import { quiereTema } from './temas.js';

// Fecha y hora actuales en República Dominicana (UTC-4, sin horario de verano).
export function ahoraRD() {
  const d = new Date(Date.now() - 4 * 3600 * 1000);
  return { hoy: d.toISOString().slice(0, 10), hora: d.getUTCHours() };
}
// PostgreSQL entrega las columnas DATE como objetos Date; SQLite, como texto.
function isoFecha(v) {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  return String(v).slice(0, 10);
}
// Horas transcurridas desde una marca de tiempo (Date de PostgreSQL, o texto
// UTC «yyyy-mm-dd hh:mm:ss» de SQLite). Infinity si no se puede leer.
function horasDesde(v) {
  const t = v instanceof Date ? v.getTime()
    : Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(String(v)) ? String(v) : String(v).replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? (Date.now() - t) / 3600000 : Infinity;
}
// Días entre dos fechas yyyy-mm-dd (b - a).
export function dias(a, b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
}
const fechaLarga = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const hora12 = (hhmm) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};
const dinero = (n) => 'RD$' + Number(n || 0).toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Crea el aviso si no existe (misma clave) y lo manda al celular.
export async function avisar(usuarioId, { tipo = 'general', titulo, mensaje, enlace, clave }) {
  if (clave && await db.get('SELECT id FROM avisos WHERE usuario_id = ? AND clave = ?', [usuarioId, clave])) return false;
  try {
    await db.run('INSERT INTO avisos (usuario_id, tipo, titulo, mensaje, enlace, clave) VALUES (?, ?, ?, ?, ?, ?)',
      [usuarioId, tipo, titulo, mensaje || null, enlace || null, clave || null]);
  } catch { return false; } // otra revisión simultánea ya lo creó
  enviarPush(usuarioId, { titulo, mensaje, enlace }).catch(() => {});
  return true;
}

// Quiénes reciben los avisos de actividades: los residentes (en su portal) y el
// equipo de seguridad (en el ERP), para estar preparados el día del evento.
// La Directiva y la Presidencia, que las organizan, reciben solo los
// recordatorios (un día antes y el mismo día), no el aviso de «nueva».
const EQUIPO_SEGURIDAD = ['supervisor', 'jefe_garita', 'patrullero', 'seguridad'];
const ORGANIZADORES = ['directiva', 'presidente'];
// Las de religión o política no llegan a los residentes que las desactivaron en su perfil.
async function destinatariosActividad({ recordatorio = false, tema = null } = {}) {
  const roles = ['propietario', 'inquilino', ...EQUIPO_SEGURIDAD, ...(recordatorio ? ORGANIZADORES : [])];
  const lista = await db.all(
    `SELECT id, rol FROM usuarios WHERE activo = 1 AND rol IN (${roles.map(() => '?').join(', ')})`,
    roles
  );
  const salida = [];
  for (const u of lista) {
    if (!(await quiereTema(u, tema))) continue;
    salida.push({ id: u.id, enlace: ['propietario', 'inquilino'].includes(u.rol) ? '/?vista=agenda' : '/agenda' });
  }
  return salida;
}

// Aviso inmediato de una actividad nueva a todos los residentes.
export async function avisarActividadNueva(a) {
  for (const u of await destinatariosActividad({ tema: a.tema })) {
    await avisar(u.id, {
      tipo: 'actividad', clave: `act:${a.id}:nueva`, enlace: u.enlace,
      titulo: `Nueva actividad: ${a.titulo}`,
      mensaje: `${fechaLarga(a.fecha)}${a.hora ? ', ' + hora12(a.hora) : ''}${a.lugar ? ' · ' + a.lugar : ''}`,
    });
  }
}

async function revisarCuotas(hoy) {
  const facturas = await db.all(
    `SELECT f.id, f.propietario_id, f.concepto, f.monto, f.fecha_vencimiento,
            COALESCE((SELECT SUM(p.monto) FROM pagos p WHERE p.factura_id = f.id), 0) AS pagado
       FROM facturas f WHERE f.estado IN ('pendiente', 'vencida') AND f.fecha_vencimiento IS NOT NULL`
  );
  const propios = async (pid) => db.all("SELECT id FROM usuarios WHERE activo = 1 AND rol = 'propietario' AND propietario_id = ?", [pid]);
  let n = 0;
  // Vencidas: se agrupan por propietario en UN aviso por semana con el total.
  const vencidas = new Map();
  for (const f of facturas) {
    const resta = Number(f.monto) - Number(f.pagado);
    if (resta <= 0.001) continue;
    const d = dias(hoy, isoFecha(f.fecha_vencimiento));
    if (d < 0) {
      const v = vencidas.get(f.propietario_id) || { total: 0, cuotas: 0, masVieja: 0 };
      v.total += resta; v.cuotas += 1; v.masVieja = Math.max(v.masVieja, -d);
      vencidas.set(f.propietario_id, v);
      continue;
    }
    if (d !== 5 && d !== 0) continue;
    for (const u of await propios(f.propietario_id)) {
      if (await avisar(u.id, {
        tipo: 'cuota', clave: `cuota:${f.id}:${d === 5 ? 'antes5' : 'hoy'}`, enlace: '/?vista=cuenta',
        titulo: d === 5 ? 'Tu cuota vence en 5 días' : 'Tu cuota vence hoy',
        mensaje: `${f.concepto}: ${dinero(resta)} pendiente. Toca para ver cómo pagar.`,
      })) n += 1;
    }
  }
  // Semana del año contada desde 1970 (cambia cada lunes): un aviso por semana.
  const semana = Math.floor((Date.parse(hoy + 'T00:00:00Z') / 86400000 + 3) / 7);
  for (const [pid, v] of vencidas) {
    for (const u of await propios(pid)) {
      if (await avisar(u.id, {
        tipo: 'cuota', clave: `cuota:vencidas:${pid}:s${semana}`, enlace: '/?vista=cuenta',
        titulo: v.cuotas === 1 ? 'Tienes una cuota vencida' : `Tienes ${v.cuotas} cuotas vencidas`,
        mensaje: `Saldo vencido: ${dinero(v.total)}. Toca para ver tu estado de cuenta y cómo pagar.`,
      })) n += 1;
    }
  }
  return n;
}

async function revisarActividades(hoy) {
  const acts = await db.all('SELECT * FROM actividades_programadas WHERE cancelada = 0 AND fecha >= ?', [hoy]);
  let n = 0;
  for (const a of acts) {
    const d = dias(hoy, a.fecha);
    if (d !== 0 && d !== 1) continue;
    // Recién publicada (menos de 12 h): el aviso de «nueva» ya trae la fecha y
    // la hora; no se manda además el recordatorio, para no avisar dos veces seguidas.
    if (horasDesde(a.creado_en) < 12) continue;
    for (const u of await destinatariosActividad({ recordatorio: true, tema: a.tema })) {
      if (await avisar(u.id, {
        tipo: 'actividad', clave: `act:${a.id}:${d === 0 ? 'hoy' : 'manana'}`, enlace: u.enlace,
        titulo: `${d === 0 ? 'Hoy' : 'Mañana'}: ${a.titulo}`,
        mensaje: `${a.hora ? hora12(a.hora) : 'Todo el día'}${a.lugar ? ' · ' + a.lugar : ''}`,
      })) n += 1;
    }
  }
  return n;
}

const SERVICIO = { luz: 'Luz', agua: 'Agua', internet: 'Internet', telefono: 'Teléfono', cable: 'Cable', otro: 'Servicio' };
async function revisarServicios(hoy) {
  const mes = hoy.slice(0, 7);
  const [y, m] = mes.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lista = await db.all('SELECT * FROM servicios_recordatorio WHERE activo = 1');
  const oficina = await db.all("SELECT id FROM usuarios WHERE activo = 1 AND rol IN ('admin', 'administracion')");
  let n = 0;
  for (const s of lista) {
    if (s.ultimo_pagado === mes) continue;
    const vence = `${mes}-${String(Math.min(Number(s.dia_pago), ultimoDia)).padStart(2, '0')}`;
    const d = dias(hoy, vence);
    if (d !== 3 && d !== 0) continue;
    const empresa = s.servicio === 'luz' ? 'Edesur' : s.empresa; // la luz es siempre Edesur
    const nombre = `${SERVICIO[s.servicio] || 'Servicio'}${empresa ? ' (' + empresa + ')' : ''}`;
    const destinos = s.ambito === 'asociacion' ? oficina.map((u) => u.id) : [s.usuario_id];
    for (const uid of destinos) {
      if (!uid) continue;
      if (await avisar(uid, {
        tipo: 'servicio', clave: `serv:${s.id}:${mes}:${d === 0 ? 'hoy' : 'antes3'}`,
        enlace: s.ambito === 'asociacion' ? '/servicios' : '/?vista=servicios',
        titulo: `${d === 0 ? 'Hoy vence' : 'En 3 días vence'}: ${nombre}${s.ambito === 'asociacion' ? ' · Asociación' : ''}`,
        mensaje: `${s.monto ? dinero(s.monto) + ' · ' : ''}${s.contrato ? 'Contrato ' + s.contrato + ' · ' : ''}Márcalo como pagado para no recibir más avisos este mes.`,
      })) n += 1;
    }
  }
  return n;
}

let corriendo = false;
export async function revisarAlertas({ forzar = false } = {}) {
  if (corriendo) return null;
  const { hoy, hora } = ahoraRD();
  if (!forzar && (hora < 8 || hora >= 20)) return null; // no molestar de noche
  corriendo = true;
  try {
    const r = { cuotas: await revisarCuotas(hoy), actividades: await revisarActividades(hoy), servicios: await revisarServicios(hoy) };
    if (r.cuotas + r.actividades + r.servicios) console.log('🔔 Alertas enviadas:', JSON.stringify(r));
    return r;
  } finally { corriendo = false; }
}

export function iniciarAlertasAutomaticas() {
  setTimeout(() => revisarAlertas().catch((e) => console.warn('Alertas:', e.message)), 60 * 1000);
  setInterval(() => revisarAlertas().catch((e) => console.warn('Alertas:', e.message)), 30 * 60 * 1000);
}
