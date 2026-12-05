// Convierte la cuenta personal de Joel David Lantigua (joel.lantigua@gmail.com),
// que tenía rol «Administración», en cuenta de PROPIETARIO ligada a su ficha
// (carnet 289). Como Secretario usa la cuenta institucional «secretaria»
// (ver cargosDirectiva.js). Pedido por el administrador el 3-dic-2026.
//
// Se le aplica la clave temporal de la tarjeta que ya se le preparó (solo el
// hash, el mismo de seed-claves-directiva.js); al entrar deberá crear la suya.
// Se cierran las sesiones abiertas con el rol anterior.
//
// SEGURO: solo actúa si la cuenta sigue con rol «administracion», o si ya es
// de propietario en esa ficha pero todavía no creó su propia clave. Un solo
// uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-convertir-joel.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'convertir_joel_propietario_2026_12';
const EMAIL = 'joel.lantigua@gmail.com';
const HASH = '$2a$10$sx/xMbQy58JEnP6FLIU2/eVLLlZQUftev4/CxqEZ3/BiYm5HFBPFa';

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• la cuenta de Joel ya se convirtió antes. No se hace nada.');
  process.exit(0);
}

const prop = await db.get("SELECT id, nombre FROM propietarios WHERE carnet = '289' AND LOWER(nombre) LIKE '%lantigua%'");
const cuenta = await db.get('SELECT id, rol, propietario_id, debe_cambiar FROM usuarios WHERE LOWER(email) = ?', [EMAIL]);

if (!prop) {
  console.log('⚠ Joel: no se encontró su ficha (carnet 289). No se hace nada.');
} else if (!cuenta) {
  console.log('⚠ Joel: no hay cuenta con su correo. No se hace nada.');
} else if (cuenta.rol === 'administracion'
  || (cuenta.rol === 'propietario' && Number(cuenta.propietario_id) === Number(prop.id) && Number(cuenta.debe_cambiar) === 1)) {
  await db.run(
    `UPDATE usuarios SET nombre = 'Joel David Lantigua', rol = 'propietario', propietario_id = ?, password = ?,
            debe_cambiar = 1, activo = 1, sesiones_desde = ?
      WHERE id = ?`,
    [prop.id, HASH, new Date().toISOString(), cuenta.id],
  );
  olvidarUsuario(cuenta.id);
  console.log(`✓ Joel: cuenta convertida a propietario → ficha ${prop.nombre} (carnet 289), clave de su tarjeta aplicada`);
} else {
  console.log(`• Joel: la cuenta tiene rol «${cuenta.rol}» o ya creó su clave. No se toca.`);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
