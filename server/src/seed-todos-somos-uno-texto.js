// «Todos Somos Uno»: ajuste del texto que sugirió María Isabel (11-dic-2026,
// aprobado por Carlos): se quita «Pensemos como pensemos, nos une el mismo amor
// por este lugar» y se cierra con «trabajando por mejorar nuestra comunidad».
// Cambia el aviso del Inicio y la historia en «Actividades realizadas» solo si
// todavía tienen la frase vieja (no pisa otras ediciones de la oficina).
// No manda notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-todos-somos-uno-texto.js
import db from './db.js';

const MARCA = 'todos_somos_uno_texto_2026_12_11';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• El texto de «Todos Somos Uno» ya se ajustó antes. No se hace nada.');
  process.exit(0);
}

const CAMBIOS = [
  ['Pensemos como pensemos, nos une el mismo amor por este lugar, y cada calle que mejora, mejora el hogar de todos.',
    'Cada calle que mejora, mejora el hogar de todos, y así seguimos trabajando juntos por mejorar nuestra comunidad.'],
  ['Pensemos como pensemos, nos une el mismo amor por este lugar.',
    'Seguimos trabajando juntos por mejorar nuestra comunidad.'],
];
const ajustar = (t) => CAMBIOS.reduce((acc, [viejo, nuevo]) => acc.split(viejo).join(nuevo), String(t || ''));

const aviso = await db.get("SELECT id, mensaje FROM avisos_seguridad WHERE titulo = '🎄 En Lomas Lindas Todos Somos Uno'");
if (aviso && /Pensemos como pensemos/.test(aviso.mensaje || '')) {
  await db.run('UPDATE avisos_seguridad SET mensaje = ? WHERE id = ?', [ajustar(aviso.mensaje), aviso.id]);
  console.log('↻ aviso «Todos Somos Uno»: texto ajustado');
} else {
  console.log('• El aviso no tiene la frase vieja (no se toca).');
}

const doc = await db.get("SELECT id, contenido FROM documentos WHERE categoria = 'actividades' AND titulo LIKE '🎄 En Lomas Lindas Todos Somos Uno%'");
if (doc && /Pensemos como pensemos/.test(doc.contenido || '')) {
  await db.run('UPDATE documentos SET contenido = ? WHERE id = ?', [ajustar(doc.contenido), doc.id]);
  console.log('↻ Actividades realizadas «Todos Somos Uno»: texto ajustado');
} else {
  console.log('• La historia no tiene la frase vieja (no se toca).');
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
