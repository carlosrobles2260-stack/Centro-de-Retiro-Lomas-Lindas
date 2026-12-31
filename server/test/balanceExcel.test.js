// Importar el balance desde el Excel de la oficina. Se corre con:  cd server && npm test
// Base SQLite temporal y nueva: no toca datos reales.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'balance-excel-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { revisarEntrada, importarBalance } = await import('../src/balanceExcel.js');

after(() => rmSync(carpeta, { recursive: true, force: true }));

const prop = async (carnet, tipo = 'edificado') => (await db.run(
  "INSERT INTO propietarios (nombre, carnet, tipo_propiedad, activo, codigo) VALUES (?, ?, ?, 1, ?)", [`Ficticio ${carnet}`, carnet, tipo, `F${carnet}`])).lastID;
const fac = async (pid, concepto, monto, fecha) => (await db.run(
  "INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado) VALUES (?, ?, ?, ?, 'vencida')", [pid, concepto, monto, fecha])).lastID;
const abiertas = (pid) => db.all("SELECT concepto, monto, estado FROM facturas WHERE propietario_id = ? AND estado IN ('pendiente','vencida') ORDER BY id", [pid]);

test('revisa la entrada: fecha obligatoria, filas válidas, carnets repetidos', () => {
  assert.match(revisarEntrada({ filas: [{ carnet: '1', balance: 0 }] }).error, /fecha del balance/);
  assert.match(revisarEntrada({ fecha: '2026-12-31', filas: [] }).error, /CARNET y BALANCE/);
  const r = revisarEntrada({ fecha: '2026-12-31', filas: [{ carnet: '1', balance: 100 }, { carnet: '1', balance: 5 }, { carnet: 'x', balance: 1 }, { carnet: '2', balance: '.' }] });
  assert.deepEqual(r.filas.map((f) => [f.carnet, f.balance]), [['1', 100]]);
});

test('vista previa no cambia nada; al aplicar deja una sola deuda con el monto del Excel', async () => {
  const igual = await prop('1');
  await fac(igual, 'Balance pendiente al 31/12/2026', 5000, '2026-12-31');
  const pago = await prop('2');
  await fac(pago, 'Balance pendiente al 31/12/2026', 7500, '2026-12-31');
  const baja = await prop('3');
  const conAbono = await fac(baja, 'Balance pendiente al 31/12/2026', 10000, '2026-12-31');
  await db.run("INSERT INTO pagos (factura_id, monto, fecha) VALUES (?, 2500, '2026-12-29')", [conAbono]);
  await fac(baja, 'Cuota de mantenimiento · Enero 2027', 2500, '2027-01-01'); // después de la fecha: no se toca
  await fac(baja, 'Cuota extraordinaria', 5000, '2026-12-01'); // extraordinaria: no se toca
  const tipo = await prop('4', null);
  const filas = [
    { carnet: '1', balance: 5000, tipo: 'edificado' },
    { carnet: '2', balance: 0, tipo: 'edificado', ultimo_mes: '2026-12', recibo: '7001' },
    { carnet: '3', balance: 4000, tipo: 'edificado', ultimo_mes: '2026-06' },
    { carnet: '4', balance: 1400, tipo: 'solar' },
    { carnet: '99', balance: 700 }, // sin ficha
  ];

  const previa = await importarBalance({ fecha: '2026-12-31', filas });
  assert.equal(previa.iguales, 1);
  assert.deepEqual(previa.cambios.map((c) => c.carnet), ['2', '3', '4']);
  assert.deepEqual(previa.sin_ficha, ['99']);
  assert.deepEqual(previa.tipos.map((t) => t.carnet), ['4']);
  assert.equal((await abiertas(pago)).length, 1, 'la vista previa no cambia nada');

  await importarBalance({ fecha: '2026-12-31', filas, aplicar: true, usuario: { id: 1, nombre: 'Oficina Ficticia' } });
  assert.deepEqual(await abiertas(igual), [{ concepto: 'Balance pendiente al 31/12/2026', monto: 5000, estado: 'vencida' }]);
  assert.deepEqual(await abiertas(pago), [], 'pagó todo: queda sin deuda');
  const b = await abiertas(baja);
  assert.deepEqual(b.map((x) => [x.concepto, x.monto]), [
    ['Cuota de mantenimiento · Enero 2027', 2500],
    ['Cuota extraordinaria', 5000],
    ['Balance pendiente al 31/12/2026', 4000],
  ]);
  const cerrada = await db.get('SELECT estado, monto FROM facturas WHERE id = ?', [conAbono]);
  assert.deepEqual([cerrada.estado, cerrada.monto], ['pagada', 2500], 'la factura con abono se cierra por lo pagado');
  assert.equal((await db.get('SELECT tipo_propiedad FROM propietarios WHERE id = ?', [tipo])).tipo_propiedad, 'solar');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM importaciones_balance')).n, 1);

  // Importar el mismo Excel otra vez no cambia nada.
  const otra = await importarBalance({ fecha: '2026-12-31', filas, aplicar: true });
  assert.equal(otra.cambios.length, 0);
  assert.equal(otra.tipos.length, 0);
});
