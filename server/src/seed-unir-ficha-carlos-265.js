// Une el acceso de propietario de Carlos Robles a su ficha real (carnet 265).
//
// Qué pasó: seed-acceso-carlos.js (3-nov-2026) buscaba la ficha por el nombre
// exacto «Carlos Robles»; la del carnet 265 se llama «Carlos A. Robles Diaz»,
// así que creó una ficha nueva SIN carnet y le unió el acceso. Por eso en su
// portal no se veía nada de su carnet (estado de cuenta, historial…).
// Carlos pidió unirla (5-dic-2026).
//
// Qué hace (solo si existen las dos fichas y son distintas):
//   1) Pasa a la ficha del carnet 265 todo lo que colgaba de la duplicada, en
//      TODAS las tablas con «propietario_id» (usuarios, invitados, familia,
//      empleados, vehículos, incidentes…). Si una fila no se puede pasar (p. ej.
//      ya votó con las dos fichas en la misma elección) se deja y se avisa.
//   2) Completa en la del 265 los datos que tenga vacíos con los de la
//      duplicada (nunca pisa lo que ya tiene).
//   3) Desactiva la duplicada y la marca en el nombre.
// Sin notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-unir-ficha-carlos-265.js
import db, { client } from './db.js';

const MARCA = 'unir_ficha_carlos_265';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• ficha de Carlos ya unida antes. No se hace nada.');
  process.exit(0);
}
const marcar = (detalle) => db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, JSON.stringify({ fecha: new Date().toISOString(), ...detalle }), MARCA]);

const real = await db.get("SELECT * FROM propietarios WHERE carnet = '265'");
// Todas las fichas «Carlos Robles» sin carnet (normalmente una sola).
const duplicadas = real ? (await db.all("SELECT * FROM propietarios WHERE nombre = 'Carlos Robles' AND (carnet IS NULL OR carnet = '') ORDER BY id"))
  .filter((d) => d.id !== real.id) : [];
if (!real || !duplicadas.length) {
  console.log('• no hay ficha duplicada de Carlos que unir (real:', !!real, '· duplicadas:', duplicadas.length, ').');
  await marcar({ hecho: false });
  process.exit(0);
}

// Tablas con columna propietario_id (menos la propia tabla de propietarios).
const tablas = client === 'postgres'
  ? (await db.all("SELECT table_name AS t FROM information_schema.columns WHERE column_name = 'propietario_id' AND table_schema = current_schema()")).map((r) => r.t)
  : (await Promise.all((await db.all("SELECT name FROM sqlite_master WHERE type = 'table'")).map(async ({ name }) =>
    ((await db.all(`PRAGMA table_info(${name})`)).some((c) => c.name === 'propietario_id') ? name : null)))).filter(Boolean);

const movidas = {}; const sinMover = {}; const completados = [];
const CAMPOS = ['propiedad', 'tipo_propiedad', 'documento', 'telefono', 'movil', 'email', 'direccion', 'fotos_propiedad',
  'fecha_nacimiento', 'nacionalidad', 'pais_residencia', 'nic_edesur'];
for (const dup of duplicadas) {
  for (const t of tablas.filter((x) => x !== 'propietarios')) {
    const filas = await db.all(`SELECT id FROM ${t} WHERE propietario_id = ?`, [dup.id]).catch(() => null);
    if (filas === null) { // tabla sin «id»: en bloque
      try { const r = await db.run(`UPDATE ${t} SET propietario_id = ? WHERE propietario_id = ?`, [real.id, dup.id]); if (r.changes) movidas[t] = r.changes; } catch { sinMover[t] = 'todas'; }
      continue;
    }
    for (const f of filas) {
      try {
        await db.run(`UPDATE ${t} SET propietario_id = ? WHERE id = ?`, [real.id, f.id]);
        movidas[t] = (movidas[t] || 0) + 1;
      } catch { sinMover[t] = (sinMover[t] || 0) + 1; }
    }
  }

  // Completa lo vacío de la ficha real con lo de la duplicada.
  for (const c of CAMPOS) {
    if (!(c in dup) || dup[c] == null || dup[c] === '') continue;
    const r = await db.run(`UPDATE propietarios SET ${c} = ? WHERE id = ? AND (${c} IS NULL OR ${c} = '')`, [dup[c], real.id]);
    if (r.changes) completados.push(c);
  }

  await db.run("UPDATE propietarios SET activo = 0, nombre = ? WHERE id = ?", ['Carlos Robles (duplicada: usar carnet 265)', dup.id]);
}

const detalle = { hecho: true, real: real.id, duplicadas: duplicadas.map((d) => d.id), movidas, sinMover, completados };
await marcar(detalle);
console.log('✓ ficha de Carlos unida al carnet 265:', JSON.stringify(detalle));
process.exit(0);
