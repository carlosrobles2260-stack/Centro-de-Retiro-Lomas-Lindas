// Enriquece/crea el padrón de propietarios con los datos del contador
// (DATOS_PROPIETARIOS.xlsx): cédula, teléfono y correo, cruzando por CARNET.
//
// - Si el carnet ya existe: SOLO completa los datos que la ficha tenga vacíos
//   (nombre, cédula, teléfono, correo). Nunca pisa lo que haya: las
//   correcciones que la oficina haga desde la app se conservan.
// - Si el carnet no existe: crea la ficha (con carnet, nombre y los datos que haya,
//   más su código QR y enlace de estado de cuenta).
//
// Idempotente. Uso: docker compose exec -T server node src/seed-propietarios-datos.js
import db, { generarCodigo } from './db.js';
import { PROPIETARIOS } from './datos-propietarios.js';

const nuevoToken = () => generarCodigo() + generarCodigo().slice(3);

let creados = 0, actualizados = 0;
for (const p of PROPIETARIOS) {
  const carnet = String(p.carnet);
  const fila = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [carnet]);

  if (fila) {
    // Solo completa lo vacío (no pisa las correcciones hechas en la app).
    const vacio = (c) => `(${c} IS NULL OR ${c} = '')`;
    const sets = []; const vals = [];
    if (p.nombre) { sets.push(`nombre = CASE WHEN ${vacio('nombre')} THEN ? ELSE nombre END`); vals.push(p.nombre); }
    if (p.cedula) {
      sets.push(`tipo_documento = CASE WHEN ${vacio('documento')} THEN 'cedula' ELSE tipo_documento END`);
      sets.push(`documento = CASE WHEN ${vacio('documento')} THEN ? ELSE documento END`); vals.push(p.cedula);
    }
    if (p.telefono) { sets.push(`telefono = CASE WHEN ${vacio('telefono')} THEN ? ELSE telefono END`); vals.push(p.telefono); }
    if (p.email) { sets.push(`email = CASE WHEN ${vacio('email')} THEN ? ELSE email END`); vals.push(p.email); }
    if (sets.length) {
      vals.push(fila.id);
      await db.run(`UPDATE propietarios SET ${sets.join(', ')} WHERE id = ?`, vals);
    }
    actualizados++;
  } else {
    await db.run(
      `INSERT INTO propietarios (nombre, carnet, documento, tipo_documento, telefono, email, activo, codigo, token_cuenta)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [p.nombre, carnet, p.cedula || null, p.cedula ? 'cedula' : null, p.telefono || null, p.email || null, generarCodigo(), nuevoToken()],
    );
    creados++;
  }
}

// Correcciones puntuales pedidas por la administración: se aplican solo si la
// ficha todavía tiene el dato anterior (así no pisan otra corrección posterior).
const CORRECCIONES = [
  { carnet: '113', campo: 'email', antes: 'rtineo@universal.com.do', ahora: 'rtineo@asistenciart.com' },
  // Francisco Abreu Lizardo (dos fichas): el hotmail ya no existe (2026-12).
  { carnet: '246', campo: 'email', antes: 'franciscoabreulizardo@hotmail.com', ahora: 'franciscoabreulizard@gmail.com' },
  { carnet: '439', campo: 'email', antes: 'franciscoabreulizardo@hotmail.com', ahora: 'franciscoabreulizard@gmail.com' },
  // Roberto Valdez: el nombre venía mal escrito del archivo del contador (2026-12).
  { carnet: '220', campo: 'nombre', antes: 'Robero Rolando Valdez', ahora: 'Roberto Rolando Valdez' },
];
for (const c of CORRECCIONES) {
  const r = await db.run(`UPDATE propietarios SET ${c.campo} = ? WHERE carnet = ? AND LOWER(${c.campo}) = LOWER(?)`, [c.ahora, c.carnet, c.antes]);
  if (r.changes) console.log(`✓ corrección aplicada: carnet ${c.carnet}, ${c.campo}`);
  // El correo también es el usuario de su cuenta de acceso (si ya la tiene):
  // se cambia solo en su cuenta de propietario y si el nuevo no lo usa otra.
  // El nombre también se muestra en su cuenta de acceso (si ya la tiene).
  if (c.campo === 'nombre') {
    const u = await db.run(
      "UPDATE usuarios SET nombre = ? WHERE nombre = ? AND rol = 'propietario' AND propietario_id IN (SELECT id FROM propietarios WHERE carnet = ?)",
      [c.ahora, c.antes, c.carnet],
    );
    if (u.changes) console.log(`✓ nombre de la cuenta de acceso actualizado: carnet ${c.carnet}`);
  }
  if (c.campo === 'email') {
    const otra = await db.get('SELECT id FROM usuarios WHERE LOWER(email) = LOWER(?)', [c.ahora]);
    if (!otra) {
      const u = await db.run(
        "UPDATE usuarios SET email = ? WHERE LOWER(email) = LOWER(?) AND rol = 'propietario' AND propietario_id IN (SELECT id FROM propietarios WHERE carnet = ?)",
        [c.ahora, c.antes, c.carnet],
      );
      if (u.changes) console.log(`✓ correo de la cuenta de acceso actualizado: carnet ${c.carnet}`);
    }
  }
}

const conCed = PROPIETARIOS.filter((p) => p.cedula).length;
const conTel = PROPIETARIOS.filter((p) => p.telefono).length;
const conMail = PROPIETARIOS.filter((p) => p.email).length;
console.log(`\nListo. Propietarios: ${creados} nuevos, ${actualizados} ya existían (solo se completó lo vacío).`);
console.log(`Datos en el archivo: cédula ${conCed}, teléfono ${conTel}, correo ${conMail} (de ${PROPIETARIOS.length}).`);
process.exit(0);
