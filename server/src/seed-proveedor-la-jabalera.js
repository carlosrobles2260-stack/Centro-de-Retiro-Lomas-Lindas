// La Jabalera (Asadero La Jabalera), restaurante cerca del proyecto, EN
// EVALUACIÓN y SIN NÚMERO por ahora (Carlos, 6-dic-2026). En internet solo
// aparece su registro de nombre comercial (2025): carnes asadas, comidas,
// restaurante y bar. Solo la ve la oficina; no se envía ningún aviso.
// Para aprobarla hace falta un teléfono o WhatsApp.
// Solo se crea si no existe (no pisa cambios de la oficina).
import db from './db.js';

const NOMBRE = 'La Jabalera';
if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [NOMBRE])) {
  console.log(`• ${NOMBRE} ya está en el directorio. No se hace nada.`);
  process.exit(0);
}
await db.run(
  `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, estado, recomendado_por, notas_internas)
   VALUES (?, ?, ?, ?, ?, ?, 'en_evaluacion', ?, ?)`,
  [
    NOMBRE, null, null, null, 'comida',
    'Asadero cerca de Lomas Lindas: carnes asadas y comidas, restaurante y bar.',
    'Carlos Robles (presidente, 6-dic-2026)',
    'FALTA EL NÚMERO: conseguir teléfono o WhatsApp (sin eso no se puede aprobar). Confirmar también '
      + 'dirección, horario y si hace delivery al proyecto. En internet solo aparece su registro de nombre '
      + 'comercial «Asadero La Jabalera» (NegociosDO, 2025).',
  ]
);
console.log(`✓ proveedor en evaluación (sin número): ${NOMBRE}`);
process.exit(0);
