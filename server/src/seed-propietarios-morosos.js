// RETIRADO (5-dic-2026): ya no corre en cada despliegue. El balance al 31 de
// mayo lo reemplazó el balance al 31 de octubre (seed-balances-2026-10.js); si
// volviera a correr, crearía otra vez las facturas de mayo.
//
// Importa el padrón real de propietarios morosos (archivos del contador) con su
// balance al 31 de mayo de 2026:
//   1) Crea/actualiza la ficha del propietario (por CARNET), con su nombre y si
//      es localizable (aparece en la lista de contactables).
//   2) Registra el balance adeudado como UNA factura 'vencida' por propietario,
//      con concepto fijo, para que se vea en Cuentas por cobrar / Estado de cuenta.
//
// Es IDEMPOTENTE y NO PISA lo que la oficina haga en la app:
//   - El propietario se identifica por carnet: si no existe, se crea; si ya
//     existe, solo se completa el nombre si está vacío (no cambia «activo» ni
//     «localizable»).
//   - La factura del balance (concepto único por período) se crea solo si falta.
//     Si ya existe NO se toca: su monto y su estado los manejan los pagos.
//   - Reparación: las facturas de este balance que ya tienen pagos por el total
//     y quedaron como pendientes/vencidas (una versión anterior de este seed las
//     reponía en cada despliegue) vuelven a quedar «pagada».
//
// Uso: docker compose exec server node src/seed-propietarios-morosos.js
import db, { generarCodigo } from './db.js';
import { MOROSOS, PERIODO_BALANCE } from './datos-morosos-2026-05.js';

const nuevoToken = () => generarCodigo() + generarCodigo().slice(3);
// dd de mm de aaaa -> texto para el concepto de la factura.
const CONCEPTO = `Balance pendiente al ${PERIODO_BALANCE.split('-').reverse().join('/')}`;

let creados = 0, actualizados = 0, facturasNuevas = 0, facturasActualizadas = 0;

for (const m of MOROSOS) {
  const carnet = String(m.carnet);
  let prop = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [carnet]);

  if (prop) {
    // Solo completa el nombre si la ficha no lo tiene (no pisa la app).
    await db.run("UPDATE propietarios SET nombre = ? WHERE id = ? AND (nombre IS NULL OR nombre = '')", [m.nombre, prop.id]);
    actualizados++;
  } else {
    const r = await db.run(
      `INSERT INTO propietarios (nombre, carnet, localizable, activo, codigo, token_cuenta)
       VALUES (?, ?, ?, 1, ?, ?)`,
      [m.nombre, carnet, m.localizable, generarCodigo(), nuevoToken()],
    );
    prop = { id: r.lastID };
    creados++;
  }

  // Factura del balance (una sola por propietario y período).
  const fac = await db.get(
    'SELECT id FROM facturas WHERE propietario_id = ? AND concepto = ?',
    [prop.id, CONCEPTO],
  );
  if (fac) {
    facturasActualizadas++; // ya existe: no se toca (monto y estado los manejan los pagos)
  } else {
    await db.run(
      `INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado)
       VALUES (?, ?, ?, ?, 'vencida')`,
      [prop.id, CONCEPTO, m.balance, PERIODO_BALANCE],
    );
    facturasNuevas++;
  }
}

// Reparación: facturas de este balance pagadas por completo que quedaron abiertas.
const reparar = await db.all(
  `SELECT f.id FROM facturas f
    WHERE f.concepto = ? AND f.estado IN ('pendiente', 'vencida')
      AND COALESCE((SELECT SUM(p.monto) FROM pagos p WHERE p.factura_id = f.id), 0) >= f.monto - 0.001`,
  [CONCEPTO],
);
for (const f of reparar) await db.run("UPDATE facturas SET estado = 'pagada' WHERE id = ?", [f.id]);
if (reparar.length) console.log(`✓ facturas de balance ya pagadas que se habían reabierto: ${reparar.length} (vuelven a «pagada»)`);

const total = MOROSOS.reduce((a, b) => a + b.balance, 0);
const noLoc = MOROSOS.filter((m) => !m.localizable).length;
console.log(`\nListo. Propietarios: ${creados} nuevos, ${actualizados} ya existían (solo se completó lo vacío).`);
console.log(`Facturas de balance: ${facturasNuevas} nuevas, ${facturasActualizadas} ya existían (sin cambios).`);
console.log(`Total adeudado: RD$${total.toLocaleString('es-DO')} · no localizables: ${noLoc}.`);
process.exit(0);
