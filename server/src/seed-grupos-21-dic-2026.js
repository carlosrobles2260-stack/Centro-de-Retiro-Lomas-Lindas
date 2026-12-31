// Agenda y avisos de los grupos de WhatsApp «ASOPROLOLI» y «Directiva 2024 - 2026»
// (lectura del 21-dic-2026, mensajes del 11 al 21-dic). Carlos pidió actualizar
// las actividades y novedades de la app.
// - Agenda:
//   · Afiche oficial del 15-dic: la Capilla La Transfiguración cierra sus
//     actividades hasta el domingo 3-ene-2027 → las misas del 20, 24 y 27-dic en
//     la capilla quedan «Canceladas» (siguen en la agenda, tachadas, y no salen
//     sus recordatorios).
//   · Se agrega el brindis de Navidad con los empleados (19-dic, ya pasó).
// - Avisos (Inicio → «Avisos vigentes»): capilla cerrada, chapeo del balneario
//   del río; las normas de las fiestas dicen ahora
//   «antes de las 12 de la medianoche» y el bote de poda pide verter lo más al
//   fondo (solo si la oficina no cambió esos textos).
// Lo que solo se habló dentro de la Directiva (chapeo de la Lorié, basura
// detenida, boda del 27-dic) no se carga hasta que Carlos lo confirme.
// No manda notificaciones. Una sola vez (marca): no pisa ediciones de la oficina.
// Uso: docker compose exec -T server node src/seed-grupos-21-dic-2026.js
import db from './db.js';

const MARCA = 'grupos_whatsapp_21_dic_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• agenda y avisos del 21-dic ya cargados antes. No se hace nada.');
  process.exit(0);
}

// 1) Misas en la capilla del 20, 24 y 27-dic: canceladas.
const CIERRE = 'No hay misa en la capilla: con el encendido del nacimiento quedaron cerradas las actividades de la '
  + 'Capilla La Transfiguración hasta el domingo 3 de enero de 2027. La Junta invita a participar de las '
  + 'celebraciones de la parroquia San Pedro Claver.';
for (const fecha of ['2026-12-20', '2026-12-24', '2026-12-27']) {
  const misas = await db.all(
    "SELECT id, titulo FROM actividades_programadas WHERE fecha = ? AND tipo = 'misa' AND cancelada = 0 AND (lugar IS NULL OR LOWER(lugar) LIKE '%capilla%')",
    [fecha],
  );
  if (!misas.length) { console.log('• no había misa activa en la capilla el', fecha); continue; }
  for (const m of misas) {
    await db.run('UPDATE actividades_programadas SET cancelada = 1, descripcion = ? WHERE id = ?', [CIERRE, m.id]);
    console.log('↻ agenda: cancelada', fecha, m.titulo);
  }
}

// 2) Brindis de Navidad con los empleados (ya pasó).
const BRINDIS = {
  titulo: 'Brindis de Navidad con los empleados',
  fecha: '2026-12-19', hora: '10:30',
  descripcion: 'Compartir navideño con los empleados del proyecto, con entrega de canastas navideñas y de la regalía '
    + 'pascual. La Junta Directiva agradece a los propietarios que colaboraron con artículos para las canastas y con '
    + 'donaciones para el personal.',
};
if (await db.get('SELECT id FROM actividades_programadas WHERE titulo = ? AND fecha = ?', [BRINDIS.titulo, BRINDIS.fecha])) {
  console.log('• ya estaba en la agenda:', BRINDIS.titulo);
} else {
  await db.run(
    "INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion) VALUES (?, 'social', ?, ?, NULL, NULL, ?)",
    [BRINDIS.titulo, BRINDIS.fecha, BRINDIS.hora, BRINDIS.descripcion],
  );
  console.log('✓ agenda:', BRINDIS.fecha, BRINDIS.titulo);
}

// 3) Textos de avisos ya cargados: solo si siguen como los dejó la carga anterior.
const CORREGIR = [
  {
    titulo: 'Normas de convivencia para las fiestas de fin de año',
    viejo: 'y terminen las fiestas a una hora prudente.',
    nuevo: 'y terminen las actividades antes de las 12 de la medianoche.',
  },
  {
    titulo: 'Área de bote de poda (calle Joaquín Lorié)',
    viejo: 'otros desechos que no sean biodegradables.',
    nuevo: 'otros desechos que no sean biodegradables. Viertan los restos de poda lo más al fondo posible, '
      + 'para que caigan al despeñadero y no se acumulen en la entrada del área.',
  },
];
for (const c of CORREGIR) {
  const a = await db.get('SELECT id, mensaje FROM avisos_seguridad WHERE titulo = ?', [c.titulo]);
  if (!a || !String(a.mensaje).endsWith(c.viejo)) { console.log('• aviso sin cambios (no estaba o la oficina lo editó):', c.titulo); continue; }
  await db.run('UPDATE avisos_seguridad SET mensaje = ? WHERE id = ?', [String(a.mensaje).slice(0, -c.viejo.length) + c.nuevo, a.id]);
  console.log('↻ aviso:', c.titulo);
}

// 4) Avisos nuevos. El Inicio muestra primero los más recientes: la capilla va de último.
const AVISOS = [
  {
    titulo: 'Chapeo y limpieza del balneario del río',
    mensaje: 'Se hizo el chapeo y la limpieza del balneario del río. Ayúdennos a mantenerlo: recojan todos sus '
      + 'residuos (botellas, plásticos, restos de comida y bebidas), pónganlos en fundas y échenlos en los '
      + 'zafacones destinados para ello. Un balneario limpio es responsabilidad de todos. Cuidemos nuestro río.',
    vigente_hasta: '2027-01-15',
  },
  {
    titulo: 'Capilla cerrada hasta el 3 de enero',
    mensaje: 'Con el encendido del nacimiento del 12 de diciembre quedaron cerradas las actividades de la Capilla '
      + 'La Transfiguración hasta el domingo 3 de enero de 2027: no hay misas en la capilla el 20, el 24 ni el '
      + '27 de diciembre. Están todos invitados a las celebraciones de la parroquia San Pedro Claver. '
      + '¡Feliz Navidad!',
    vigente_hasta: '2027-01-03',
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
