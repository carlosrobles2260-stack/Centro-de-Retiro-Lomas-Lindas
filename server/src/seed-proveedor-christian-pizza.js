// Christian Pizza, primera pizzería del directorio, EN EVALUACIÓN (6-dic-2026).
// Carlos buscaba dónde pedir pizza en el portal. En su Facebook dice que hace
// delivery hasta el km 22 de la autopista Duarte, pero falta confirmar que
// llega a Lomas Lindas. Mientras esté «en evaluación» solo la ve la oficina:
// los vecinos no la ven y no se envía ningún aviso. Cuando la oficina
// confirme, cambia el estado a «Aprobado» en Proveedores de servicios.
// Solo se crea si no existe (no pisa cambios de la oficina).
import db from './db.js';

const NOMBRE = 'Christian Pizza';
if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [NOMBRE])) {
  console.log(`• ${NOMBRE} ya está en el directorio. No se hace nada.`);
  process.exit(0);
}
await db.run(
  `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, estado, recomendado_por, notas_internas)
   VALUES (?, ?, ?, ?, ?, ?, 'en_evaluacion', ?, ?)`,
  [
    NOMBRE, null, '809-331-4769', '829-641-3528', 'comida',
    'Pizzería con delivery por WhatsApp en la autopista Duarte.',
    'Carlos Robles (búsqueda en internet, 6-dic-2026)',
    'POR CONFIRMAR antes de aprobar: 1) que los números siguen activos; 2) que hace delivery hasta '
      + 'Lomas Lindas (su Facebook dice «hasta el km 22»); 3) horario y costo del envío. '
      + 'Fuente: Facebook christianpizza809. Cuando se confirme, completar horario y cambiar a «Aprobado».',
  ]
);
console.log(`✓ proveedor en evaluación: ${NOMBRE}`);
process.exit(0);
