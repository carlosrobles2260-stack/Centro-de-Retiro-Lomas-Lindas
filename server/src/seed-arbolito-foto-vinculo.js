// La foto del «Encendido del arbolito de Navidad» (12-dic-2026), cargada por
// seed, se une a su actividad de la Agenda (actividad_id). Así las fotos que
// se agreguen desde la Agenda salen junto a ella en una sola tarjeta de
// «Actividades realizadas», y se puede quitar desde la Agenda.
// Una sola vez (marca). Sin notificaciones.
// Uso: docker compose exec -T server node src/seed-arbolito-foto-vinculo.js
import db from './db.js';

const MARCA = 'arbolito_foto_vinculo_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• foto del arbolito ya unida antes. No se hace nada.');
  process.exit(0);
}
const act = await db.get("SELECT id FROM actividades_programadas WHERE titulo = 'Encendido del arbolito de Navidad' AND fecha = '2026-12-12'");
if (!act) {
  console.log('• la actividad no está en la agenda con ese nombre (no se toca).');
} else {
  const r = await db.run(
    "UPDATE documentos SET actividad_id = ? WHERE categoria = 'actividades' AND titulo = 'Encendido del arbolito de Navidad' AND fecha = '2026-12-12' AND actividad_id IS NULL",
    [act.id]
  );
  console.log(`↻ fotos unidas a la actividad: ${r.changes}`);
}
await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
