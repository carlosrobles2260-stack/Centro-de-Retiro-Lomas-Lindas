// Encendido del nacimiento: sábado 12 de diciembre de 2026 a las 7:00 p. m.
// (hora confirmada por Carlos el 4-dic-2026; el lugar aún no se sabe).
// Solo completa la hora si la oficina no la puso ya. Una sola vez (marca).
// También asegura el tema «religión» del encendido y de la misa del 6-dic.
// Uso: docker compose exec -T server node src/seed-nacimiento-hora-2026.js
import db from './db.js';

const MARCA = 'nacimiento_hora_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• hora del encendido del nacimiento ya cargada antes. No se hace nada.');
  process.exit(0);
}

const fila = await db.get("SELECT id, hora FROM actividades_programadas WHERE titulo = 'Encendido del nacimiento' AND fecha = '2026-12-12'");
if (!fila) {
  console.log('• no está en la agenda (no se toca): Encendido del nacimiento');
} else if (fila.hora) {
  console.log('• ya tenía hora, la puso la oficina (no se toca):', fila.hora);
} else {
  await db.run("UPDATE actividades_programadas SET hora = '19:00', descripcion = ? WHERE id = ?",
    ['Encendido del nacimiento navideño, con la presencia del diácono. Lugar por confirmar.', fila.id]);
  console.log('↻ agenda: 2026-12-12 Encendido del nacimiento → 7:00 p. m.');
}

// Por si se cargaron después de la clasificación automática de temas (v90):
// el encendido (con el diácono) y la misa del 6-dic son de tema «religión».
const conTema = await db.run(
  `UPDATE actividades_programadas SET tema = 'religion' WHERE tema IS NULL AND
     ((titulo = 'Encendido del nacimiento' AND fecha = '2026-12-12') OR (tipo = 'misa' AND fecha = '2026-12-06'))`
);
if (conTema?.changes) console.log('↻ tema «religión» puesto a', conTema.changes, 'actividad(es)');

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
