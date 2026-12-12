// Cuota de mantenimiento mensual automática (pedido de Carlos, 9-dic-2026:
// «cuota de mantenimiento, vence el último día del mes»).
//
// El día 1 de cada mes (hora de RD) se emite a cada propietario la
// «Cuota de mantenimiento · <Mes> <año>», que vence el último día de ese mes.
// La revisión corre cada hora; si el servidor estuvo apagado el día 1, la
// emite en cuanto arranca (una sola vez por mes: marca en configuracion).
//
// A quién NO se le emite:
//  - Ya tiene una cuota que cubre ese mes: emitida ese mes, o pagada por
//    adelantado («… · Enero 2027», «Cuotas enero a diciembre 2027»).
//  - Ficha inactiva, sin carnet real (las de práctica tienen «LL-…»), o sin
//    decir si es casa o solar (no se inventa el monto: se avisa en el registro).
//
// La misma regla usa el botón «Generar mensuales» de Cuentas por cobrar.
import db from './db.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const NOMBRE_MES = MESES.map((m) => m.charAt(0).toUpperCase() + m.slice(1));
const sinTildes = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const isoFecha = (v) => (v instanceof Date
  ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  : String(v ?? '').slice(0, 10));

// Primer mes que se emite solo. Diciembre de 2026 ya lo cargó la oficina.
export const PRIMER_MES_AUTO = '2027-01';

export const hoyRD = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santo_Domingo' });
export const conceptoDelMes = (ym) => `Cuota de mantenimiento · ${NOMBRE_MES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
export function ultimoDia(ym) {
  const [a, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 0)).getUTCDate(); // día 0 del mes siguiente
  return `${ym}-${String(d).padStart(2, '0')}`;
}

const esCuotaMensual = (concepto) => {
  const c = sinTildes(concepto);
  return (c.includes('cuota') || c.includes('mantenimiento')) && !c.includes('extraordinaria') && !c.includes('balance');
};

// Meses (AAAA-MM) que cubre una cuota según su concepto: «Enero 2027» → uno;
// «enero a diciembre 2027» → los doce; sin mes en el concepto → su mes de emisión.
export function mesesCubiertos(concepto, fechaEmision) {
  const c = sinTildes(concepto);
  const re = new RegExp(`\\b(${MESES.join('|')})\\b`, 'g');
  const fichas = [];
  let m;
  while ((m = re.exec(c))) {
    const anio = c.slice(m.index).match(/\b(20\d{2})\b/);
    if (!anio) continue;
    fichas.push({ ym: `${anio[1]}-${String(MESES.indexOf(m[1]) + 1).padStart(2, '0')}`, ini: m.index, fin: m.index + m[0].length });
  }
  if (!fichas.length) { const e = isoFecha(fechaEmision).slice(0, 7); return e ? [e] : []; }
  const meses = new Set(fichas.map((f) => f.ym));
  // Rangos: «enero a diciembre», «de marzo hasta junio».
  for (let i = 0; i + 1 < fichas.length; i++) {
    const entre = c.slice(fichas[i].fin, fichas[i + 1].ini);
    if (!/^\s*(?:de\s+)?(?:20\d{2}\s+)?(a|al|hasta)\s+$/.test(entre)) continue;
    let [a, mm] = fichas[i].ym.split('-').map(Number);
    const fin = fichas[i + 1].ym;
    for (let n = 0; n < 36; n++) {
      const ym = `${a}-${String(mm).padStart(2, '0')}`;
      meses.add(ym);
      if (ym >= fin) break;
      mm += 1; if (mm > 12) { mm = 1; a += 1; }
    }
  }
  return [...meses];
}

/**
 * Emite la cuota del mes `ym` a quien le falte.
 * Devuelve { creadas, yaTenian, sinTipo, sinCarnet, total, sinTipoNombres }.
 */
export async function emitirCuotasDelMes({ ym, concepto = conceptoDelMes(ym), fechaEmision, fechaVencimiento = null }) {
  const cfg = {};
  for (const f of await db.all("SELECT clave, valor FROM configuracion WHERE clave IN ('cuota_solar','cuota_edificado')")) cfg[f.clave] = f.valor;
  const monto = { solar: Number(cfg.cuota_solar) || 0, edificado: Number(cfg.cuota_edificado) || 0 };
  if (!monto.solar || !monto.edificado) {
    const e = new Error('Falta el monto de la cuota de casa o de solar. Ponlo en Cuentas por cobrar → «Montos de cuota» y vuelve a intentarlo.');
    e.status = 400;
    throw e;
  }

  const props = await db.all('SELECT id, nombre, carnet, tipo_propiedad FROM propietarios WHERE activo = 1');
  // Meses que ya cubre cada propietario (cualquier cuota mensual, pagada o no).
  const cubiertos = new Map();
  for (const f of await db.all('SELECT propietario_id, concepto, fecha_emision FROM facturas')) {
    if (!esCuotaMensual(f.concepto)) continue;
    const s = cubiertos.get(f.propietario_id) || new Set();
    for (const x of mesesCubiertos(f.concepto, f.fecha_emision)) s.add(x);
    cubiertos.set(f.propietario_id, s);
  }

  const r = { creadas: 0, yaTenian: 0, sinTipo: 0, sinCarnet: 0, total: props.length, sinTipoNombres: [] };
  for (const p of props) {
    if (!/^\d+$/.test(String(p.carnet || '').trim())) { r.sinCarnet++; continue; }
    if (cubiertos.get(p.id)?.has(ym)) { r.yaTenian++; continue; }
    const m = monto[p.tipo_propiedad];
    if (!m) { r.sinTipo++; r.sinTipoNombres.push(`${p.carnet} ${p.nombre}`); continue; }
    await db.run(
      `INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, fecha_vencimiento, notas)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [p.id, concepto, m, fechaEmision || `${ym}-01`, fechaVencimiento, 'Emitida automáticamente el 1 del mes.'],
    );
    r.creadas++;
  }
  return r;
}

