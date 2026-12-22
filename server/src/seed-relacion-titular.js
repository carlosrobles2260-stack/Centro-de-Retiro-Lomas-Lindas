// Relación con el titular para las cuentas de propietario que YA existían
// (6-dic-2026). Una sola vez (marca). NO envía avisos a nadie.
//   - Henry García (carnet 42) y María Isabel Núñez (carnet 44): cónyuges,
//     ligados a la ficha de su pareja (así se anotó en seed-acceso-directiva).
//     Además se agregan al núcleo familiar de esa propiedad si no estaban.
//   - La cuenta cuyo correo es el de la ficha, o cuyo nombre coincide con el
//     de la ficha: «titular» (una sola por ficha).
//   - El resto queda «sin indicar»: la oficina lo completa en «Usuarios»
//     (al editarla, el sistema le pide la relación).
import db from './db.js';
import { agregarAlNucleo } from './relacionTitular.js';

const MARCA = 'relacion_titular_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• La relación con el titular ya se cargó antes. No se hace nada.');
  process.exit(0);
}

const CONYUGES = [
  { carnet: '42', nombre: '%henry%garc%' },
  { carnet: '44', nombre: '%isabel%n%ez%' },
];

const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palabras = (s) => normalizar(s).split(/[^a-z]+/).filter((w) => w.length >= 3 && !['del', 'los', 'las'].includes(w));

let conyuges = 0;
for (const c of CONYUGES) {
  const u = await db.get(
    `SELECT u.id, u.nombre, u.propietario_id FROM usuarios u JOIN propietarios p ON p.id = u.propietario_id
      WHERE u.rol = 'propietario' AND u.relacion_titular IS NULL AND p.carnet = ? AND LOWER(u.nombre) LIKE ?`,
    [c.carnet, c.nombre],
  );
  if (!u) { console.log(`• Carnet ${c.carnet}: no se encontró la cuenta del cónyuge (o ya tiene relación).`); continue; }
  await db.run("UPDATE usuarios SET relacion_titular = 'conyuge' WHERE id = ?", [u.id]);
  const nuevo = await agregarAlNucleo({ propietario_id: u.propietario_id, nombre: u.nombre, relacion: 'conyuge' });
  console.log(`✓ ${u.nombre}: cónyuge (carnet ${c.carnet})${nuevo ? ' · agregada al núcleo familiar' : ''}`);
  conyuges += 1;
}

const cuentas = await db.all(
  `SELECT u.id, u.nombre, u.email, u.propietario_id, p.nombre AS ficha, p.email AS ficha_email
     FROM usuarios u JOIN propietarios p ON p.id = u.propietario_id
    WHERE u.rol = 'propietario' AND u.relacion_titular IS NULL
    ORDER BY u.activo DESC, u.id`,
);
let titulares = 0; let sinIndicar = 0;
for (const u of cuentas) {
  const yaHay = await db.get(
    "SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' AND relacion_titular = 'titular'",
    [u.propietario_id],
  );
  const mismoCorreo = u.ficha_email && normalizar(u.ficha_email).trim() === normalizar(u.email).trim();
  const pu = palabras(u.nombre); const pf = palabras(u.ficha);
  const mismoNombre = pu.length >= 2 && pu.filter((w) => pf.includes(w)).length >= 2;
  if (!yaHay && (mismoCorreo || mismoNombre)) {
    await db.run("UPDATE usuarios SET relacion_titular = 'titular' WHERE id = ?", [u.id]);
    titulares += 1;
  } else {
    sinIndicar += 1;
  }
}
console.log(`✓ Relación con el titular: ${titulares} titulares, ${conyuges} cónyuges, ${sinIndicar} sin indicar (la oficina las completa en «Usuarios»).`);
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
