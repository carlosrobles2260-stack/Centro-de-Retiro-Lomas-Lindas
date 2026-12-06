// Horario de la masajista Elizabeth Shepard de Sepúlveda: lunes a sábado,
// 9:00 a. m. a 5:00 p. m. (lo confirmó María Isabel Núñez, Directiva, por
// WhatsApp a Carlos, 6-dic-2026). Una sola vez (marca): si la oficina lo
// cambia después, no se pisa. Sin avisos.
import db from './db.js';

const MARCA = 'masajista_horario_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• El horario de la masajista ya se cargó antes. No se hace nada.');
  process.exit(0);
}
const p = await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', ['Elizabeth Shepard de Sepúlveda']);
if (!p) {
  console.log('• La masajista no está en el directorio todavía. Se intentará en el próximo despliegue.');
  process.exit(0);
}
const nota = 'APROBADA el 6-dic-2026: Carlos Robles (presidente) confirmó que ella misma dio el dato '
  + 'para el directorio (809-481-4343). Va a domicilio; relajación y deportivo (descarga muscular). '
  + 'Horario confirmado por María Isabel Núñez (Directiva) el 6-dic-2026.';
await db.run('UPDATE proveedores_servicio SET horario = ?, notas_internas = ? WHERE id = ?',
  ['Lunes a sábado, 9:00 a. m. a 5:00 p. m.', nota, p.id]);
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log('✓ Masajista: horario cargado');
process.exit(0);
