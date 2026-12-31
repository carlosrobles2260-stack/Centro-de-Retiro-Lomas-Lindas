// Respuestas de la oficina (doña Aracelis) a lo que quedó por revisar del
// balance al 31/12/2026 (ver seed-balances-2026-12.js). Carlos las reenvió el
// 27-dic-2026. Cada corrección se aplica UNA sola vez (su propia marca), así
// que se pueden agregar más abajo cuando lleguen otras respuestas.
// No manda notificaciones.
// Uso: docker compose exec -T server node src/seed-oficina-balances-2026-12.js
import db from './db.js';

const pagadoDe = async (facturaId) => Number((await db.get(
  'SELECT COALESCE(SUM(monto), 0) AS s FROM pagos WHERE factura_id = ?', [facturaId])).s);

// Deja al día a un carnet: quita las deudas sin pagos hasta esa fecha
// (balances y cuotas de mantenimiento; no las cuotas extraordinarias).
async function alDia(carnet, hasta, motivo) {
  const p = await db.get('SELECT id FROM propietarios WHERE carnet = ?', [carnet]);
  if (!p) return `carnet ${carnet}: no tiene ficha (no se toca)`;
  const deudas = await db.all(
    `SELECT id FROM facturas WHERE propietario_id = ? AND estado IN ('pendiente', 'vencida') AND fecha_emision <= ?
       AND (LOWER(concepto) LIKE '%balance%' OR LOWER(concepto) LIKE '%cuota%' OR LOWER(concepto) LIKE '%mantenimiento%')
       AND LOWER(concepto) NOT LIKE '%extraordinaria%'`,
    [p.id, hasta],
  );
  let quitadas = 0, cerradas = 0;
  for (const f of deudas) {
    const pagado = await pagadoDe(f.id);
    if (pagado > 0) {
      await db.run("UPDATE facturas SET monto = ?, estado = 'pagada', notas = ? WHERE id = ?", [pagado, motivo, f.id]);
      cerradas++;
    } else {
      await db.run('DELETE FROM facturas WHERE id = ?', [f.id]);
      quitadas++;
    }
  }
  return `carnet ${carnet}: al día (${quitadas} deuda(s) quitada(s), ${cerradas} cerrada(s) por lo pagado)`;
}

async function tipo(carnet, valor) {
  const r = await db.run('UPDATE propietarios SET tipo_propiedad = ? WHERE carnet = ?', [valor, carnet]);
  return r.changes ? `carnet ${carnet}: tipo ${valor}` : `carnet ${carnet}: no tiene ficha (no se toca)`;
}

const CORRECCIONES = [
  // 27-dic-2026, 10:02 a. m.: «90 señor Valdez Albizu está pago hasta diciembre 2026».
  { clave: 'oficina_2026_12_carnet_90_al_dia', hacer: () => alDia('90', '2026-12-31', 'Al día hasta diciembre de 2026, según la oficina (27/12/2026).') },
  // 27-dic-2026, 10:04 a. m.: «10 casa, la que era de Pascual Cordero».
  { clave: 'oficina_2026_12_carnet_10_casa', hacer: () => tipo('10', 'edificado') },
  // 27-dic-2026: «182 … es solar de Polonia García, está pago hasta diciembre 2026»
  // (no salía en el Excel de diciembre).
  { clave: 'oficina_2026_12_carnet_182_solar', hacer: () => tipo('182', 'solar') },
  { clave: 'oficina_2026_12_carnet_182_al_dia', hacer: () => alDia('182', '2026-12-31', 'Al día hasta diciembre de 2026, según la oficina (27/12/2026).') },
];

for (const c of CORRECCIONES) {
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [c.clave])) { console.log('• ya aplicada:', c.clave); continue; }
  console.log('✓', await c.hacer());
  await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
    [c.clave, new Date().toISOString(), c.clave]);
}
process.exit(0);
