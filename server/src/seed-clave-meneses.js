// Tarjeta de acceso de Alejandro Meneses (Vocal). No dio correo, así que no
// tiene cuenta personal: entra con la cuenta institucional de su cargo
// («vocal1», ver cargosDirectiva.js). Se aplica la clave temporal de su
// tarjeta (solo el hash; la clave legible se entrega aparte). Al entrar, el
// sistema le pide crear la suya.
//
// SEGURO: solo si la cuenta del cargo está a nombre de Meneses y todavía no
// tiene clave propia (debe_cambiar = 1). Un solo uso (marca).
// Uso: docker compose exec -T server node src/seed-clave-meneses.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'clave_tarjeta_meneses_2026_12';
const HASH = '$2a$10$YbcGc51b9yfA74yZ2IUU8.vjj/YU2EF6xZxeKzAconAlajtZGuGvu';

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• la clave de la tarjeta de Meneses ya se aplicó antes. No se hace nada.');
  process.exit(0);
}
const cuenta = await db.get(
  "SELECT id, cargo_directiva, debe_cambiar FROM usuarios WHERE cargo_directiva = 'vocal1' AND LOWER(nombre) LIKE '%meneses%'",
);
if (!cuenta) {
  console.log('⚠ Meneses: la cuenta «vocal1» no está a su nombre. No se hace nada (usar «Tarjeta» en Usuarios).');
} else if (Number(cuenta.debe_cambiar) !== 1) {
  console.log('• Meneses: ya creó su propia clave. No se toca.');
} else {
  await db.run('UPDATE usuarios SET password = ?, activo = 1 WHERE id = ?', [HASH, cuenta.id]);
  olvidarUsuario(cuenta.id);
  console.log('✓ Meneses: clave temporal de su tarjeta aplicada a «vocal1»');
}
await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
