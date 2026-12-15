// Desactiva las cuentas de PRÁCTICA que nadie llegó a usar.
//
// El curso público «Administrativas / Directiva» mostraba las cuentas de
// práctica de la Directiva con su contraseña común. Las cuentas que todavía
// tienen esa contraseña de ejemplo (nadie entró a crear la suya) se desactivan
// para que nadie pueda entrar con ella. Las que algún miembro ya cambió se
// dejan como están. Se pueden reactivar desde Usuarios.
//
// Corre UNA sola vez (marca en configuracion), así no vuelve a desactivar una
// cuenta que la oficina reactive a propósito.
// Uso: docker compose exec server node src/seed-desactivar-practica.js
import db from './db.js';
import bcrypt from 'bcryptjs';

const MARCA = 'practica_sin_usar_desactivada_2026_12';
// Mismas contraseñas de ejemplo (y variables de entorno) que usan los seeds.
const PASS_DIRECTIVA = process.env.DIRECTIVA_PASSWORD || 'Directiva2026';
const PASS_PRACTICA = process.env.PRACTICA_PASSWORD || 'Propietario2026';

const CARGOS = ['presidencia', 'vicepresidencia', 'secretaria', 'tesoreria', 'vocal1', 'vocal2', 'vocal3'];
const CUENTAS = [
  ...CARGOS.map((c) => ({ email: `${c}@lomaslindas.com`, password: PASS_DIRECTIVA })),
  ...CARGOS.map((c) => ({ email: `prop.${c}@lomaslindas.com`, password: PASS_PRACTICA })),
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• cuentas de práctica ya revisadas antes. No se hace nada.'); process.exit(0); }

let desactivadas = 0;
for (const c of CUENTAS) {
  const u = await db.get('SELECT id, password, activo FROM usuarios WHERE email = ?', [c.email]);
  if (!u) continue;
  if (!Number(u.activo)) { console.log('• ya estaba inactiva:', c.email); continue; }
  if (!u.password || !bcrypt.compareSync(c.password, u.password)) {
    console.log('• en uso (ya cambió su contraseña), se deja activa:', c.email);
    continue;
  }
  await db.run('UPDATE usuarios SET activo = 0 WHERE id = ?', [u.id]);
  console.log('✓ desactivada (seguía con la contraseña de ejemplo):', c.email);
  desactivadas++;
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log(`\nListo. Cuentas de práctica desactivadas: ${desactivadas}.`);
process.exit(0);
