// Correcciones del directorio de proveedores pedidas en el grupo de la
// Directiva (2-dic-2026):
//   - La Dra. María Isabel pidió poner el nombre de la empresa junto al
//     teléfono; Roberto Tineo aclaró que la empresa se llama «RESUELTO RT».
//   - Tineo detalló los servicios del Colmado Lomas Lindas (WhatsApp
//     829-439-8080): pedidos delivery y servicios gratuitos para vehículos.
// Solo cambia lo que siga como lo cargó el sistema (no pisa ediciones de la
// oficina). Un solo uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-proveedores-correcciones.js
import db from './db.js';

const MARCA = 'proveedores_correcciones_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• correcciones de proveedores ya aplicadas antes. No se hace nada.');
  process.exit(0);
}

export const COLMADO_ANTES = 'Colmado del proyecto. Apoya en el llenado de tanques de gas.';
export const COLMADO_AHORA = 'Colmado del proyecto. Pedidos a domicilio (delivery) por WhatsApp. '
  + 'Apoya en el llenado de tanques de gas. Servicios gratuitos: arranque (jumpeo) de batería, '
  + 'cambio de goma averiada y llenado de goma vacía.';

const r1 = await db.run("UPDATE proveedores_servicio SET nombre = 'RESUELTO RT' WHERE nombre = 'RESUELTO'");
if (r1.changes) console.log('✓ proveedor renombrado: RESUELTO → RESUELTO RT');

const r2 = await db.run(
  "UPDATE proveedores_servicio SET descripcion = ?, categorias = 'colmado,gas,otro' WHERE nombre = 'Colmado Lomas Lindas' AND descripcion = ?",
  [COLMADO_AHORA, COLMADO_ANTES],
);
if (r2.changes) console.log('✓ Colmado Lomas Lindas: servicios actualizados');

await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
