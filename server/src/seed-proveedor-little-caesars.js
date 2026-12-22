// Little Caesars Los Alcarrizos, EN EVALUACIÓN (6-dic-2026), a pedido de
// Carlos. Está en la autopista Duarte km 14 (Tienda Garrido): falta confirmar
// que hace delivery hasta Lomas Lindas. Mientras esté «en evaluación» solo la
// ve la oficina: los vecinos no la ven y no se envía ningún aviso.
// Solo se crea si no existe (no pisa cambios de la oficina).
import db from './db.js';

const NOMBRE = 'Little Caesars Los Alcarrizos';
if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [NOMBRE])) {
  console.log(`• ${NOMBRE} ya está en el directorio. No se hace nada.`);
  process.exit(0);
}
await db.run(
  `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, horario, estado, recomendado_por, notas_internas)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'en_evaluacion', ?, ?)`,
  [
    NOMBRE, null, '809-786-5519', '829-246-5526', 'comida',
    'Pizzería en la autopista Duarte km 14 (Tienda Garrido), Los Alcarrizos. Pedidos por WhatsApp.',
    'Lunes a miércoles 10:00 a. m. a 10:00 p. m.; jueves a domingo 10:00 a. m. a 11:00 p. m.',
    'Carlos Robles (búsqueda en internet, 6-dic-2026)',
    'POR CONFIRMAR antes de aprobar: 1) los números (teléfono según Restaurant Guru, WhatsApp según '
      + 'UbícaloRD; las fuentes no coinciden del todo); 2) que hace delivery hasta Lomas Lindas '
      + '(el local está en el km 14) y el costo del envío; 3) el horario. '
      + 'Cuando se confirme, corregir lo que haga falta y cambiar a «Aprobado».',
  ]
);
console.log(`✓ proveedor en evaluación: ${NOMBRE}`);
process.exit(0);
