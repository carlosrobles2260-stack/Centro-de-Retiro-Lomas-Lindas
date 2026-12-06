// Aprobar Villa Lola en el directorio (6-dic-2026). Carlos confirmó que el
// teléfono 829-537-0028 es correcto. Una sola vez (marca) y solo si sigue
// «en evaluación»: si la oficina la cambia después, no se vuelve a tocar.
// No envía avisos a nadie.
import db from './db.js';

const MARCA = 'aprobar_villa_lola_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• Villa Lola ya se aprobó antes. No se hace nada.');
  process.exit(0);
}
const p = await db.get('SELECT id, estado, notas_internas FROM proveedores_servicio WHERE nombre = ?', ['Villa Lola']);
if (!p) {
  console.log('• Villa Lola no está en el directorio todavía. Se intentará en el próximo despliegue.');
  process.exit(0);
}
if (p.estado === 'en_evaluacion') {
  const nota = 'APROBADA el 6-dic-2026: Carlos Robles (presidente) confirmó el teléfono 829-537-0028. '
    + 'Falta: WhatsApp, horario de la cocina, si llevan comida a las casas y contacto de las cabañas.';
  await db.run("UPDATE proveedores_servicio SET estado = 'aprobado', notas_internas = ? WHERE id = ?", [nota, p.id]);
  console.log('✓ Villa Lola aprobada');
} else {
  console.log(`• Villa Lola está «${p.estado}»: no se cambia.`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
