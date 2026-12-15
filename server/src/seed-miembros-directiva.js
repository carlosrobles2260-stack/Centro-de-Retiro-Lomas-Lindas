// Marca «Miembro de la Directiva» en las cuentas PERSONALES de propietario de
// los miembros que ya tienen cuenta (Carlos, 6-dic-2026: «que lo vean los
// miembros de la directiva en sus usuarios de propietarios»). Con la marca
// ven en su portal, p. ej., los proveedores «en evaluación».
//
// La cuenta se reconoce por el carnet de su ficha Y por el nombre; si no
// coincide, no se marca nada. Gustavo Ortiz, Alejandro Meneses y Orlando Núñez
// todavía no tienen cuenta personal ligada: la oficina los marca en «Usuarios»
// cuando la tengan. Una sola vez (marca): después lo maneja la oficina.
// No envía avisos.
import db from './db.js';

const MARCA = 'miembros_directiva_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• miembros de la Directiva ya marcados antes. No se hace nada.');
  process.exit(0);
}
const LISTA = [
  { quien: 'Carlos Robles', carnet: '265', nombre: '%robles%' },
  { quien: 'María Isabel Núñez', carnet: '44', nombre: '%isabel%' },
  { quien: 'Joel Lantigua', carnet: '289', nombre: '%lantigua%' },
  { quien: 'Francisco Abreu', carnet: '246', nombre: '%abreu%' },
  { quien: 'Ernesto Jansen', carnet: '498', nombre: '%jansen%' },
];
for (const m of LISTA) {
  const cuentas = await db.all(
    `SELECT u.id FROM usuarios u JOIN propietarios p ON p.id = u.propietario_id
      WHERE u.cargo_directiva IS NULL AND u.rol = 'propietario' AND p.carnet = ? AND LOWER(u.nombre) LIKE ?`,
    [m.carnet, m.nombre],
  );
  if (!cuentas.length) { console.log(`⚠ ${m.quien}: no se encontró su cuenta personal (carnet ${m.carnet}). Marcarla en «Usuarios».`); continue; }
  for (const c of cuentas) await db.run('UPDATE usuarios SET miembro_directiva = 1 WHERE id = ?', [c.id]);
  console.log(`✓ ${m.quien}: marcado como miembro de la Directiva`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
