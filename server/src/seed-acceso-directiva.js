// Crea las cuentas de PROPIETARIO de los miembros de la Directiva que mandaron
// su correo al grupo «Directiva 2024 - 2026» (2 y 3-dic-2026), ligadas a la
// ficha de su propiedad. Si la propiedad está a nombre del cónyuge, la cuenta
// se liga a esa ficha (una propiedad puede tener varias cuentas).
//
// SIN CLAVE CONOCIDA: la contraseña es aleatoria y no se guarda en ningún lado.
// La persona entra con el enlace de primer acceso que la oficina genera en
// «Usuarios» → «🔗 Enlace de acceso» (tarjeta con QR), y ahí crea la suya.
//
// SEGURO:
//   - Si el correo ya tiene una cuenta, no se toca (la oficina la maneja).
//   - Si la ficha es de la propia persona y ya tiene cuenta de propietario,
//     no se crea otra (se usa «Restablecer» en Propietarios).
//   - La ficha se reconoce por carnet Y por el nombre esperado; si no coincide,
//     no se crea nada para esa persona.
//   - Un solo uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-acceso-directiva.js
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from './db.js';

const MARCA = 'acceso_directiva_2026_12';

// propia: la ficha es de la misma persona (no del cónyuge).
const LISTA = [
  { nombre: 'Henry García', email: 'hgarciaread@gmail.com', carnet: '42', ficha: 'milagros', propia: false },
  { nombre: 'María Isabel Núñez', email: 'minr1970@hotmail.com', carnet: '44', ficha: 'giudicelli', propia: false },
  { nombre: 'Ernesto A. Jansen', email: 'ejanra@gmail.com', carnet: '498', ficha: 'jansen', propia: true },
  { nombre: 'Joel David Lantigua', email: 'joel.lantigua@gmail.com', carnet: '289', ficha: 'lantigua', propia: true },
  { nombre: 'Francisco Abreu Lizardo', email: 'franciscoabreulizard@gmail.com', carnet: '246', ficha: 'abreu', propia: true },
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• cuentas de la Directiva ya creadas antes. No se hace nada.'); process.exit(0); }

for (const m of LISTA) {
  const email = m.email.toLowerCase();
  const prop = await db.get(
    'SELECT id, nombre, email FROM propietarios WHERE carnet = ? AND LOWER(nombre) LIKE ?',
    [m.carnet, `%${m.ficha}%`],
  );
  if (!prop) { console.log(`⚠ ${m.nombre}: no se encontró la ficha esperada (carnet ${m.carnet}). No se crea.`); continue; }

  if (await db.get('SELECT id FROM usuarios WHERE LOWER(email) = ?', [email])) {
    console.log(`• ${m.nombre}: el correo ya tiene cuenta. No se toca.`);
    continue;
  }
  if (m.propia && await db.get("SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario'", [prop.id])) {
    console.log(`• ${m.nombre}: su ficha ya tiene cuenta de propietario. No se crea otra.`);
    continue;
  }

  const hash = bcrypt.hashSync(crypto.randomBytes(24).toString('base64'), 10);
  await db.run(
    "INSERT INTO usuarios (nombre, email, password, rol, propietario_id, debe_cambiar, activo) VALUES (?, ?, ?, 'propietario', ?, 1, 1)",
    [m.nombre, email, hash, prop.id],
  );
  // Si es su propia ficha y no tenía correo, se guarda también en la ficha.
  if (m.propia && !String(prop.email || '').trim()) {
    await db.run('UPDATE propietarios SET email = ? WHERE id = ?', [email, prop.id]);
  }
  console.log(`✓ ${m.nombre}: cuenta creada (${email}) → ficha ${prop.nombre} (carnet ${m.carnet})`);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
