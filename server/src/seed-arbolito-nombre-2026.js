// «Encendido del nacimiento» (sábado 12-dic-2026) pasa a llamarse «Encendido
// del arbolito de Navidad» (pedido de Carlos, 12-dic-2026), en los dos sitios
// donde sale, para que la foto siga unida a la actividad:
//   - Agenda: el título y su descripción; y en la misa de ese mismo día,
//     «encendido del nacimiento» → «encendido del arbolito de Navidad».
//   - «📸 Actividades realizadas»: el título y la descripción de la foto.
// No manda notificaciones. Una sola vez (marca): no pisa ediciones posteriores.
// Uso: docker compose exec -T server node src/seed-arbolito-nombre-2026.js
import db from './db.js';

const MARCA = 'arbolito_nombre_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• nombre del encendido del arbolito ya cambiado antes. No se hace nada.');
  process.exit(0);
}

const NUEVO = 'Encendido del arbolito de Navidad';
const cambiarTexto = (t) => String(t || '')
  .replace(/encendido del nacimiento navideño/gi, (m) => (m[0] === 'E' ? NUEVO : 'encendido del arbolito de Navidad'))
  .replace(/encendido del nacimiento/gi, (m) => (m[0] === 'E' ? NUEVO : 'encendido del arbolito de Navidad'));

// 1) Agenda del 12-dic-2026.
const delDia = await db.all("SELECT id, titulo, descripcion FROM actividades_programadas WHERE fecha = '2026-12-12'");
for (const a of delDia) {
  const titulo = a.titulo === 'Encendido del nacimiento' ? NUEVO : a.titulo;
  const descripcion = cambiarTexto(a.descripcion) || null;
  if (titulo !== a.titulo || descripcion !== (a.descripcion || null)) {
    await db.run('UPDATE actividades_programadas SET titulo = ?, descripcion = ? WHERE id = ?', [titulo, descripcion, a.id]);
    console.log(`↻ agenda 2026-12-12: ${a.titulo}${titulo !== a.titulo ? ` → ${titulo}` : ' (descripción)'}`);
  }
}

// 2) Foto en «Actividades realizadas».
const doc = await db.get("SELECT id FROM documentos WHERE categoria = 'actividades' AND titulo = 'Encendido del nacimiento navideño'");
if (doc) {
  await db.run('UPDATE documentos SET titulo = ?, descripcion = ? WHERE id = ?',
    [NUEVO, 'El arbolito de Navidad y el nacimiento, con sus luces, encendidos el sábado 12 de diciembre de 2026.', doc.id]);
  console.log('↻ Actividades realizadas: Encendido del nacimiento navideño →', NUEVO);
} else {
  console.log('• la foto no está con el nombre anterior (no se toca).');
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
