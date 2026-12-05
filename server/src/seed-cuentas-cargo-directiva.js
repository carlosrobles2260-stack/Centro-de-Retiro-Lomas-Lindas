// Crea las cuentas INSTITUCIONALES de la Directiva, una por cargo
// (presidencia, vicepresidencia, secretaria, tesoreria, vocal1-3), con su rol
// fijo. Ver cargosDirectiva.js.
//
// - El titular se toma de la galería de la Directiva (tabla directiva).
// - La contraseña es aleatoria y no se guarda en ningún lado: la oficina
//   entrega la tarjeta de acceso desde «Usuarios» → «Cuentas de la Directiva»
//   y el titular crea su propia clave.
// - Idempotente: solo crea el cargo que todavía no tiene cuenta; nunca toca
//   una cuenta existente (los cambios de titular se hacen con «Traspaso»).
// Uso: docker compose exec -T server node src/seed-cuentas-cargo-directiva.js
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import db from './db.js';
import { CARGOS, correoDelCargo } from './cargosDirectiva.js';

// Cómo puede aparecer cada cargo en la galería (presidente/presidenta…).
const PATRON = {
  Presidente: 'president%',
  Vicepresidente: 'vicepresident%',
  Secretario: 'secretari%',
  Tesorero: 'tesorer%',
  Vocal: 'vocal%',
};

async function titularActual(c) {
  const filas = await db.all(
    "SELECT nombre FROM directiva WHERE tipo = 'directiva' AND LOWER(cargo) LIKE ? ORDER BY orden, id",
    [PATRON[c.cargo]],
  );
  return filas[(c.vocal || 1) - 1]?.nombre || null;
}

for (const c of CARGOS) {
  if (await db.get('SELECT id FROM usuarios WHERE cargo_directiva = ?', [c.clave])) continue;
  const email = correoDelCargo(c.clave);
  if (await db.get('SELECT id FROM usuarios WHERE LOWER(email) = ?', [email])) {
    console.log(`⚠ ${c.titulo}: el usuario ${email} ya existe sin estar marcado como cargo. No se toca.`);
    continue;
  }
  const titular = (await titularActual(c)) || `${c.titulo} (sin titular)`;
  const hash = bcrypt.hashSync(crypto.randomBytes(24).toString('base64'), 10);
  await db.run(
    'INSERT INTO usuarios (nombre, email, password, rol, cargo_directiva, debe_cambiar, activo) VALUES (?, ?, ?, ?, ?, 1, 1)',
    [titular, email, hash, c.rol, c.clave],
  );
  console.log(`✓ cuenta de ${c.titulo} creada (usuario: ${c.clave}) → ${titular}`);
}
process.exit(0);
