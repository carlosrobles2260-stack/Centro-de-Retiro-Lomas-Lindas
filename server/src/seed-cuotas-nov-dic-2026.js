// Cuotas de noviembre y diciembre de 2026 para todos los propietarios.
// El balance de la oficina llega hasta el 31/10/2026 y el botón «Generar
// mensuales» solo crea la cuota del mes en curso, así que noviembre faltaba.
// Carlos lo pidió el 5-dic-2026 («carga noviembre y diciembre a todos»).
//
// - A cada ficha activa CON carnet, una «Cuota de mantenimiento · <Mes> 2026»
//   por lo que cobra la oficina: casa (edificado) RD$2,500 · solar RD$700.
// - Si ya tiene una cuota de ese mes (pagada según el Excel, o generada en la
//   app), no se repite.
// - Si la ficha no dice si es casa o solar, no se carga (no se inventa el
//   monto): se avisa en el resumen para completarla.
// - También pone esos montos en Configuración si seguían los de ejemplo
//   (RD$1,000 / RD$500), para que «Generar mensuales» cobre bien después.
// Sin fecha de vencimiento: no dispara recordatorios ni notificaciones.
// Una sola vez (marca). Uso: docker compose exec -T server node src/seed-cuotas-nov-dic-2026.js
import db, { SQL } from './db.js';

const MARCA = 'cuotas_nov_dic_2026_cargadas';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• cuotas de noviembre y diciembre 2026 ya cargadas antes. No se hace nada.');
  process.exit(0);
}

const MONTO = { edificado: 2500, solar: 700 };
const MESES = [
  { nombre: 'Noviembre', ym: '2026-11', estado: 'vencida' },
  { nombre: 'Diciembre', ym: '2026-12', estado: 'pendiente' },
];

// Montos de la cuota en Configuración: solo si siguen los de ejemplo o vacíos.
const EJEMPLO = { cuota_edificado: ['', '0', '1000'], cuota_solar: ['', '0', '500'] };
const configCorregida = [];
for (const [clave, viejos] of Object.entries(EJEMPLO)) {
  const nuevo = String(clave === 'cuota_solar' ? MONTO.solar : MONTO.edificado);
  const fila = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [clave]);
  if (!fila) {
    await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, nuevo]);
    configCorregida.push(clave);
  } else if (viejos.includes(String(fila.valor ?? '').trim())) {
    await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [nuevo, clave]);
    configCorregida.push(clave);
  }
}

const c = { cuotas: 0, yaTenian: 0, sinTipo: [], sinCarnet: 0 };
const props = await db.all('SELECT id, carnet, tipo_propiedad FROM propietarios WHERE activo = 1 ORDER BY id');
for (const p of props) {
  if (!p.carnet || !String(p.carnet).trim()) { c.sinCarnet++; continue; }
  const monto = MONTO[p.tipo_propiedad];
  if (!monto) { c.sinTipo.push(p.carnet); continue; }
  for (const m of MESES) {
    const ya = await db.get(
      `SELECT id FROM facturas WHERE propietario_id = ? AND ${SQL.anioMes('fecha_emision')} = ?
         AND (LOWER(concepto) LIKE '%cuota%' OR LOWER(concepto) LIKE '%mantenimiento%')
         AND LOWER(concepto) NOT LIKE '%extraordinaria%' AND LOWER(concepto) NOT LIKE '%balance%'`,
      [p.id, m.ym],
    );
    if (ya) { c.yaTenian++; continue; }
    await db.run(
      'INSERT INTO facturas (propietario_id, concepto, monto, fecha_emision, estado, notas) VALUES (?, ?, ?, ?, ?, ?)',
      [p.id, `Cuota de mantenimiento · ${m.nombre} 2026`, monto, `${m.ym}-01`, m.estado,
        'Cuota del mes (después del balance al 31/10/2026).'],
    );
    c.cuotas++;
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, JSON.stringify({ fecha: new Date().toISOString(), configCorregida, ...c }), MARCA]);
console.log('Listo. Cuotas nov-dic 2026:', JSON.stringify({ ...c, configCorregida }));
if (c.sinTipo.length) console.log('⚠ Sin cuota por no decir si es casa o solar (carnets):', c.sinTipo.join(', '),
  '→ En Propietarios, abre la ficha, elige «Edificado» o «Solar» y luego, en Facturas, agrégale la cuota con «+ Nueva factura».');
process.exit(0);
