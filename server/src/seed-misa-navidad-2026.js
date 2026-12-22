// Misa de Navidad (Nochebuena): jueves 24 de diciembre de 2026 a las 8:00 p. m.
// Hora confirmada por Carlos el 4-dic-2026; lugar: la Capilla La Transfiguración,
// donde son las misas de Lomas Lindas.
// Tema «religión»: no la ven ni reciben recordatorio los residentes que lo
// desactivaron en Mi perfil. No manda la notificación de «actividad nueva».
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparece si se borra.
// Uso: docker compose exec -T server node src/seed-misa-navidad-2026.js
import db from './db.js';

const MARCA = 'misa_navidad_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• misa de Navidad 2026 ya cargada antes. No se hace nada.');
  process.exit(0);
}

const FECHA = '2026-12-24';
const ya = await db.get("SELECT id, titulo FROM actividades_programadas WHERE fecha = ? AND tipo = 'misa'", [FECHA]);
if (ya) {
  console.log('• ya había misa ese día (no se toca):', ya.titulo);
} else {
  await db.run(
    `INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, tema)
     VALUES (?, 'misa', ?, '20:00', NULL, ?, ?, 'religion')`,
    ['Misa de Navidad (Nochebuena)', FECHA, 'Capilla La Transfiguración', 'Misa de Nochebuena a las 8:00 p. m. en la Capilla La Transfiguración.']
  );
  console.log('✓ agenda:', FECHA, 'Misa de Navidad (Nochebuena)');
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
