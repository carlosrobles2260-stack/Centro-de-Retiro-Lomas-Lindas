// Tarjeta de acceso de Orlando Núñez (Vocal). Entra con la cuenta
// institucional de su cargo («vocal2», ver cargosDirectiva.js). Se aplica la
// clave temporal de su tarjeta (solo el hash; la clave legible se entrega
// aparte). Al entrar, el sistema le pide crear la suya.
//
// SEGURO: solo si la cuenta de vocal está a nombre de Orlando y todavía no
// tiene clave propia (debe_cambiar = 1). Un solo uso (marca).
// 2.ª versión: el orden de los vocales sale de la galería de la Directiva,
// así que se busca su cuenta en cualquiera de las de vocal (vocal1-3).
// Uso: docker compose exec -T server node src/seed-clave-orlando.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'clave_tarjeta_orlando_v2_2026_12';
const HASH = '$2a$10$uOaHIsTuYMgBijlUYfBdQucIV2zPFFcK4PLgdk830GChgzgcfPPxW';

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• la clave de la tarjeta de Orlando ya se aplicó antes. No se hace nada.');
  process.exit(0);
}
const cuenta = await db.get(
  "SELECT id, cargo_directiva, debe_cambiar FROM usuarios WHERE cargo_directiva LIKE 'vocal%' AND LOWER(nombre) LIKE '%orlando%' ORDER BY cargo_directiva LIMIT 1",
);
if (!cuenta) {
  console.log('⚠ Orlando: ninguna cuenta de vocal está a su nombre. No se hace nada (usar «Tarjeta» en Usuarios).');
} else if (Number(cuenta.debe_cambiar) !== 1) {
  console.log('• Orlando: ya creó su propia clave. No se toca.');
} else {
  await db.run('UPDATE usuarios SET password = ?, activo = 1 WHERE id = ?', [HASH, cuenta.id]);
  olvidarUsuario(cuenta.id);
  console.log(`✓ Orlando: clave temporal de su tarjeta aplicada a «${cuenta.cargo_directiva}»`);
}
await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
