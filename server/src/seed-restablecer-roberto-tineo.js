// Restablece la contraseña temporal del portal de Roberto Tineo Marte
// (carnet 113, rtineo@asistenciart.com), a pedido de la administración, para
// entregarle una tarjeta nueva. La clave de la tarjeta anterior deja de servir.
//
// SEGURO:
//   - Solo cambia la clave si la cuenta SIGUE con la temporal anterior: si él
//     ya creó su propia contraseña, no se toca.
//   - Solo actúa sobre su cuenta de propietario (nunca una cuenta admin).
//   - Guarda solo el hash (la clave legible se entrega en persona) y le pide
//     crear la suya al entrar.
//   - Un solo uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-restablecer-roberto-tineo.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'acceso_roberto_tineo_restablecido_2026_12';
const EMAIL = 'rtineo@asistenciart.com';
// Hash de la clave temporal anterior (la de la primera tarjeta).
const HASH_ANTERIOR = '$2a$10$oZY0uYC6t9Y6qmXEnHfxUOFufEBPgRDltB94xQhz2lGckCqNeh76m';
// Hash de la clave temporal nueva (irreversible; la clave se entrega aparte).
const HASH_NUEVO = '$2a$10$L2dxmq0UWwXw1Y4v4vi2wetUxvfIj17BlQ4iiqPwrRGO6qLoZ2F.2';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• acceso de Roberto Tineo ya restablecido antes. No se hace nada.'); process.exit(0); }

const cuenta = await db.get("SELECT id, password, rol FROM usuarios WHERE LOWER(email) = ? AND rol = 'propietario'", [EMAIL]);
if (!cuenta) {
  console.log('⚠ No se encontró la cuenta de propietario de', EMAIL, '- no se hace nada.');
} else if (cuenta.password !== HASH_ANTERIOR) {
  console.log('• Roberto Tineo ya cambió su contraseña: no se restablece.');
} else {
  await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 1, activo = 1 WHERE id = ?', [HASH_NUEVO, cuenta.id]);
  olvidarUsuario(cuenta.id);
  console.log('↻ contraseña temporal de Roberto Tineo restablecida');
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
