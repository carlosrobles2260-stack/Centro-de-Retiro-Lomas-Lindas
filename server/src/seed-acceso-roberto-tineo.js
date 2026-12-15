// Crea el acceso al portal de PROPIETARIO de Roberto Tineo Marte (carnet 113),
// con el correo que pidió la administración.
//   - Se enlaza a su ficha de propietario existente (carnet 113).
//   - Contraseña temporal guardada solo como hash (la clave legible se entrega
//     en persona) y cambio obligatorio al entrar por primera vez.
//
// SEGURO: no toca una cuenta admin ni una cuenta de otra persona con ese
// correo. Un solo uso (marca en configuracion), para no pisar su contraseña
// cuando ya la haya cambiado.
// Uso: docker compose exec -T server node src/seed-acceso-roberto-tineo.js
import db from './db.js';

const MARCA = 'acceso_roberto_tineo_2026_12';
const EMAIL = 'rtineo@asistenciart.com';
const CARNET = '113';
// Hash bcrypt de la clave temporal (irreversible; la clave se entrega aparte).
const HASH = '$2a$10$oZY0uYC6t9Y6qmXEnHfxUOFufEBPgRDltB94xQhz2lGckCqNeh76m';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• acceso de Roberto Tineo ya creado antes. No se hace nada.'); process.exit(0); }

const prop = await db.get("SELECT id, nombre FROM propietarios WHERE carnet = ? AND LOWER(nombre) LIKE '%tineo%'", [CARNET]);
if (!prop) { console.log('⚠ No se encontró la ficha de Roberto Tineo (carnet 113). No se crea el acceso.'); process.exit(0); }

const porCorreo = await db.get('SELECT id, rol, propietario_id FROM usuarios WHERE LOWER(email) = ?', [EMAIL]);
if (porCorreo && (porCorreo.rol !== 'propietario' || (porCorreo.propietario_id && Number(porCorreo.propietario_id) !== Number(prop.id)))) {
  console.log('⚠ El correo ya pertenece a otra cuenta; no se modifica:', EMAIL);
  process.exit(0);
}
const suya = porCorreo || await db.get("SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' LIMIT 1", [prop.id]);

if (suya) {
  await db.run(
    "UPDATE usuarios SET nombre = ?, email = ?, password = ?, rol = 'propietario', propietario_id = ?, debe_cambiar = 1, activo = 1 WHERE id = ?",
    [prop.nombre, EMAIL, HASH, prop.id, suya.id],
  );
  console.log('↻ acceso de propietario actualizado para', EMAIL);
} else {
  await db.run(
    "INSERT INTO usuarios (nombre, email, password, rol, propietario_id, debe_cambiar, activo) VALUES (?, ?, ?, 'propietario', ?, 1, 1)",
    [prop.nombre, EMAIL, HASH, prop.id],
  );
  console.log('✓ acceso de propietario creado para', EMAIL, '(' + prop.nombre + ')');
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
