// Pone al día la deuda de cada propietario con el balance al 31 de diciembre
// de 2026 (Excel de la oficina, LISTADO_PARA_COBRO_27-12-2026.xlsx). Carlos
// pidió el 27-dic-2026 actualizar la deuda con ese archivo. Igual que en
// octubre (seed-balances-2026-10.js), el balance del Excel es el que vale y
// reemplaza al del 31 de octubre.
//
// Por propietario (por CARNET):
//   1) Si no existe la ficha y debe algo, se crea (nombre, tipo, QR y enlace).
//      Si existe, solo se completa el tipo de propiedad si estaba vacío.
//   2) Cuotas de noviembre y diciembre de 2026 sin pagos (las cargó la app o
//      «Generar mensuales»): ya están dentro del balance del Excel, se eliminan
//      para no cobrarlas dos veces. Las que tienen pagos se dejan.
//   3) Deuda: queda UNA factura «Balance pendiente al 31/12/2026».
//      - La del balance de octubre sin pagos se convierte en la de diciembre
//        (nuevo monto y fecha), con una nota del monto anterior.
//      - Si ya no debe nada (balance 0), la de octubre sin pagos se elimina.
//      - Si la de octubre tenía pagos registrados en el ERP, se cierra por lo
//        pagado (queda «pagada», con su historial) y se crea la de diciembre.
//   La nota dice el último mes pagado y el recibo, según la oficina.
// Los carnets que no están en el Excel (182, 183, 218) y el 90 (sin balance)
// no se tocan.
// Sin fecha de vencimiento: no dispara recordatorios ni notificaciones.
// Una sola vez (marca). Uso: docker compose exec -T server node src/seed-balances-2026-12.js
import db, { generarCodigo } from './db.js';
import { BALANCES, PERIODO_BALANCE } from './datos-balances-2026-12.js';

const MARCA = 'balances_2026_12_cargados';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• balances al 31-dic-2026 ya cargados antes. No se hace nada.');
  process.exit(0);
}

const fechaDMA = (f) => f.split('-').reverse().join('/');
const CONCEPTO_ANTERIOR = 'Balance pendiente al 31/10/2026';
const CONCEPTO = `Balance pendiente al ${fechaDMA(PERIODO_BALANCE)}`;
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const mesTexto = (ym) => { const [a, m] = ym.split('-'); return `${MESES[Number(m) - 1]} de ${a}`; };
const nuevoToken = () => generarCodigo() + generarCodigo().slice(3);
const dinero = (n) => 'RD$' + Number(n || 0).toLocaleString('es-DO');
const pagadoDe = async (facturaId) => Number((await db.get(
  'SELECT COALESCE(SUM(monto), 0) AS s FROM pagos WHERE factura_id = ?', [facturaId])).s);

const c = { fichasNuevas: 0, tipoCompletado: 0, convertidas: 0, eliminadasSaldadas: 0, cerradasConPagos: 0, nuevas: 0, cuotasDuplicadas: 0, sinFicha: [] };

for (const b of BALANCES) {
  // 1) Ficha del propietario.
  let prop = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [b.carnet]);
  if (!prop) {
    if (b.balance <= 0 || !b.nombre) { if (b.balance > 0) c.sinFicha.push(b.carnet); continue; }
    const r = await db.run(
      `INSERT INTO propietarios (nombre, carnet, tipo_propiedad, activo, codigo, token_cuenta)
       VALUES (?, ?, ?, 1, ?, ?)`,
      [b.nombre, b.carnet, b.tipo || null, generarCodigo(), nuevoToken()],
    );
    prop = { id: r.lastID };
    c.fichasNuevas++;
  } else if (b.tipo) {
    const r = await db.run("UPDATE propietarios SET tipo_propiedad = ? WHERE id = ? AND (tipo_propiedad IS NULL OR tipo_propiedad = '')", [b.tipo, prop.id]);
    if (r.changes) c.tipoCompletado++;
  }

  // 2) Cuotas de noviembre y diciembre sin pagos: ya van en el balance.
  const cuotas = await db.all(
    `SELECT id FROM facturas WHERE propietario_id = ? AND concepto <> ? AND concepto <> ?
       AND fecha_emision >= '2026-11-01' AND fecha_emision <= '2026-12-31'
       AND (LOWER(concepto) LIKE '%cuota%' OR LOWER(concepto) LIKE '%mantenimiento%')
       AND LOWER(concepto) NOT LIKE '%extraordinaria%' AND LOWER(concepto) NOT LIKE '%balance%'
       AND estado IN ('pendiente', 'vencida')`,
    [prop.id, CONCEPTO_ANTERIOR, CONCEPTO],
  );
  for (const q of cuotas) {
    if (await pagadoDe(q.id) > 0) continue;
    await db.run('DELETE FROM facturas WHERE id = ?', [q.id]);
    c.cuotasDuplicadas++;
  }

  // 3) La deuda: una sola factura de balance al 31-dic.
  if (await db.get('SELECT id FROM facturas WHERE propietario_id = ? AND concepto = ?', [prop.id, CONCEPTO])) continue;
  const anterior = await db.get(
    "SELECT id, monto FROM facturas WHERE propietario_id = ? AND concepto = ? AND estado IN ('pendiente', 'vencida')",
    [prop.id, CONCEPTO_ANTERIOR],
  );
  const ultimoPago = b.ultimo_mes ? ` Último mes pagado según la oficina: ${mesTexto(b.ultimo_mes)}${b.recibo ? ` (recibo ${b.recibo})` : ''}.` : '';
  const nota = (anterior
    ? `Actualizado con el Excel de la oficina. Antes: balance al 31/10/2026 de ${dinero(anterior.monto)}.`
    : 'Excel de la oficina (LISTADO PARA COBRO, 27/12/2026).') + ultimoPago;
  const pagadoAnterior = anterior ? await pagadoDe(anterior.id) : 0;

  if (anterior && pagadoAnterior > 0) {
    // Tenía pagos en el ERP: se cierra por lo pagado y conserva su historial.
    await db.run("UPDATE facturas SET monto = ?, estado = 'pagada', notas = ? WHERE id = ?",
      [pagadoAnterior, `Cerrada por lo pagado (${dinero(pagadoAnterior)}) al pasar al balance al 31/12/2026.`, anterior.id]);
    c.cerradasConPagos++;
  } else if (anterior && b.balance > 0) {
    await db.run("UPDATE facturas SET concepto = ?, monto = ?, fecha_emision = ?, estado = 'vencida', notas = ? WHERE id = ?",
      [CONCEPTO, b.balance, PERIODO_BALANCE, nota, anterior.id]);
    c.convertidas++;
    continue;
  } else if (anterior) {
    await db.run('DELETE FROM facturas WHERE id = ?', [anterior.id]); // ya no debe nada
    c.eliminadasSaldadas++;
    continue;
  }

  if (b.balance > 0) {
    await db.run(
      "INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado, notas) VALUES (?, ?, ?, ?, 'vencida', ?)",
      [prop.id, CONCEPTO, b.balance, PERIODO_BALANCE, nota],
    );
    c.nuevas++;
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, JSON.stringify({ fecha: new Date().toISOString(), ...c }), MARCA]);
const total = BALANCES.reduce((a, b) => a + b.balance, 0);
console.log(`Listo. Balance al ${PERIODO_BALANCE}: ${dinero(total)} en ${BALANCES.filter((b) => b.balance > 0).length} propietarios.`);
console.log(JSON.stringify(c));
process.exit(0);
