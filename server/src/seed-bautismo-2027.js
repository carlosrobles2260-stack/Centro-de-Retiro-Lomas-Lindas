// Bautismo en la capilla (flyer publicado en el grupo ASOPROLOLI el
// 7-dic-2026; Carlos pidió cargarlo el 11-dic-2026):
//   - Agenda: cursillo prebautismal el sábado 9 de enero de 2027 y bautismo
//     el domingo 10 de enero de 2027, en la Capilla La Transfiguración (el
//     flyer no dice la hora: la oficina la completa cuando se sepa).
//   - Aviso vigente: los documentos se entregan en la oficina antes del
//     sábado 12 de diciembre de 2026.
// Tema «religión» (no les llega a quienes lo desactivaron en su perfil).
// No manda la notificación de «actividad nueva» (los seeds no notifican);
// los recordatorios de víspera y del mismo día sí salen solos.
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparece si se borra.
// Uso: docker compose exec -T server node src/seed-bautismo-2027.js
import db from './db.js';

const MARCA = 'bautismo_enero_2027';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• bautismo de enero 2027 ya cargado antes. No se hace nada.');
  process.exit(0);
}

const LUGAR = 'Capilla La Transfiguración';
const DETALLE = 'Para niños y familiares menores de siete (7) años. Los propietarios interesados deben pasar por la oficina '
  + 'a informarse y entregar la documentación antes del sábado 12 de diciembre de 2026.';

const ACTIVIDADES = [
  {
    titulo: 'Cursillo prebautismal', tipo: 'reunion', fecha: '2027-01-09',
    descripcion: 'Cursillo para padres y padrinos del bautismo del domingo 10 de enero. ' + DETALLE,
  },
  {
    titulo: 'Bautismo en la capilla', tipo: 'misa', fecha: '2027-01-10',
    descripcion: 'Sacramento del Bautismo. ' + DETALLE + ' El cursillo prebautismal es el sábado 9 de enero.',
  },
];
for (const a of ACTIVIDADES) {
  if (await db.get('SELECT id FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [a.titulo, a.fecha])) {
    console.log('• ya estaba en la agenda:', a.titulo);
    continue;
  }
  await db.run(
    "INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, tema) VALUES (?, ?, ?, NULL, NULL, ?, ?, 'religion')",
    [a.titulo, a.tipo, a.fecha, LUGAR, a.descripcion]
  );
  console.log('✓ agenda:', a.fecha, a.titulo);
}

const AVISO = {
  titulo: 'Bautismo del 10 de enero: entrega de documentos',
  mensaje: 'El domingo 10 de enero de 2027 habrá bautismo en la Capilla La Transfiguración (cursillo prebautismal el sábado 9). '
    + 'Si quieres bautizar a tus hijos o familiares menores de 7 años, pasa por la oficina a informarte y entrega los documentos '
    + 'antes del sábado 12 de diciembre.',
  vigente_hasta: '2026-12-12',
};
if (await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [AVISO.titulo])) {
  console.log('• el aviso ya existía:', AVISO.titulo);
} else {
  await db.run("INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta, tema) VALUES (?, ?, 'informativo', ?, 'religion')",
    [AVISO.titulo, AVISO.mensaje, AVISO.vigente_hasta]);
  console.log('✓ aviso:', AVISO.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
