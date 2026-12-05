// La juramentación de la Junta Directiva 2026-2028 fue el domingo 29-nov-2026,
// el mismo día de la asamblea en segunda convocatoria (confirmado por Carlos el
// 5-dic-2026). Se anota en la descripción de esa asamblea en la Agenda, y la
// foto de «Actividades realizadas» queda con esa fecha.
// No pisa ediciones de la oficina. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-juramentacion-29nov.js
import db from './db.js';

const MARCA = 'juramentacion_29nov_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• juramentación del 29-nov ya anotada antes. No se hace nada.');
  process.exit(0);
}

const NOTA = ' Al terminar la votación se juramentó la nueva Junta Directiva.';
const fila = await db.get("SELECT id, descripcion FROM actividades_programadas WHERE titulo = 'Asamblea de elecciones de la Junta Directiva 2026-2028' AND fecha = '2026-11-29'");
if (!fila) console.log('• la asamblea del 29-nov no está en la agenda (no se toca)');
else if (/juramento|juramentaci/i.test(fila.descripcion || '')) console.log('• la descripción ya menciona la juramentación (no se toca)');
else {
  await db.run('UPDATE actividades_programadas SET descripcion = ? WHERE id = ?', [String(fila.descripcion || '').trim() + NOTA, fila.id]);
  console.log('↻ agenda: anotada la juramentación en la asamblea del 29-nov');
}

const r = await db.run(
  "UPDATE documentos SET fecha = '2026-11-29' WHERE categoria = 'actividades' AND titulo = 'Juramentación de la Junta Directiva 2026-2028' AND fecha <> '2026-11-29'"
);
console.log(r?.changes ? '↻ foto de la juramentación pasada al 29-nov' : '• foto de la juramentación ya estaba en el 29-nov');

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
