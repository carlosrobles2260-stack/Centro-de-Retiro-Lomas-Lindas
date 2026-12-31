// Agenda y avisos de diciembre de 2026, tomados del grupo de WhatsApp de la
// Directiva (lectura del 3-dic-2026). Carlos pidió cargarlos el 4-dic-2026.
// - Agenda: asamblea de elecciones (29-nov) e iluminación navideña (1-dic), ya
//   pasadas; misa del primer domingo (6-dic) y encendido del nacimiento (12-dic).
// - Aviso (Inicio → «Avisos vigentes»): la construcción se detiene del 19-dic
//   al 5-ene-2027.
// No manda la notificación de «actividad nueva» (los datos vienen de un chat
// interno; la oficina puede avisar cuando los confirme). Los recordatorios de
// víspera y del mismo día sí salen solos, como con cualquier actividad.
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparece si se borra.
// Uso: docker compose exec -T server node src/seed-agenda-diciembre-2026.js
import db from './db.js';

const MARCA = 'agenda_diciembre_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• agenda de diciembre 2026 ya cargada antes. No se hace nada.');
  process.exit(0);
}

const ACTIVIDADES = [
  {
    titulo: 'Asamblea de elecciones de la Junta Directiva 2026-2028',
    tipo: 'asamblea', fecha: '2026-11-29',
    descripcion: 'Asamblea eleccionaria de ASOPROLOLI. Asistieron unos 90 propietarios y ganó la plancha 1. '
      + 'Junta Directiva electa: María Isabel Núñez (presidenta), Gustavo Ortiz (vicepresidente), '
      + 'Joel Lantigua (secretario), Francisco Abreu (tesorero), y Ernesto Jansen, Alejandro Meneses '
      + 'y Orlando Núñez (vocales).',
  },
  {
    // Ya tiene foto en «Actividades realizadas» (misma fecha): la agenda la muestra en sus detalles.
    titulo: 'Iluminación navideña de la entrada',
    tipo: 'social', fecha: '2026-12-01', lugar: 'Portón y garita',
    descripcion: 'Instalación de las luces de Navidad en el portón y la garita de Lomas Lindas.',
  },
  {
    titulo: 'Misa del primer domingo',
    tipo: 'misa', fecha: '2026-12-06',
    descripcion: 'Misa del primer domingo del mes. Hora y lugar por confirmar.',
  },
  {
    titulo: 'Encendido del nacimiento',
    tipo: 'social', fecha: '2026-12-12',
    descripcion: 'Encendido del nacimiento navideño, con la presencia del diácono. Hora y lugar por confirmar.',
  },
];

for (const a of ACTIVIDADES) {
  const ya = await db.get('SELECT id FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [a.titulo, a.fecha]);
  if (ya) { console.log('• ya estaba en la agenda:', a.titulo); continue; }
  await db.run(
    'INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion) VALUES (?, ?, ?, NULL, NULL, ?, ?)',
    [a.titulo, a.tipo, a.fecha, a.lugar || null, a.descripcion]
  );
  console.log('✓ agenda:', a.fecha, a.titulo);
}

const AVISO = {
  titulo: 'Pausa de la construcción por las fiestas',
  mensaje: 'Las obras de construcción en Lomas Lindas se detienen el sábado 19 de diciembre de 2026 '
    + 'y se reanudan el martes 5 de enero de 2027.',
  nivel: 'informativo',
  vigente_hasta: '2027-01-05',
};
const avisoYa = await db.get('SELECT id FROM avisos_seguridad WHERE titulo = ?', [AVISO.titulo]);
if (avisoYa) {
  console.log('• el aviso ya existía:', AVISO.titulo);
} else {
  await db.run('INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta) VALUES (?, ?, ?, ?)',
    [AVISO.titulo, AVISO.mensaje, AVISO.nivel, AVISO.vigente_hasta]);
  console.log('✓ aviso:', AVISO.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
