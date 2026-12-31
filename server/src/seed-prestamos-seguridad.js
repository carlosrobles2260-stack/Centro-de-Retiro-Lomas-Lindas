// Préstamos de Teodoro de los Santos, Bruno Mejía de los Santos y Elisandro
// Reynoso de Jesús: en la quincena del 30-nov-2026 se les descontaron
// RD$1,000 (neto 6,997.65 en vez de 7,997.65). Se registran como préstamo con
// cuota de 1,000 por quincena, con ese descuento ya cobrado y un saldo
// pendiente provisional de 1,000. La oficina debe ajustar el monto total real
// en «Préstamos a empleados». Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-prestamos-seguridad.js
import db from './db.js';

const MARCA = 'prestamos_seguridad_2026_11';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• préstamos del personal de seguridad ya registrados antes. No se hace nada.');
  process.exit(0);
}
const PERSONAS = ['Teodoro de los Santos', 'Bruno Mejía de los Santos', 'Elisandro Reynoso de Jesús'];
const MOTIVO = 'Descuento de RD$1,000 por quincena visto en la nómina del 30-nov-2026. MONTO TOTAL POR CONFIRMAR con la oficina (registrado con 1,000 de saldo pendiente).';
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const empleados = await db.all('SELECT id, nombre FROM empleados');
for (const nombre of PERSONAS) {
  const e = empleados.find((x) => norm(x.nombre) === norm(nombre));
  if (!e) { console.log(`⚠ no se encontró la ficha de ${nombre}`); continue; }
  if (await db.get("SELECT id FROM prestamos_empleado WHERE empleado_id = ? AND estado = 'activo'", [e.id])) {
    console.log(`• ${nombre} ya tiene un préstamo activo: no se agrega otro.`); continue;
  }
  const info = await db.run(
    "INSERT INTO prestamos_empleado (empleado_id, monto, cuota, periodicidad, fecha, motivo, estado) VALUES (?, 2000, 1000, 'quincenal', '2026-11-30', ?, 'activo')",
    [e.id, MOTIVO]
  );
  await db.run(
    "INSERT INTO descuentos_nomina (prestamo_id, empleado_id, monto, fecha, periodo, nota) VALUES (?, ?, 1000, '2026-11-30', 'Quincena 30-11-2026', 'Descontado en la nómina del 30-nov-2026 (registro inicial)')",
    [info.lastID, e.id]
  );
  console.log(`✓ ${nombre}: préstamo con cuota 1,000/quincena; 1,000 ya descontado; saldo 1,000`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
