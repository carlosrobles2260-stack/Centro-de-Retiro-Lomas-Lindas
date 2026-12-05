// Retira el rol genérico «seguridad»: el vigilante del portón es el Jefe de
// garita. Pasa a «jefe_garita» las cuentas que aún tengan ese rol y renombra la
// cuenta compartida de la garita. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-rol-seguridad-a-jefe-garita.js
import db from './db.js';

const MARCA = 'rol_seguridad_a_jefe_garita_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• rol «seguridad» ya migrado antes. No se hace nada.');
  process.exit(0);
}
const cuentas = await db.all("SELECT id, nombre, email FROM usuarios WHERE rol = 'seguridad'");
for (const u of cuentas) {
  await db.run("UPDATE usuarios SET rol = 'jefe_garita' WHERE id = ?", [u.id]);
  if (u.nombre === 'Guardia de Seguridad') await db.run("UPDATE usuarios SET nombre = 'Garita (cuenta compartida)' WHERE id = ?", [u.id]);
  console.log(`  · ${u.email}: seguridad → jefe_garita`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, `${new Date().toISOString()} · ${cuentas.length} cuenta(s)`]);
console.log(`✓ rol «seguridad» retirado: ${cuentas.length} cuenta(s) pasaron a Jefe de garita`);
process.exit(0);
