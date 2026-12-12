// Aprobar a la masajista Elizabeth Shepard de Sepúlveda (6-dic-2026). Carlos
// confirmó que ella misma suministró el dato para el directorio. Una sola vez
// (marca) y solo si sigue «en evaluación»: si la oficina la cambia después,
// no se vuelve a tocar. No envía avisos.
import db from './db.js';

const MARCA = 'aprobar_masajista_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• La masajista ya se aprobó antes. No se hace nada.');
  process.exit(0);
}
const p = await db.get('SELECT id, estado FROM proveedores_servicio WHERE nombre = ?', ['Elizabeth Shepard de Sepúlveda']);
if (!p) {
  console.log('• La masajista no está en el directorio todavía. Se intentará en el próximo despliegue.');
  process.exit(0);
}
if (p.estado === 'en_evaluacion') {
  const nota = 'APROBADA el 6-dic-2026: Carlos Robles (presidente) confirmó que ella misma dio el dato '
    + 'para el directorio (809-481-4343). Falta: tipos de masaje, si va a domicilio y horario.';
  await db.run("UPDATE proveedores_servicio SET estado = 'aprobado', notas_internas = ? WHERE id = ?", [nota, p.id]);
  console.log('✓ Masajista aprobada');
} else {
  console.log(`• La masajista está «${p.estado}»: no se cambia.`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
