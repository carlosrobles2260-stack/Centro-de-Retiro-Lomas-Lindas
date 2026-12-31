// Historial de cuotas pagadas 2025, 2026 y lo adelantado de 2027, para que
// cada propietario lo vea en su portal («Historial de cuotas») y la oficina en
// su estado de cuenta. Fuente: CONTROL_DE_PAGO.xls de la oficina (5-dic-2026).
// Carlos pidió 2025 y 2026.
//
// Por cada mes pagado: una cuota «Cuota de mantenimiento · <Mes> <año>» por lo
// pagado, ya «pagada», con su pago (fecha y número de recibo del Excel).
// - No cambia la deuda: el saldo sigue siendo el balance al 31/10/2026.
// - Si el ERP tenía abierta una cuota de ese mismo mes sin pagos (p. ej. con
//   «Generar mensuales»), se elimina: el Excel dice que ese mes ya se pagó.
// - Si el carnet no tiene ficha, se omite (se cuenta en el resumen).
// Sin notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-pagos-2025-2027.js
import db, { SQL } from './db.js';
import { PAGOS } from './datos-pagos-2025-2027.js';

const MARCA = 'pagos_2025_2027_cargados';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• historial de pagos 2025-2027 ya cargado antes. No se hace nada.');
  process.exit(0);
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const c = { cuotas: 0, yaEstaban: 0, sinFicha: 0, abiertasDelMismoMes: 0, fechasNoLegibles: 0 };

for (const [carnet, pagos] of Object.entries(PAGOS)) {
  const prop = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [carnet]);
  if (!prop) { c.sinFicha++; continue; }
  for (const [anio, mes, monto, recibo, fecha] of pagos) {
    const mm = String(mes).padStart(2, '0');
    const inicioMes = `${anio}-${mm}-01`;
    const concepto = `Cuota de mantenimiento · ${MESES[mes - 1]} ${anio}`;
    if (await db.get('SELECT id FROM facturas WHERE propietario_id = ? AND concepto = ?', [prop.id, concepto])) { c.yaEstaban++; continue; }

    // Cuota abierta del mismo mes emitida en el ERP y sin pagos: ya está pagada en el Excel.
    const abiertas = await db.all(
      `SELECT f.id FROM facturas f WHERE f.propietario_id = ? AND ${SQL.anioMes('f.fecha_emision')} = ?
         AND f.estado IN ('pendiente', 'vencida') AND LOWER(f.concepto) LIKE '%cuota%'
         AND LOWER(f.concepto) NOT LIKE '%extraordinaria%'
         AND NOT EXISTS (SELECT 1 FROM pagos p WHERE p.factura_id = f.id)`,
      [prop.id, `${anio}-${mm}`],
    );
    for (const a of abiertas) { await db.run('DELETE FROM facturas WHERE id = ?', [a.id]); c.abiertasDelMismoMes++; }

    if (!fecha) c.fechasNoLegibles++;
    const nota = 'Pagado según el CONTROL DE PAGO de la oficina.' + (fecha ? '' : ' La fecha del pago no se pudo leer en el Excel.');
    const f = await db.run(
      "INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado, notas) VALUES (?, ?, ?, ?, 'pagada', ?)",
      [prop.id, concepto, monto, inicioMes, nota],
    );
    await db.run('INSERT INTO pagos (factura_id, monto, fecha, metodo, referencia) VALUES (?, ?, ?, NULL, ?)',
      [f.lastID, monto, fecha || inicioMes, recibo ? `Recibo N.º ${recibo}` : null]);
    c.cuotas++;
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, JSON.stringify({ fecha: new Date().toISOString(), ...c }), MARCA]);
console.log('Listo. Historial de pagos 2025-2027:', JSON.stringify(c));
process.exit(0);
