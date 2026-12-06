// Masajista: Elizabeth Shepard de Sepúlveda (contacto que pasó Carlos,
// 6-dic-2026; en su agenda figura «Lomas Lindas»). EN EVALUACIÓN: es una
// persona particular y falta confirmar con ella que quiere aparecer en el
// directorio con su número, qué servicios ofrece y su horario. Solo la ven la
// oficina y los miembros de la Directiva; no se envía ningún aviso.
// Solo se crea si no existe (no pisa cambios de la oficina).
import db from './db.js';

const NOMBRE = 'Elizabeth Shepard de Sepúlveda';
if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [NOMBRE])) {
  console.log(`• ${NOMBRE} ya está en el directorio. No se hace nada.`);
  process.exit(0);
}
await db.run(
  `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, estado, recomendado_por, notas_internas)
   VALUES (?, ?, ?, ?, ?, ?, 'en_evaluacion', ?, ?)`,
  [
    NOMBRE, 'Elizabeth', '809-481-4343', '809-481-4343', 'masajes',
    'Masajes. Escríbele por WhatsApp para pedir cita.',
    'Carlos Robles (presidente, 6-dic-2026)',
    'POR CONFIRMAR con ella antes de aprobar: 1) que está de acuerdo en aparecer en el directorio con '
      + 'su número; 2) qué tipos de masaje ofrece y si va a domicilio dentro del residencial; 3) horario. '
      + 'Número tomado del contacto que pasó Carlos (figura como «Lomas Lindas»).',
  ]
);
console.log(`✓ proveedor en evaluación: ${NOMBRE}`);
process.exit(0);
