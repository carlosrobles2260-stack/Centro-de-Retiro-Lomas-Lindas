// Servicios de la masajista Elizabeth Shepard de Sepúlveda (Carlos,
// 6-dic-2026): va a domicilio; masaje de relajación y masaje deportivo
// (descarga muscular, para quienes hacen ejercicio fuerte). Una sola vez
// (marca): si la oficina edita la tarjeta después, no se pisa. Sin avisos.
import db from './db.js';

const MARCA = 'masajista_servicios_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• Los servicios de la masajista ya se cargaron antes. No se hace nada.');
  process.exit(0);
}
const p = await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', ['Elizabeth Shepard de Sepúlveda']);
if (!p) {
  console.log('• La masajista no está en el directorio todavía. Se intentará en el próximo despliegue.');
  process.exit(0);
}
const descripcion = 'Masajes a domicilio dentro del residencial: '
  + '💆 masaje de relajación y 🏋️ masaje deportivo de descarga muscular '
  + '(para quienes hacen ejercicio fuerte o pesas: alivia la fatiga y la tensión de los músculos). '
  + 'Escríbele por WhatsApp para pedir cita.';
const nota = 'APROBADA el 6-dic-2026: Carlos Robles (presidente) confirmó que ella misma dio el dato '
  + 'para el directorio (809-481-4343). Va a domicilio; relajación y deportivo (descarga muscular). '
  + 'Falta: horario.';
await db.run('UPDATE proveedores_servicio SET descripcion = ?, notas_internas = ? WHERE id = ?', [descripcion, nota, p.id]);
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log('✓ Masajista: servicios actualizados');
process.exit(0);
