// Villa Lola, DENTRO del proyecto (km 29), EN EVALUACIÓN (6-dic-2026).
// Carlos: «los fines de semana preparan comidas y platos del día y alquileres
// de cabañas». El teléfono sale de internet (Foursquare): falta confirmarlo.
// Mientras esté «en evaluación» solo la ve la oficina: los vecinos no la ven
// y no se envía ningún aviso. Solo se crea si no existe (no pisa cambios).
import db from './db.js';

const NOMBRE = 'Villa Lola';
if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [NOMBRE])) {
  console.log(`• ${NOMBRE} ya está en el directorio. No se hace nada.`);
  process.exit(0);
}
await db.run(
  `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, horario, estado, recomendado_por, notas_internas)
   VALUES (?, ?, ?, ?, ?, ?, ?, 'en_evaluacion', ?, ?)`,
  [
    NOMBRE, null, '829-537-0028', null, 'comida,hospedaje',
    'Dentro de Lomas Lindas. Los fines de semana preparan comidas y plato del día. '
      + 'Alquiler de cabañas (villas) para tus visitas, y pasadía con piscina.',
    'Fines de semana y días feriados',
    'Carlos Robles (presidente, 6-dic-2026)',
    'POR CONFIRMAR antes de aprobar: 1) el teléfono (sale de Foursquare como «Exclusive Villa Lola») '
      + 'y si tiene WhatsApp; 2) horario de la cocina y si llevan la comida a las casas; '
      + '3) contacto para alquilar las cabañas. En internet: TikTok @villalolaoficial (pasadía sábados, '
      + 'domingos y feriados, 10:30 a. m. a 6:00 p. m.). Cuando se confirme, cambiar a «Aprobado».',
  ]
);
console.log(`✓ proveedor en evaluación: ${NOMBRE}`);
process.exit(0);
