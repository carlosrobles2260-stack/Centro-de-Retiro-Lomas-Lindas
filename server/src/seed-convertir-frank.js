// Arregla la cuenta personal de Frank (Francisco) Abreu Lizardo
// (franciscoabreulizard@gmail.com) para que su tarjeta de acceso funcione.
// Tiene dos fichas (carnets 246 y 439) con el mismo correo; su tarjeta dice
// carnet 246. Su tarjeta no entraba porque la cuenta tenía otro rol o estaba
// ligada a la otra ficha. Como Tesorero usa la cuenta institucional
// «tesoreria» (ver cargosDirectiva.js). Pedido por el administrador el 3-dic-2026.
//
// - Rol Administración / Directiva / Presidencia / Inquilino → pasa a
//   propietario de la ficha 246.
// - Ya es propietario (ficha 246 o 439) pero no ha creado su clave → se liga
//   a la 246 (la de su tarjeta).
// En ambos casos se aplica la clave temporal de su tarjeta (solo el hash, el
// mismo de seed-claves-directiva.js) y se cierran sus sesiones anteriores.
//
// SEGURO: no toca la cuenta si ya creó su propia clave como propietario, ni si
// es de administrador o de personal de seguridad. Un solo uso (marca).
// Uso: docker compose exec -T server node src/seed-convertir-frank.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'convertir_frank_propietario_2026_12';
const EMAIL = 'franciscoabreulizard@gmail.com';
const HASH = '$2a$10$CXH1xWz4RgYvzy7P6cTRMeAinKGUK50CwagGo51DLfH/r.U6mnS9G';
const ROLES_CONVERTIBLES = ['administracion', 'directiva', 'presidente', 'inquilino'];

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• la cuenta de Frank ya se arregló antes. No se hace nada.');
  process.exit(0);
}

const fichas = await db.all("SELECT id, carnet, nombre FROM propietarios WHERE carnet IN ('246', '439') AND LOWER(nombre) LIKE '%abreu%'");
const f246 = fichas.find((f) => String(f.carnet) === '246');
const idsSuyos = fichas.map((f) => Number(f.id));
const cuenta = await db.get('SELECT id, rol, propietario_id, debe_cambiar FROM usuarios WHERE LOWER(email) = ?', [EMAIL]);

if (!f246) {
  console.log('⚠ Frank: no se encontró su ficha (carnet 246). No se hace nada.');
} else if (!cuenta) {
  console.log('⚠ Frank: no hay cuenta con su correo. No se hace nada.');
} else {
  const convertible = ROLES_CONVERTIBLES.includes(cuenta.rol);
  const propietarioSinClave = cuenta.rol === 'propietario' && idsSuyos.includes(Number(cuenta.propietario_id)) && Number(cuenta.debe_cambiar) === 1;
  if (convertible || propietarioSinClave) {
    await db.run(
      `UPDATE usuarios SET nombre = 'Francisco Abreu Lizardo', rol = 'propietario', propietario_id = ?, password = ?,
              debe_cambiar = 1, activo = 1, sesiones_desde = ?
        WHERE id = ?`,
      [f246.id, HASH, new Date().toISOString(), cuenta.id],
    );
    olvidarUsuario(cuenta.id);
    console.log(`✓ Frank: cuenta (antes rol «${cuenta.rol}») → propietario de la ficha carnet 246, clave de su tarjeta aplicada`);
  } else {
    console.log(`• Frank: la cuenta tiene rol «${cuenta.rol}» o ya creó su propia clave. No se toca.`);
  }
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
