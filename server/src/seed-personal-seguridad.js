// Cuentas del personal de seguridad (nómina de la quincena 30-nov-2026,
// marcada por Aracelis el 2-dic-2026): 1 supervisor, 3 jefes de garita y
// 6 patrulleros. Para cada uno:
//  - crea su usuario con su rol y alias, y contraseña TEMPORAL (aquí solo va
//    cifrada; la legible se entrega en persona). Al primer ingreso el sistema
//    obliga a cambiarla (debe_cambiar = 1);
//  - crea o completa su ficha de empleado (Seguridad, puesto, alias, teléfono)
//    y la vincula a su usuario (su nombre sale ya elegido al registrar rondas).
// No tienen correo: el usuario es nombre.apellido@personal.lomaslindas (no
// recibe correos; si olvidan la contraseña, la oficina la restablece).
// Una sola vez (marca). Uso: docker compose exec -T server node src/seed-personal-seguridad.js
import db from './db.js';

const MARCA = 'personal_seguridad_cuentas_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• cuentas del personal de seguridad ya creadas antes. No se hace nada.');
  process.exit(0);
}
const PERSONAL = [
  { nombre: "Francisco Victorino Marte", alias: "Wilson", rol: 'supervisor', puesto: 'Supervisor de seguridad', telefono: "849-442-4878", email: 'francisco.victorino@personal.lomaslindas',
    hash: '$2a$10$H5tyMPknXhx0.tDTha319u137vXdwpnej4aWqx5BOsbTOTMfWz8uK' },
  { nombre: "Teodoro de los Santos", alias: "El flaco", rol: 'jefe_garita', puesto: 'Jefe de garita', telefono: "829-341-6237", email: 'teodoro.delossantos@personal.lomaslindas',
    hash: '$2a$10$C/ufAKcbwrq1muETe2VrieSK7CDL5MO1UkMom0ge4nVWTwX8b1pPO' },
  { nombre: "Bruno Mejía de los Santos", alias: "Jairo", rol: 'jefe_garita', puesto: 'Jefe de garita', telefono: "829-622-4113", email: 'bruno.mejia@personal.lomaslindas',
    hash: '$2a$10$wg5rSrkctJJjaUHXz/tb5.R3iRMQVe513WIrwC.hJ7ThXiS8/j0mO' },
  { nombre: "Frandivel Silva Victorino", alias: "Armando", rol: 'jefe_garita', puesto: 'Jefe de garita', telefono: "829-691-2276", email: 'frandivel.silva@personal.lomaslindas',
    hash: '$2a$10$1BgC3RufLgx0mQRO8.RQzekjJdxsQI3HKNGjQLcTdJ5xlyi5nbUrG' },
  { nombre: "Fernando Lorenzo Jiménez", alias: "Fernando", rol: 'patrullero', puesto: 'Patrullero', telefono: "849-806-7067", email: 'fernando.lorenzo@personal.lomaslindas',
    hash: '$2a$10$j6W/J5WoFMxvtQ.G3iVymezVEkGRNaeV/juZeQRZWPES/z.wUwKAS' },
  { nombre: "Elisandro Reynoso de Jesús", alias: "Elisandro", rol: 'patrullero', puesto: 'Patrullero', telefono: "829-315-8874", email: 'elisandro.reynoso@personal.lomaslindas',
    hash: '$2a$10$NSOEOYtLwqGEyHstYmOa1eaC5wmp.AF9eXRy7cf4wpZ4H/ox0M6Lu' },
  { nombre: "Jhoseth Acevedo Saviñón", alias: "Jhoseth", rol: 'patrullero', puesto: 'Patrullero', telefono: "809-252-9129", email: 'jhoseth.acevedo@personal.lomaslindas',
    hash: '$2a$10$tzZY869QS7ClzEQ..wQg3OGlhm0/WTxy9/sxh9FBgIxbpacKz5YFK' },
  { nombre: "Jhon Manuel Toledo Florentino", alias: "Jhon", rol: 'patrullero', puesto: 'Patrullero', telefono: null, email: 'jhon.toledo@personal.lomaslindas',
    hash: '$2a$10$gATophJN7nyzaSJSPMFh.ubeDs.uJe6opfT3PdVrhtBjOt6X4BTA6' },
  { nombre: "Fernando Reynoso Santos", alias: "Fernando", rol: 'patrullero', puesto: 'Patrullero', telefono: "829-294-3112", email: 'fernando.reynoso@personal.lomaslindas',
    hash: '$2a$10$ve1D5NJ6yMdz7.WVPn0AFuGUiGYCMiagruRExPm/uZ9WnB5UkgC2G' },
  { nombre: "Porfirio de Jesús Reynoso", alias: "Daniel", rol: 'patrullero', puesto: 'Patrullero', telefono: null, email: 'porfirio.dejesus@personal.lomaslindas',
    hash: '$2a$10$PiOQB8yNR9pzLE4rLGGqbOG6gczhHgEdjMWN7ENv15tYDGUB3n36O' },
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const empleados = await db.all('SELECT id, nombre, telefono FROM empleados');

for (const p of PERSONAL) {
  // 1) Usuario
  let u = await db.get('SELECT id FROM usuarios WHERE LOWER(email) = ?', [p.email]);
  if (!u) {
    const info = await db.run(
      'INSERT INTO usuarios (nombre, alias, email, password, rol, debe_cambiar, activo) VALUES (?, ?, ?, ?, ?, 1, 1)',
      [p.nombre, p.alias, p.email, p.hash, p.rol]
    );
    u = { id: info.lastID };
    console.log(`✓ usuario ${p.email} (${p.rol})`);
  } else {
    console.log(`• usuario ${p.email} ya existía`);
  }
  // 2) Ficha de empleado (por nombre, sin importar tildes ni mayúsculas)
  const e = empleados.find((x) => norm(x.nombre) === norm(p.nombre));
  if (e) {
    await db.run(
      "UPDATE empleados SET alias = ?, puesto = ?, departamento = 'seguridad', telefono = COALESCE(NULLIF(telefono, ''), ?), usuario_id = ?, activo = 1 WHERE id = ?",
      [p.alias, p.puesto, p.telefono, u.id, e.id]
    );
    console.log(`  ↻ ficha de empleado actualizada: ${p.nombre}`);
  } else {
    await db.run(
      "INSERT INTO empleados (nombre, alias, puesto, departamento, telefono, activo, usuario_id) VALUES (?, ?, ?, 'seguridad', ?, 1, ?)",
      [p.nombre, p.alias, p.puesto, p.telefono, u.id]
    );
    console.log(`  ✓ ficha de empleado creada: ${p.nombre}`);
  }
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log(`Listo: ${PERSONAL.length} cuentas del personal de seguridad.`);
process.exit(0);
