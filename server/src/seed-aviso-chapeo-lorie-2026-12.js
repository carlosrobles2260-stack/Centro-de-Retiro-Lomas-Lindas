// Aviso «Chapeo de la calle Joaquín Lorié» (grupo de la Directiva, 20 y 21-dic-2026:
// esta semana se chapea la Lorié y se limpian los plásticos desde la autopista
// Duarte hasta la garita; lo gestiona Frank Abreu). Carlos pidió agregarlo el
// 22-dic-2026. Vigente hasta el domingo 27-dic.
// No manda notificaciones. Una sola vez (marca): si la oficina lo borra, no reaparece.
// Uso: docker compose exec -T server node src/seed-aviso-chapeo-lorie-2026-12.js
import db from './db.js';

const MARCA = 'aviso_chapeo_lorie_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• aviso del chapeo de la Lorié ya cargado antes. No se hace nada.');
  process.exit(0);
}
const AVISO = {
  titulo: 'Chapeo de la calle Joaquín Lorié',
  mensaje: 'Esta semana se está chapeando la calle Joaquín Lorié y limpiando los plásticos desde la autopista '
    + 'Duarte hasta la garita. Tengan precaución al pasar por donde estén trabajando.',
  vigente_hasta: '2026-12-27',
};
if (await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [AVISO.titulo])) {
  console.log('• el aviso ya existía:', AVISO.titulo);
} else {
  await db.run("INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta) VALUES (?, ?, 'informativo', ?)",
    [AVISO.titulo, AVISO.mensaje, AVISO.vigente_hasta]);
  console.log('✓ aviso:', AVISO.titulo);
}
await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
