// Lugar del encendido del nacimiento (sábado 12-dic-2026, 7:00 p. m.): el área
// verde de la oficina, al lado de la capilla. Confirmado por Carlos el 5-dic-2026.
// Solo completa el lugar si la oficina no lo puso ya. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-nacimiento-lugar-2026.js
import db from './db.js';

const MARCA = 'nacimiento_lugar_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• lugar del encendido del nacimiento ya cargado antes. No se hace nada.');
  process.exit(0);
}

const LUGAR = 'Área verde de la oficina, al lado de la capilla';
const fila = await db.get("SELECT id, lugar, descripcion FROM actividades_programadas WHERE titulo = 'Encendido del nacimiento' AND fecha = '2026-12-12'");
if (!fila) {
  console.log('• no está en la agenda (no se toca): Encendido del nacimiento');
} else if (fila.lugar) {
  console.log('• ya tenía lugar, lo puso la oficina (no se toca):', fila.lugar);
} else {
  // Quita el «por confirmar» de la descripción, si sigue ahí.
  const desc = String(fila.descripcion || '').replace(/\s*(Hora y lugar|Lugar) por confirmar\.?/i, '').trim()
    || 'Encendido del nacimiento navideño, con la presencia del diácono.';
  await db.run('UPDATE actividades_programadas SET lugar = ?, descripcion = ? WHERE id = ?', [LUGAR, desc, fila.id]);
  console.log('↻ agenda: 2026-12-12 Encendido del nacimiento →', LUGAR);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
