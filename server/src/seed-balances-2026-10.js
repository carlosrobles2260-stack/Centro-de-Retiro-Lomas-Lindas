// Pone al día la deuda de cada propietario con el balance al 31 de octubre de
// 2026 (Excel de la oficina, LISTADO_PARA_COBRO.xlsx). Carlos indicó que los
// pagos desde junio se llevaron solo en ese Excel: este balance es el que vale
// y reemplaza al del 31 de mayo (seed-propietarios-morosos.js).
//
// Por propietario (por CARNET):
//   1) Si no existe la ficha, se crea (nombre, cédula, contactos, QR y enlace).
//      Si existe, solo se completa lo vacío: teléfono, correo y tipo de
//      propiedad (solar/edificado). Nunca se pisa lo corregido en la app.
//   2) Deuda: queda UNA factura «Balance pendiente al 31/10/2026».
//      - La factura del balance de mayo sin pagos se convierte en la de octubre
//        (nuevo monto y fecha), con una nota del monto anterior.
//      - Si ya no debe nada (balance 0), la de mayo sin pagos se elimina.
//      - Si la de mayo tenía pagos registrados en el ERP, se cierra por lo
//        pagado (queda «pagada», con su historial) y se crea la de octubre.
//   3) Cuotas que el ERP haya emitido de junio a octubre sin pagos ya están
//      dentro del balance del Excel: se eliminan para no cobrarlas dos veces.
// Sin fecha de vencimiento: no dispara recordatorios ni notificaciones.
// Una sola vez (marca). Uso: docker compose exec -T server node src/seed-balances-2026-10.js
import db, { generarCodigo } from './db.js';
import { BALANCES, PERIODO_BALANCE } from './datos-balances-2026-10.js';

const MARCA = 'balances_2026_10_cargados';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• balances al 31-oct-2026 ya cargados antes. No se hace nada.');
  process.exit(0);
}

const CONCEPTO_MAYO = 'Balance pendiente al 31/05/2026';
const CONCEPTO = `Balance pendiente al ${PERIODO_BALANCE.split('-').reverse().join('/')}`;
const nuevoToken = () => generarCodigo() + generarCodigo().slice(3);
const dinero = (n) => 'RD$' + Number(n || 0).toLocaleString('es-DO');
const pagadoDe = async (facturaId) => Number((await db.get(
  'SELECT COALESCE(SUM(monto), 0) AS s FROM pagos WHERE factura_id = ?', [facturaId])).s);

const c = { fichasNuevas: 0, datosCompletados: 0, convertidas: 0, eliminadasSaldadas: 0, cerradasConPagos: 0, nuevas: 0, cuotasDuplicadas: 0 };

for (const b of BALANCES) {
  // 1) Ficha del propietario.
  let prop = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [b.carnet]);
  if (!prop) {
    if (b.balance <= 0 && !b.nombre) continue; // nada que registrar
    const r = await db.run(
      `INSERT INTO propietarios (nombre, carnet, documento, tipo_documento, telefono, email, tipo_propiedad, activo, codigo, token_cuenta)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [b.nombre || `Carnet ${b.carnet}`, b.carnet, b.cedula || null, b.cedula ? 'cedula' : null,
        b.telefono || null, b.email || null, b.tipo || null, generarCodigo(), nuevoToken()],
    );
    prop = { id: r.lastID };
    c.fichasNuevas++;
  } else {
    const vacio = (col) => `(${col} IS NULL OR ${col} = '')`;
    const sets = []; const vals = [];
    if (b.telefono) { sets.push(`telefono = CASE WHEN ${vacio('telefono')} THEN ? ELSE telefono END`); vals.push(b.telefono); }
    if (b.email) { sets.push(`email = CASE WHEN ${vacio('email')} THEN ? ELSE email END`); vals.push(b.email); }
    if (b.tipo) { sets.push(`tipo_propiedad = CASE WHEN ${vacio('tipo_propiedad')} THEN ? ELSE tipo_propiedad END`); vals.push(b.tipo); }
    if (sets.length) {
      const r = await db.run(`UPDATE propietarios SET ${sets.join(', ')} WHERE id = ?`, [...vals, prop.id]);
      if (r.changes) c.datosCompletados++;
    }
  }

  // 3) Cuotas emitidas en el ERP de junio a octubre, sin pagos: ya van en el balance.
  const cuotas = await db.all(
    `SELECT id FROM facturas WHERE propietario_id = ? AND concepto <> ? AND concepto <> ?
       AND fecha_emision >= '2026-06-01' AND fecha_emision <= '2026-10-31'
       AND LOWER(concepto) LIKE '%cuota%' AND LOWER(concepto) NOT LIKE '%extraordinaria%'
       AND estado IN ('pendiente', 'vencida')`,
    [prop.id, CONCEPTO_MAYO, CONCEPTO],
  );
  for (const q of cuotas) {
    if (await pagadoDe(q.id) > 0) continue;
    await db.run('DELETE FROM facturas WHERE id = ?', [q.id]);
    c.cuotasDuplicadas++;
  }

  // 2) La deuda: una sola factura de balance al 31-oct.
  if (await db.get('SELECT id FROM facturas WHERE propietario_id = ? AND concepto = ?', [prop.id, CONCEPTO])) continue;
  const mayo = await db.get('SELECT id, monto FROM facturas WHERE propietario_id = ? AND concepto = ?', [prop.id, CONCEPTO_MAYO]);
  const nota = mayo ? `Actualizado con el Excel de la oficina. Antes: balance al 31/05/2026 de ${dinero(mayo.monto)}.` : 'Excel de la oficina (LISTADO PARA COBRO).';
  const pagadoMayo = mayo ? await pagadoDe(mayo.id) : 0;

  if (mayo && pagadoMayo > 0) {
    // Tenía pagos en el ERP: se cierra por lo pagado y conserva su historial.
    await db.run("UPDATE facturas SET monto = ?, estado = 'pagada', notas = ? WHERE id = ?",
      [pagadoMayo, `Cerrada por lo pagado (${dinero(pagadoMayo)}) al pasar al balance al 31/10/2026.`, mayo.id]);
    c.cerradasConPagos++;
  } else if (mayo && b.balance > 0) {
    await db.run("UPDATE facturas SET concepto = ?, monto = ?, fecha_emision = ?, estado = 'vencida', notas = ? WHERE id = ?",
      [CONCEPTO, b.balance, PERIODO_BALANCE, nota, mayo.id]);
    c.convertidas++;
    continue;
  } else if (mayo) {
    await db.run('DELETE FROM facturas WHERE id = ?', [mayo.id]); // ya no debe nada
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