// Revisión periódica: si ya es el mes nuevo y no se ha emitido, se emite.
export async function revisarCuotaDelMes() {
  const ym = hoyRD().slice(0, 7);
  if (ym < PRIMER_MES_AUTO) return null;
  const marca = `cuotas_auto_${ym}`;
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [marca])) return null;
  // La marca va primero: si dos revisiones coinciden, solo una emite.
  try {
    await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [marca, new Date().toISOString()]);
  } catch { return null; }
  try {
    const r = await emitirCuotasDelMes({ ym, fechaEmision: `${ym}-01`, fechaVencimiento: ultimoDia(ym) });
    console.log(`🧾 Cuotas de ${ym}: ${r.creadas} emitidas, ${r.yaTenian} ya la tenían (pagada por adelantado o emitida), ${r.sinCarnet} sin carnet real.`);
    if (r.sinTipo) console.warn(`🧾 ${r.sinTipo} ficha(s) sin «casa o solar»: no se les emitió la cuota de ${ym}. Complétalas y usa «Generar mensuales»: ${r.sinTipoNombres.join(' · ')}`);
    await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [JSON.stringify({ ...r, sinTipoNombres: undefined, fecha: new Date().toISOString() }), marca]);
    return r;
  } catch (e) {
    // Sin montos u otro error: se quita la marca para reintentar en la próxima revisión.
    await db.run('DELETE FROM configuracion WHERE clave = ?', [marca]);
    throw e;
  }
}

export function iniciarCuotasAutomaticas() {
  const correr = () => revisarCuotaDelMes().catch((e) => console.warn('Cuotas automáticas:', e.message));
  setTimeout(correr, 30 * 1000);
  setInterval(correr, 60 * 60 * 1000);
}
