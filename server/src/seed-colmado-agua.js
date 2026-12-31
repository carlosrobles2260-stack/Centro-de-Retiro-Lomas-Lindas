// El Colmado Lomas Lindas también vende agua en botellones (Carlos, 6-dic-2026:
// «los mismos colmados la proveen»). Se le agrega la categoría «agua» para que
// salga en «💧 Agua (botellones)». Una sola vez (marca): si la oficina la
// quita después, no se vuelve a poner. No envía avisos.
import db from './db.js';

const MARCA = 'colmado_agua_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• El agua del colmado ya se agregó antes. No se hace nada.');
  process.exit(0);
}
const p = await db.get('SELECT id, categorias, descripcion FROM proveedores_servicio WHERE nombre = ?', ['Colmado Lomas Lindas']);
if (!p) {
  console.log('• Colmado Lomas Lindas no está en el directorio. Se intentará en el próximo despliegue.');
  process.exit(0);
}
const cats = String(p.categorias || '').split(',').map((c) => c.trim()).filter(Boolean);
if (!cats.includes('agua')) cats.splice(Math.max(cats.indexOf('colmado') + 1, 0), 0, 'agua');
let desc = p.descripcion || '';
if (!/botell/i.test(desc)) desc = desc.replace('Pedidos a domicilio (delivery) por WhatsApp.', 'Pedidos a domicilio (delivery) por WhatsApp, incluidos botellones de agua.');
await db.run('UPDATE proveedores_servicio SET categorias = ?, descripcion = ? WHERE id = ?', [cats.join(','), desc, p.id]);
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log(`✓ Colmado Lomas Lindas: ${cats.join(',')}`);
process.exit(0);
