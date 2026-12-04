// Misas de los domingos de diciembre de 2026 (13, 20 y 27), a las 11:00 a. m.
// en la Capilla La Transfiguración, según el grupo de avisos de ASOPROLOLI
// («misas los domingos a las 11:00 a. m.»). Carlos pidió cargarlas el 4-dic-2026.
// Tema «religión»: no las ven ni reciben recordatorio los residentes que lo
// desactivaron en Mi perfil. No manda la notificación de «actividad nueva».
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparecen si se borran.
// Uso: docker compose exec -T server node src/seed-misas-diciembre-2026.js
import db from './db.js';

const MARCA = 'misas_diciembre_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• misas de diciembre 2026 ya cargadas antes. No se hace nada.');
  process.exit(0);
}

const LUGAR = 'Capilla La Transfiguración';
const MISAS = [
  { fecha: '2026-12-13', titulo: 'Misa dominical (tercer domingo de Adviento)' },
  { fecha: '2026-12-20', titulo: 'Misa dominical (cuarto domingo de Adviento)' },
  { fecha: '2026-12-27', titulo: 'Misa dominical (Sagrada Familia)' },
];

for (const m of MISAS) {
  // Si la oficina ya puso una misa ese día, no se duplica.
  const ya = await db.get("SELECT id, titulo FROM actividades_programadas WHERE fecha = ? AND tipo = 'misa'", [m.fecha]);
  if (ya) { console.log('• ya había misa ese día:', m.fecha, ya.titulo); continue; }
  await db.run(
    `INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, tema)
     VALUES (?, 'misa', ?, '11:00', NULL, ?, ?, 'religion')`,
    [m.titulo, m.fecha, LUGAR, 'Misa de los domingos a las 11:00 a. m. en la Capilla La Transfiguración.']
  );
  console.log('✓ agenda:', m.fecha, m.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
