// Clave temporal para la TARJETA DE ACCESO de los miembros de la Directiva que
// mandaron su correo al grupo (2 y 3-dic-2026), a pedido de la administración.
// Las cuentas las creó seed-acceso-directiva.js; aquí solo se les pone una
// clave temporal conocida, que va impresa en su tarjeta (con el QR que abre la
// página con su usuario ya escrito). Al entrar, el sistema les pide crear la suya.
//
// SEGURO:
//   - En el repositorio solo está el HASH (bcrypt) de cada clave: la clave
//     legible solo va en la tarjeta que entrega la oficina.
//   - Solo se cambia la clave de una cuenta de PROPIETARIO que todavía no haya
//     creado su propia contraseña (debe_cambiar = 1). Si ya entró y la cambió,
//     no se toca. Excepción «forzar»: Joel Lantigua olvidó usuario y clave y la
//     administración pidió enviarle el acceso como nuevo.
//   - Si el correo no tiene cuenta y la ficha es de la propia persona, se usa
//     la cuenta de propietario de esa ficha (y se le pone el correo nuevo, si
//     nadie más lo usa).
//   - La ficha se comprueba por carnet Y por nombre.
//   - Un solo uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-claves-directiva.js
import db from './db.js';
import { olvidarUsuario } from './auth.js';

const MARCA = 'claves_tarjetas_directiva_2026_12';
const LISTA = [
  { email: 'franciscoabreulizard@gmail.com', carnet: '246', ficha: 'abreu', propia: true, forzar: false,
    hash: '$2a$10$CXH1xWz4RgYvzy7P6cTRMeAinKGUK50CwagGo51DLfH/r.U6mnS9G' },
  { email: 'minr1970@hotmail.com', carnet: '44', ficha: 'giudicelli', propia: false, forzar: false,
    hash: '$2a$10$1MNmvdehTqgzCe2vaQMNt.5fL9kQzfhoO.XZgy/uBKalEIenZVgsW' },
  { email: 'ejanra@gmail.com', carnet: '498', ficha: 'jansen', propia: true, forzar: false,
    hash: '$2a$10$Bhyte1GjNBoVvyauD2dc2Oo3aEnT0WgAH.nFaVLEUv47aRSCaxKRC' },
  { email: 'joel.lantigua@gmail.com', carnet: '289', ficha: 'lantigua', propia: true, forzar: true,
    hash: '$2a$10$sx/xMbQy58JEnP6FLIU2/eVLLlZQUftev4/CxqEZ3/BiYm5HFBPFa' },
  { email: 'hgarciaread@gmail.com', carnet: '42', ficha: 'milagros', propia: false, forzar: false,
    hash: '$2a$10$EjTb9aZP.PrJSRJ7eB6N3eAr44yrPMJdRj44.iBCYo/nr/laT6UV.' },
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• claves de las tarjetas de la Directiva ya aplicadas antes. No se hace nada.'); process.exit(0); }

for (const m of LISTA) {
  const prop = await db.get('SELECT id, nombre FROM propietarios WHERE carnet = ? AND LOWER(nombre) LIKE ?', [m.carnet, `%${m.ficha}%`]);
  if (!prop) { console.log(`⚠ ${m.email}: no se encontró la ficha esperada (carnet ${m.carnet}). No se hace nada.`); continue; }

  let cuenta = await db.get('SELECT id, rol, propietario_id, debe_cambiar FROM usuarios WHERE LOWER(email) = ?', [m.email]);
  if (cuenta && (cuenta.rol !== 'propietario' || Number(cuenta.propietario_id) !== Number(prop.id))) {
    console.log(`⚠ ${m.email}: el correo es de otra cuenta (otro rol u otra ficha). No se toca.`);
    continue;
  }
  if (!cuenta && m.propia) {
    cuenta = await db.get("SELECT id, rol, propietario_id, debe_cambiar FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' ORDER BY activo DESC, id LIMIT 1", [prop.id]);
    if (cuenta) await db.run('UPDATE usuarios SET email = ? WHERE id = ?', [m.email, cuenta.id]);
  }
  if (!cuenta) { console.log(`⚠ ${m.email}: no tiene cuenta. No se hace nada.`); continue; }
  if (!m.forzar && Number(cuenta.debe_cambiar) !== 1) {
    console.log(`• ${m.email}: ya creó su propia contraseña. No se toca.`);
    continue;
  }
  await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 1, activo = 1 WHERE id = ?', [m.hash, cuenta.id]);
  olvidarUsuario(cuenta.id);
  console.log(`↻ ${m.email}: clave temporal de la tarjeta aplicada (ficha carnet ${m.carnet})`);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
