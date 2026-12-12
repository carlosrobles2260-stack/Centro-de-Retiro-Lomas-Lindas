// Restablecimiento de un solo uso de la contraseña del ADMINISTRADOR (2do).
// Deja una contraseña TEMPORAL y obliga a crear una nueva al iniciar sesión
// (debe_cambiar = 1). La clave NO se guarda en texto: se aplica su HASH bcrypt.
//
// A diferencia del primero, este SOLO toca las cuentas con rol 'admin' (no el
// acceso de propietario del dueño). Se ejecuta UNA SOLA VEZ (por MARCA): tras
// aplicarse, deja una marca en `configuracion` y los despliegues siguientes lo
// omiten, para NO pisar la contraseña que el administrador defina.
//
// La clave temporal se entrega al administrador por otro medio (no va en el código).
// Opcional: si se define ADMIN_RESET_PASSWORD en el entorno, se usa esa.
//
// Uso: docker compose exec -T server node src/restablecer-admin-2.js
import db from './db.js';
import bcrypt from 'bcryptjs';

const MARCA = 'reset_admin_2026_11_30';

// Hash bcrypt de la clave temporal (irreversible; no filtra la clave).
const HASH_EMBEBIDO = '$2a$10$3RNhtrhZKp1Y3lWNW/ZmU..HrWe7CXRTKkkjUNI1K7dtK9um8d.yi';

const envPass = String(process.env.ADMIN_RESET_PASSWORD || '').trim();
const hash = envPass.length >= 6 ? bcrypt.hashSync(envPass, 10) : HASH_EMBEBIDO;

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) {
  console.log('• Restablecimiento (2) ya aplicado antes. No se hace nada.');
  process.exit(0);
}

const admins = await db.all("SELECT id, email FROM usuarios WHERE rol = 'admin'");
if (admins.length === 0) {
  console.log('⚠ No se encontró ninguna cuenta de administrador para restablecer.');
  process.exit(0); // no marca como hecho: reintenta si la cuenta aparece luego
}

for (const u of admins) {
  await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 1, activo = 1 WHERE id = ?', [hash, u.id]);
  console.log('✓ contraseña temporal aplicada a:', u.email);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);

console.log('\nListo. El administrador debe crear su propia contraseña al iniciar sesión.');
process.exit(0);
