// Aviso del acueducto, más claro: que la CAASD APROBÓ la ampliación (certificado
// de apropiación presupuestaria del 1-dic-2026 y licitación abierta). Carlos no lo
// reconocía con el título anterior («Ampliación del acueducto de Lomas Lindas»).
// Solo cambia el aviso si la oficina no lo editó (mismo título y mensaje).
// Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-aviso-acueducto-aprobado.js
import db from './db.js';

const MARCA = 'aviso_acueducto_aprobado_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• aviso del acueducto ya actualizado antes. No se hace nada.');
  process.exit(0);
}

const ANTES = 'Ampliación del acueducto de Lomas Lindas';
const TITULO = 'La CAASD aprobó la ampliación del acueducto de Lomas Lindas';
const MENSAJE = 'La CAASD aprobó la ampliación del acueducto de Lomas Lindas (Pedro Brand): el 1 de diciembre de 2026 '
  + 'emitió el certificado de apropiación presupuestaria, con un presupuesto estimado de RD$71,758,776, y abrió '
  + 'la licitación por comparación de precios CAASD-CCC-CP-2026-0020. Las empresas pueden presentar sus ofertas '
  + 'hasta el martes 15 de diciembre de 2026 a las 12:00 p. m.';

const fila = await db.get('SELECT id, mensaje FROM avisos_seguridad WHERE titulo = ? AND activo = 1', [ANTES]);
if (!fila) {
  console.log('• no está el aviso anterior (o la oficina lo cambió): no se toca');
} else if (!String(fila.mensaje).startsWith('La CAASD abrió el proceso de comparación de precios')) {
  console.log('• la oficina editó el mensaje del aviso: no se toca');
} else {
  await db.run('UPDATE avisos_seguridad SET titulo = ?, mensaje = ?, vigente_hasta = ? WHERE id = ?',
    [TITULO, MENSAJE, '2027-01-15', fila.id]);
  console.log('↻ aviso actualizado:', TITULO);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
