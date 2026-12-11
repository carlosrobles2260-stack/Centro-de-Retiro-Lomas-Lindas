// «En Lomas Lindas Todos Somos Uno» (pedido de Carlos, 11-dic-2026):
// reconocimiento navideño a los vecinos que arreglaron sus calles con pala y
// camiones de material el 7 y el 9 de diciembre de 2026 (lectura de WhatsApp
// de la Directiva). Texto aprobado por Carlos.
//   - Portal → «📸 Actividades realizadas» (fecha 7-dic-2026). Las fotos las
//     sube la oficina desde Documentos, en la misma categoría y fecha.
//   - Aviso corto en el Inicio hasta el 6-ene-2027 (tema general: sin las
//     palabras que lo marcarían como «política»).
// No manda notificaciones. Una sola vez (marca): no pisa ediciones de la
// oficina ni reaparece si se borra.
// Uso: docker compose exec -T server node src/seed-todos-somos-uno-2026.js
import db from './db.js';

const MARCA = 'todos_somos_uno_dic_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• «Todos Somos Uno» ya cargado antes. No se hace nada.');
  process.exit(0);
}

const TITULO = '🎄 En Lomas Lindas Todos Somos Uno: vecinos que embellecen sus calles';
const CONTENIDO = [
  'En esta Navidad queremos reconocer con alegría el esfuerzo de un grupo de vecinos que, por iniciativa propia, se organizó para mejorar sus calles.',
  'El 7 y el 9 de diciembre, los señores Reyes García, Pablo Santana y Yurian Sánchez, junto a otros vecinos, contrataron una pala y camiones de material para nivelar y arreglar las calles de su sector. Lo hicieron con su propio esfuerzo y, además, invitaron a otros propietarios a sumarse.',
  'Como ellos mismos dijeron: «para trabajar no hay que ser directiva; Lomas Lindas somos todos». La Junta Directiva comparte ese sentimiento y les da las gracias de corazón. Pensemos como pensemos, nos une el mismo amor por este lugar, y cada calle que mejora, mejora el hogar de todos.',
  'Que este espíritu de unión y de servicio nos acompañe en estas fiestas y en el año que viene. Las puertas de la Asociación y de sus comisiones están abiertas para todos los vecinos que quieran sumar sus manos: juntos llegamos más lejos.',
  '¡Feliz Navidad, Lomas Lindas! 🎄✨\nEn Lomas Lindas Todos Somos Uno.',
].join('\n\n');

if (await db.get("SELECT id FROM documentos WHERE categoria = 'actividades' AND titulo = ?", [TITULO])) {
  console.log('• ya estaba en Actividades realizadas:', TITULO);
} else {
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, contenido, fecha, publicado) VALUES (?, 'actividades', ?, ?, '2026-12-07', 1)",
    [TITULO, 'Vecinos que, con su propio esfuerzo, arreglaron las calles de su sector. ¡Gracias!', CONTENIDO]
  );
  console.log('✓ Actividades realizadas:', TITULO);
}

const AVISO = {
  titulo: '🎄 En Lomas Lindas Todos Somos Uno',
  mensaje: 'Gracias a los vecinos Reyes García, Pablo Santana y Yurian Sánchez, que junto a otros propietarios arreglaron con su propio esfuerzo las calles de su sector. '
    + 'Pensemos como pensemos, nos une el mismo amor por este lugar. ¡Feliz Navidad, Lomas Lindas! Lee la historia completa en «📸 Actividades realizadas».',
  vigente_hasta: '2027-01-06',
};
if (await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [AVISO.titulo])) {
  console.log('• el aviso ya existía:', AVISO.titulo);
} else {
  await db.run("INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta, tema) VALUES (?, ?, 'informativo', ?, NULL)",
    [AVISO.titulo, AVISO.mensaje, AVISO.vigente_hasta]);
  console.log('✓ aviso:', AVISO.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
