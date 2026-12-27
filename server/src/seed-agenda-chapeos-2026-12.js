// Los dos chapeos de diciembre de 2026 pasan a la Agenda (estaban solo como
// aviso): así se les pueden agregar fotos desde la Agenda («📷 Agregar fotos»)
// y salen en «📸 Actividades realizadas». Carlos lo pidió el 27-dic-2026.
// Fechas ya pasadas: no mandan recordatorios. No manda el aviso de «actividad
// nueva». Una sola vez (marca): si la oficina las borra, no reaparecen.
// Uso: docker compose exec -T server node src/seed-agenda-chapeos-2026-12.js
import db from './db.js';

const MARCA = 'agenda_chapeos_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• chapeos de diciembre ya en la agenda. No se hace nada.');
  process.exit(0);
}
const ACTIVIDADES = [
  {
    titulo: 'Chapeo y limpieza del balneario del río', fecha: '2026-12-16', lugar: 'Balneario del río',
    descripcion: 'Se hizo el chapeo y la limpieza del balneario del río. La Junta Directiva pide a todos recoger sus '
      + 'residuos (botellas, plásticos, restos de comida y bebidas), ponerlos en fundas y echarlos en los zafacones. '
      + 'Un balneario limpio es responsabilidad de todos. Cuidemos nuestro río.',
  },
  {
    titulo: 'Chapeo de la calle Joaquín Lorié', fecha: '2026-12-21', lugar: 'Calle Joaquín Lorié',
    descripcion: 'Chapeo de la calle Joaquín Lorié y limpieza de los plásticos desde la autopista Duarte hasta la garita.',
  },
];
for (const a of ACTIVIDADES) {
  if (await db.get('SELECT id FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [a.titulo, a.fecha])) {
    console.log('• ya estaba en la agenda:', a.titulo); continue;
  }
  await db.run(
    "INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion) VALUES (?, 'otra', ?, NULL, NULL, ?, ?)",
    [a.titulo, a.fecha, a.lugar, a.descripcion],
  );
  console.log('✓ agenda:', a.fecha, a.titulo);
}
await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
