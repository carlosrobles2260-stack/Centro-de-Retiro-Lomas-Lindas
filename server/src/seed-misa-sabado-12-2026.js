// Cambio de la misa del tercer domingo de Adviento (aviso que Carlos reenvió
// el 6-dic-2026): el domingo 13 de diciembre NO hay misa; se hace el SÁBADO 12
// a las 5:30 p. m. en la capilla y, después, el encendido del nacimiento.
//   - La misa del domingo 13 queda «Cancelada» (sigue en la agenda, tachada,
//     para que nadie llegue el domingo).
//   - Se agrega la misa del sábado 12 a las 5:30 p. m. (tema «religión»).
//   - El encendido del nacimiento (7:00 p. m.) dice que es después de la misa.
// Una sola vez (marca): no pisa ediciones de la oficina. No manda el aviso de
// «actividad nueva»; los recordatorios de siempre (un día antes y el mismo
// día) ya salen con la fecha nueva.
import db from './db.js';

const MARCA = 'misa_sabado_12_dic_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• El cambio de la misa al sábado 12 ya se aplicó antes. No se hace nada.');
  process.exit(0);
}

const LUGAR = 'Capilla La Transfiguración';

// 1) Domingo 13: cancelada.
const dom = await db.get("SELECT id FROM actividades_programadas WHERE fecha = '2026-12-13' AND tipo = 'misa' AND cancelada = 0");
if (dom) {
  await db.run('UPDATE actividades_programadas SET cancelada = 1, descripcion = ? WHERE id = ?', [
    'Este domingo NO hay misa: se adelanta al sábado 12 de diciembre a las 5:30 p. m. en la capilla, y después es el encendido del nacimiento.',
    dom.id,
  ]);
  console.log('↻ agenda: 2026-12-13 misa dominical → cancelada (pasa al sábado 12)');
} else {
  console.log('• No había misa activa el domingo 13 (no se toca).');
}

// 2) Sábado 12: misa a las 5:30 p. m. (si la oficina no la puso ya).
const sab = await db.get("SELECT id FROM actividades_programadas WHERE fecha = '2026-12-12' AND tipo = 'misa'");
if (sab) {
  console.log('• Ya había misa el sábado 12 (no se duplica).');
} else {
  await db.run(
    `INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, tema)
     VALUES (?, 'misa', '2026-12-12', '17:30', NULL, ?, ?, 'religion')`,
    [
      'Misa del tercer domingo de Adviento (adelantada al sábado)',
      LUGAR,
      'Este mes la misa del tercer domingo de Adviento es el sábado 12 a las 5:30 p. m. (el domingo 13 no hay misa). '
        + 'Al terminar, encendido del nacimiento en el área verde de la oficina, al lado de la capilla.',
    ],
  );
  console.log('✓ agenda: 2026-12-12 5:30 p. m. misa del tercer domingo de Adviento');
}

// 3) Encendido del nacimiento: después de la misa (la hora no se cambia).
const enc = await db.get("SELECT id, descripcion FROM actividades_programadas WHERE titulo = 'Encendido del nacimiento' AND fecha = '2026-12-12'");
if (enc && !/despu[eé]s de la misa/i.test(String(enc.descripcion || ''))) {
  const desc = `${String(enc.descripcion || 'Encendido del nacimiento navideño, con la presencia del diácono.').trim()} Es después de la misa de las 5:30 p. m. en la capilla.`;
  await db.run('UPDATE actividades_programadas SET descripcion = ? WHERE id = ?', [desc, enc.id]);
  console.log('↻ agenda: Encendido del nacimiento → «después de la misa de las 5:30 p. m.»');
}

await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
