// «La basura va por tu calle»: aviso al celular cuando la moto (o el camión)
// de la basura pasa cerca de la casa del residente. Pedido de Carlos
// (6-dic-2026); las motos de la basura tienen GPS de Systrack+.
//
// - El residente marca su casa UNA vez desde el portal («📍 Estoy en mi casa»).
// - En Vehículos, las unidades de la basura llevan el tipo «basura».
// - Cada posición GPS de esas unidades se compara con las casas marcadas: si
//   está a menos de RADIO metros, se avisa (una sola vez al día por casa).
// - Para no dar avisos falsos: solo si la unidad SE MOVIÓ desde la posición
//   anterior (no estacionada) y solo de 6:00 a. m. a 7:00 p. m.
import db from './db.js';
import { avisar } from './alertas.js';
import { distanciaMetros } from './gps.js';

export const RADIO_DEFECTO = 200;      // metros
const MOVIMIENTO_MINIMO = 15;          // metros entre una posición y la siguiente
const HORA_DESDE = 6, HORA_HASTA = 19; // hora de República Dominicana
const VIGENCIA_MS = 10 * 60 * 1000;    // una posición de hace más de 10 min ya no avisa

// Fecha y hora en República Dominicana (UTC-4, sin horario de verano).
export function ahoraRD(ms = Date.now()) {
  const d = new Date(ms - 4 * 3600 * 1000);
  return { fecha: d.toISOString().slice(0, 10), hora: d.getUTCHours() };
}

export async function radioBasura() {
  const f = await db.get("SELECT valor FROM configuracion WHERE clave = 'basura_radio_m'");
  const n = Number(f?.valor);
  return Number.isFinite(n) && n >= 50 && n <= 1000 ? n : RADIO_DEFECTO;
}

/**
 * Revisa una posición nueva de una unidad de la basura y avisa a las casas
 * cercanas. Nunca lanza: un fallo aquí no debe frenar el registro del GPS.
 * @returns {number} cuántos residentes fueron avisados.
 */
export async function avisarBasuraCerca(vehiculo, previa, { lat, lng }, ms = Date.now()) {
  try {
    if (vehiculo?.tipo !== 'basura' || !previa) return 0;
    if (Date.now() - ms > VIGENCIA_MS) return 0; // posición atrasada: el camión ya pasó
    const { fecha, hora } = ahoraRD(ms);
    if (hora < HORA_DESDE || hora >= HORA_HASTA) return 0;
    if (distanciaMetros(Number(previa.lat), Number(previa.lng), lat, lng) < MOVIMIENTO_MINIMO) return 0; // estacionada

    const radio = await radioBasura();
    const casas = await db.all(
      `SELECT id, casa_lat, casa_lng FROM usuarios
        WHERE activo = 1 AND aviso_basura = 1 AND casa_lat IS NOT NULL AND casa_lng IS NOT NULL`);
    let n = 0;
    for (const c of casas) {
      const d = distanciaMetros(lat, lng, Number(c.casa_lat), Number(c.casa_lng));
      if (d > radio) continue;
      const metros = Math.max(10, Math.round(d / 10) * 10);
      const nuevo = await avisar(c.id, {
        tipo: 'basura', clave: `basura:${fecha}`, enlace: '/?vista=basura',
        titulo: '🚛 La basura va por tu calle',
        mensaje: `Está a unos ${metros} metros de tu casa. Saca tu funda ahora.`,
      });
      if (nuevo) n++;
    }
    return n;
  } catch (e) {
    console.warn('Aviso de la basura:', e.message);
    return 0;
  }
}

// ¿Cuándo pasó hoy cerca de esta casa? (el aviso del día, si lo hubo)
export async function pasoHoy(usuarioId, ms = Date.now()) {
  const { fecha } = ahoraRD(ms);
  const a = await db.get('SELECT creado_en FROM avisos WHERE usuario_id = ? AND clave = ?', [usuarioId, `basura:${fecha}`]);
  return a?.creado_en || null;
}

// ¿El GPS de la basura está enviando posiciones? (última en las últimas 24 h)
export async function estadoGpsBasura() {
  const unidades = await db.get("SELECT COUNT(*) AS n FROM vehiculos WHERE tipo = 'basura' AND activo = 1");
  const ultima = await db.get(
    `SELECT MAX(p.fecha_hora) AS ultima FROM posiciones_gps p JOIN vehiculos v ON v.id = p.vehiculo_id
      WHERE v.tipo = 'basura' AND v.activo = 1`);
  let conectado = false;
  if (ultima?.ultima) {
    const s = String(ultima.ultima instanceof Date ? ultima.ultima.toISOString() : ultima.ultima);
    const t = Date.parse(/[zZ]$|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
    conectado = Number.isFinite(t) && Date.now() - t < 24 * 3600 * 1000;
  }
  return { unidades: Number(unidades?.n || 0), conectado };
}
