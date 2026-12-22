// Aviso «Recogida de basura detenida» (grupo de la Directiva, 21-dic-2026: el
// motocarro de la basura se dañó y ese día no se pudo recoger). Carlos pidió
// agregarlo el 22-dic-2026. Va de último para que salga primero en el Inicio.
// Cuando lo reparen, la oficina lo quita en ☰ › Avisos de seguridad.
// No manda notificaciones. Una sola vez (marca): si la oficina lo borra, no reaparece.
// Uso: docker compose exec -T server node src/seed-aviso-basura-detenida-2026-12.js
import db from './db.js';

const MARCA = 'aviso_basura_detenida_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• aviso de la basura detenida ya cargado antes. No se hace nada.');
  process.exit(0);
}
const AVISO = {
  titulo: 'Recogida de basura detenida',
  mensaje: 'El motocarro de la recogida de basura se dañó y la recogida está detenida mientras lo reparan. '
    + 'Mientras tanto, guarden la basura en fundas bien cerradas dentro de su propiedad y no la saquen a la calle '
    + 'ni a las áreas verdes. Avisaremos cuando se reanude la recogida.',
  vigente_hasta: '2026-12-31',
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
