// Asigna la profesión de cada miembro de la Directiva 2026-2028 (según la plancha).
// Una sola vez (marca) para no pisar ediciones posteriores del administrador.
// Uso: docker compose exec -T server node src/seed-directiva-profesiones.js
import db from './db.js';

const MARCA = 'directiva_profesiones_2026';

const PROFESIONES = [
  ['María Isabel Núñez', 'Odontóloga'],
  ['Gustavo Ortiz', 'Abogado'],
  ['Joel Lantigua', 'Lic. en Ciencias Políticas'],
  ['Francisco Abreu', 'Administrador de Empresas'],
  ['Alejandro Meneses', 'Médico Veterinario'],
  ['Orlando Núñez', 'Doctor en Medicina'],
  ['Ernesto Jansen', 'Abogado'],
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• profesiones de la Directiva ya cargadas antes. No se hace nada.'); process.exit(0); }

let n = 0;
for (const [nombre, profesion] of PROFESIONES) {
  const r = await db.run("UPDATE directiva SET profesion = ? WHERE tipo = 'directiva' AND nombre = ?", [profesion, nombre]);
  if (r.changes) { console.log('✓', nombre, '->', profesion); n++; }
  else console.log('• sin registro (se omite):', nombre);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log(`\nListo. Profesiones asignadas: ${n}.`);
process.exit(0);
