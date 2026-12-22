// Datos del grupo de avisos de WhatsApp «ASOPROLOLI» (lectura del 4-dic-2026,
// mensajes del 30-oct al 4-dic, todos de la presidenta). Carlos pidió cargarlos.
// - Agenda: primera convocatoria de la asamblea (15-nov, sin quórum → cancelada);
//   completa hora y lugar de la segunda convocatoria (29-nov) y de la misa del 6-dic.
// - Actividades realizadas: la foto de la juramentación estaba fechada el 15-nov,
//   día en que no hubo asamblea; pasa al 29-nov, cuando se eligió la Junta.
// - Avisos vigentes (Inicio): ampliación del acueducto, normas de convivencia para
//   las fiestas y uso del área de bote de poda.
// No manda notificaciones. Una sola vez (marca): no pisa ediciones de la oficina.
// Uso: docker compose exec -T server node src/seed-asoprololi-dic-2026.js
import db from './db.js';

const MARCA = 'asoprololi_whatsapp_dic_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• datos del grupo ASOPROLOLI ya cargados antes. No se hace nada.');
  process.exit(0);
}

// 1) Primera convocatoria: se convocó pero no se celebró.
const PRIMERA = {
  titulo: 'Asamblea eleccionaria (primera convocatoria)',
  tipo: 'asamblea', fecha: '2026-11-15', hora: '10:00', lugar: 'Oficina del proyecto',
  descripcion: 'Asamblea Anual Ordinaria y elección de la Junta Directiva 2026-2028, con las planchas 1 y 2 inscritas. '
    + 'No se celebró por falta de quórum; se hizo en segunda convocatoria el domingo 29 de noviembre.',
};
if (await db.get('SELECT id FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [PRIMERA.titulo, PRIMERA.fecha])) {
  console.log('• ya estaba en la agenda:', PRIMERA.titulo);
} else {
  await db.run(
    'INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, cancelada) VALUES (?, ?, ?, ?, NULL, ?, ?, 1)',
    [PRIMERA.titulo, PRIMERA.tipo, PRIMERA.fecha, PRIMERA.hora, PRIMERA.lugar, PRIMERA.descripcion]
  );
  console.log('✓ agenda (cancelada):', PRIMERA.fecha, PRIMERA.titulo);
}

// 2) Completar hora y lugar, solo si la oficina aún no los puso.
const COMPLETAR = [
  {
    titulo: 'Asamblea de elecciones de la Junta Directiva 2026-2028', fecha: '2026-11-29',
    hora: '10:00', lugar: 'Área verde de la oficina del proyecto',
    descripcion: 'Segunda convocatoria de la asamblea eleccionaria de ASOPROLOLI (la primera, del 15 de noviembre, '
      + 'no tuvo quórum). Asistieron unos 90 propietarios y ganó la plancha 1. '
      + 'Junta Directiva electa: María Isabel Núñez (presidenta), Gustavo Ortiz (vicepresidente), '
      + 'Joel Lantigua (secretario), Francisco Abreu (tesorero), y Ernesto Jansen, Alejandro Meneses '
      + 'y Orlando Núñez (vocales).',
  },
  {
    titulo: 'Misa del primer domingo', fecha: '2026-12-06', nuevoTitulo: 'Misa dominical (segundo domingo de Adviento)',
    hora: '11:00', lugar: 'Capilla La Transfiguración',
    descripcion: 'Se reanudan las misas de los domingos a las 11:00 a. m., que se suspendieron el 29 de noviembre por la asamblea.',
  },
];
for (const c of COMPLETAR) {
  const fila = await db.get('SELECT id, hora FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [c.titulo, c.fecha]);
  if (!fila) { console.log('• no está en la agenda (no se toca):', c.titulo); continue; }
  if (fila.hora) { console.log('• ya tenía hora, la dejó la oficina (no se toca):', c.titulo); continue; }
  await db.run('UPDATE actividades_programadas SET titulo = ?, hora = ?, lugar = ?, descripcion = ? WHERE id = ?',
    [c.nuevoTitulo || c.titulo, c.hora, c.lugar, c.descripcion, fila.id]);
  console.log('↻ agenda completada:', c.fecha, c.nuevoTitulo || c.titulo);
}

// 3) La foto de la juramentación va con la asamblea que eligió a la Junta.
const r = await db.run(
  "UPDATE documentos SET fecha = '2026-11-29' WHERE categoria = 'actividades' AND titulo = ? AND fecha = '2026-11-15'",
  ['Juramentación de la Junta Directiva 2026-2028']
);
console.log(r?.changes ? '↻ foto de la juramentación pasada al 29-nov' : '• foto de la juramentación sin cambios');

// 4) Avisos vigentes del Inicio.
const AVISOS = [
  // El Inicio muestra los 2 avisos más recientes: el acueducto se carga de último para que salga primero.
  {
    titulo: 'Área de bote de poda (calle Joaquín Lorié)',
    mensaje: 'El área de la calle Joaquín Lorié es solo para restos de poda de jardines. Está prohibido botar ahí '
      + 'escombros de construcción, fundas plásticas u otros desechos que no sean biodegradables.',
    vigente_hasta: '2026-12-31',
  },
  {
    titulo: 'Normas de convivencia para las fiestas de fin de año',
    mensaje: 'Si vas a recibir visitas: avisa a la oficina el día, la hora y los datos de tus invitados. '
      + 'No obstruyan las vías al estacionar los vehículos. Envuelvan la basura y recojan las botellas; '
      + 'no las dejen en áreas verdes ni en solares. Controlen el ruido y el volumen de la música, '
      + 'y terminen las fiestas a una hora prudente.',
    vigente_hasta: '2027-01-06',
  },
  {
    titulo: 'Ampliación del acueducto de Lomas Lindas',
    mensaje: 'La CAASD abrió el proceso de comparación de precios CAASD-CCC-CP-2026-0020 para ampliar el acueducto '
      + 'de Lomas Lindas (Pedro Brand), con un presupuesto estimado de RD$71,758,776 y certificado de apropiación '
      + 'presupuestaria del 1 de diciembre de 2026. Las ofertas se reciben hasta el martes 15 de diciembre de 2026 '
      + 'a las 12:00 p. m.',
    vigente_hasta: '2026-12-31',
  },
];
for (const a of AVISOS) {
  if (await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [a.titulo])) { console.log('• el aviso ya existía:', a.titulo); continue; }
  await db.run("INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta) VALUES (?, ?, 'informativo', ?)",
    [a.titulo, a.mensaje, a.vigente_hasta]);
  console.log('✓ aviso:', a.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
