// Importar el balance de la oficina desde su Excel (LISTADO PARA COBRO), desde
// la app (Propietarios › «📤 Importar balance»). Carlos, 31-dic-2026: cargar
// el Excel de los pagos sin que los datos pasen por GitHub (el repositorio es
// público).
//
// El Excel trae, por carnet, el balance a una fecha («BALANCE AL 31 DE
// DICIEMBRE 2026»): ese balance es el que vale e incluye las cuotas hasta esa
// fecha. Por cada carnet con ficha:
//   - Sus deudas abiertas hasta esa fecha (balances anteriores y cuotas de
//     mantenimiento; nunca las extraordinarias) se reemplazan por UNA factura
//     «Balance pendiente al DD/MM/AAAA» con el monto del Excel. Las que tienen
//     pagos se cierran por lo pagado (quedan «pagadas», con su historial).
//   - Si ya está igual (misma factura y mismo monto), no se toca.
//   - Si el Excel dice CASA o SOLAR y la ficha dice otra cosa, se corrige.
// Los carnets sin ficha y las filas sin balance claro solo se informan.
// Lo de después de esa fecha (p. ej. la cuota de enero) no se toca.
// Sin fecha de vencimiento: no manda recordatorios ni notificaciones.
// Con aplicar = false solo dice lo que cambiaría (vista previa).
import db from './db.js';

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const dinero = (n) => 'RD$' + Number(n || 0).toLocaleString('es-DO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const fechaDMA = (f) => f.split('-').reverse().join('/');
const mesTexto = (ym) => { const [a, m] = ym.split('-'); return `${MESES[Number(m) - 1]} de ${a}`; };
export const MAX_FILAS = 2000;

// Revisa lo que manda la pantalla. → { error } o { fecha, filas }
export function revisarEntrada(body) {
  const fecha = String(body?.fecha || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(`${fecha}T12:00:00Z`))) {
    return { error: 'Falta la fecha del balance (la que dice el Excel arriba: «BALANCE AL …»). Elígela en el calendario y vuelve a intentarlo.' };
  }
  const filas = Array.isArray(body?.filas) ? body.filas : [];
  if (!filas.length) return { error: 'No se encontró ninguna fila con CARNET y BALANCE en el Excel. Revisa que sea el «LISTADO PARA COBRO» de la oficina.' };
  if (filas.length > MAX_FILAS) return { error: `El Excel trae más de ${MAX_FILAS} filas. ¿Es el listado correcto? Si lo es, divídelo en dos archivos y súbelos uno tras otro.` };
  const limpias = [];
  const vistos = new Set();
  for (const f of filas) {
    const carnet = String(f?.carnet ?? '').trim();
    const balance = Number(f?.balance);
    if (!/^\d{1,6}$/.test(carnet) || !Number.isFinite(balance) || balance < 0) continue;
    if (vistos.has(carnet)) continue; // un carnet repetido: vale la primera fila
    vistos.add(carnet);
    limpias.push({
      carnet,
      balance: Math.round(balance * 100) / 100,
      tipo: ['edificado', 'solar'].includes(f?.tipo) ? f.tipo : null,
      ultimo_mes: /^\d{4}-\d{2}$/.test(String(f?.ultimo_mes || '')) ? String(f.ultimo_mes) : null,
      recibo: /^\d{1,8}$/.test(String(f?.recibo || '')) ? String(f.recibo) : null,
    });
  }
  if (!limpias.length) return { error: 'Ninguna fila del Excel tiene un carnet y un balance válidos. Revisa que sea el «LISTADO PARA COBRO» de la oficina.' };
  return { fecha, filas: limpias };
}

const pagadoDe = async (facturaId) => Number((await db.get(
  'SELECT COALESCE(SUM(monto), 0) AS s FROM pagos WHERE factura_id = ?', [facturaId])).s);

export async function importarBalance({ fecha, filas, aplicar = false, usuario = null }) {
  const concepto = `Balance pendiente al ${fechaDMA(fecha)}`;
  const r = { fecha, concepto, aplicado: !!aplicar, total_filas: filas.length, iguales: 0, cambios: [], sin_ficha: [], tipos: [] };

  for (const f of filas) {
    const p = await db.get('SELECT id, nombre, tipo_propiedad FROM propietarios WHERE carnet = ?', [f.carnet]);
    if (!p) { if (f.balance > 0) r.sin_ficha.push(f.carnet); continue; }

    // Tipo de propiedad según la oficina.
    if (f.tipo && f.tipo !== p.tipo_propiedad) {
      r.tipos.push({ carnet: f.carnet, nombre: p.nombre, antes: p.tipo_propiedad || null, ahora: f.tipo });
      if (aplicar) await db.run('UPDATE propietarios SET tipo_propiedad = ? WHERE id = ?', [f.tipo, p.id]);
    }

    // Deudas abiertas hasta la fecha del balance.
    const abiertas = await db.all(
      `SELECT id, concepto, monto FROM facturas WHERE propietario_id = ? AND estado IN ('pendiente', 'vencida')
         AND fecha_emision <= ?
         AND (LOWER(concepto) LIKE '%balance%' OR LOWER(concepto) LIKE '%cuota%' OR LOWER(concepto) LIKE '%mantenimiento%')
         AND LOWER(concepto) NOT LIKE '%extraordinaria%'
       ORDER BY id`,
      [p.id, fecha],
    );
    const conPago = [];
    for (const a of abiertas) a.pagado = await pagadoDe(a.id);
    for (const a of abiertas) if (a.pagado > 0) conPago.push(a);
    const antes = abiertas.reduce((s, a) => s + Number(a.monto) - a.pagado, 0);

    // ¿Ya está igual? Una sola factura de este balance, sin pagos y con el mismo monto.
    const igual = (f.balance === 0 && abiertas.length === 0)
      || (abiertas.length === 1 && abiertas[0].concepto === concepto && !conPago.length && Number(abiertas[0].monto) === f.balance);
    if (igual) { r.iguales++; continue; }

    r.cambios.push({ carnet: f.carnet, nombre: p.nombre, antes: Math.round(antes * 100) / 100, ahora: f.balance });
    if (!aplicar) continue;

    for (const a of abiertas) {
      if (a.pagado > 0) {
        await db.run("UPDATE facturas SET monto = ?, estado = 'pagada', notas = ? WHERE id = ?",
          [a.pagado, `Cerrada por lo pagado (${dinero(a.pagado)}) al pasar al balance al ${fechaDMA(fecha)}.`, a.id]);
      } else {
        await db.run('DELETE FROM facturas WHERE id = ?', [a.id]);
      }
    }
    if (f.balance > 0) {
      const ultimo = f.ultimo_mes ? ` Último mes pagado según la oficina: ${mesTexto(f.ultimo_mes)}${f.recibo ? ` (recibo ${f.recibo})` : ''}.` : '';
      await db.run(
        "INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado, notas) VALUES (?, ?, ?, ?, 'vencida', ?)",
        [p.id, concepto, f.balance, fecha, `Excel de la oficina, importado en la app. Antes: ${dinero(antes)}.${ultimo}`],
      );
    }
  }

  if (aplicar) {
    await db.run(
      'INSERT INTO importaciones_balance (fecha_balance, filas, cambios, tipos, sin_ficha, hecho_por, hecho_por_nombre) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [fecha, filas.length, r.cambios.length, r.tipos.length, r.sin_ficha.join(',') || null, usuario?.id ?? null, usuario?.nombre || null],
    );
  }
  r.total_ahora = filas.reduce((s, f) => s + f.balance, 0);
  r.con_deuda = filas.filter((f) => f.balance > 0).length;
  return r;
}
