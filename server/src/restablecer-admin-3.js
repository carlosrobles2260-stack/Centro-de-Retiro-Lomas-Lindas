// Restablecimiento de un solo uso (3.º) de la contraseña del ADMINISTRADOR
// principal (admin@lomaslindas.com), a pedido del dueño, que ya no tenía la
// clave. Deja una contraseña TEMPORAL y obliga a crear una nueva al entrar.
//
// SEGURO:
//   - Solo toca la cuenta admin@lomaslindas.com con rol 'admin' (no las demás
//     cuentas de administrador ni ninguna otra).
//   - La clave NO está en el código: solo su hash bcrypt (irreversible). La
//     clave legible se entrega al dueño por otro medio.
//   - Un solo uso (marca en configuracion): los despliegues siguientes lo
//     omiten, para no pisar la contraseña que el administrador cree.
//
// Uso: docker compose exec -T server node src/restablecer-admin-3.js
import db from './db.js';

const MARCA = 'reset_admin_2026_12_03';
const EMAIL = 'admin@lomaslindas.com';
const HASH = '$2a$10$62SKrTMRtK.5EGFUQt1BFeHpY4TiJmzBjwkV/2S1qPv9AyFSYf/pK';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• Restablecimiento (3) ya aplicado antes. No se hace nada.'); process.exit(0); }

const cuenta = await db.get("SELECT id FROM usuarios WHERE LOWER(email) = ? AND rol = 'admin'", [EMAIL]);
if (!cuenta) {
  console.log('⚠ No se encontró la cuenta de administrador', EMAIL, '- no se hace nada.');
  process.exit(0); // no marca: reintenta si la cuenta aparece luego
}

await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 1, activo = 1 WHERE id = ?', [HASH, cuenta.id]);
console.log('✓ contraseña temporal aplicada a:', EMAIL);

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
