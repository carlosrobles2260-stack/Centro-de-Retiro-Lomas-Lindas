// Primeros proveedores del directorio, según lo conversado en el grupo de la
// Directiva (2-dic-2026). La oficina puede editarlos, suspenderlos o agregar
// otros. Una sola vez (marca), para no pisar cambios posteriores.
// Uso: docker compose exec -T server node src/seed-proveedores-servicio.js
import db from './db.js';

const MARCA = 'proveedores_servicio_inicial_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• proveedores iniciales ya cargados antes. No se hace nada.');
  process.exit(0);
}
const LISTA = [
  {
    nombre: 'RESUELTO RT', contacto: 'Roberto Tineo', telefono: '829-276-1515', whatsapp: '829-276-1515',
    categorias: 'plomeria,aire,electricidad,gas,otro',
    descripcion: 'Plomería; aire acondicionado (mantenimiento y avería); electricidad; instalación de accesorios del hogar; suministro de gas GLP. Próximamente: jardinería y limpieza y mantenimiento de piscina.',
    recomendado_por: 'Roberto Tineo (grupo de la Directiva, 2-dic-2026)',
  },
  {
    nombre: 'Colmado Lomas Lindas', contacto: null, telefono: '829-439-8080', whatsapp: '829-439-8080',
    categorias: 'colmado,gas,otro',
    descripcion: 'Colmado del proyecto. Pedidos a domicilio (delivery) por WhatsApp. Apoya en el llenado de tanques de gas. Servicios gratuitos: arranque (jumpeo) de batería, cambio de goma averiada y llenado de goma vacía.',
    recomendado_por: 'Roberto Tineo (grupo de la Directiva, 2-dic-2026)',
  },
];
for (const p of LISTA) {
  if (await db.get('SELECT id FROM proveedores_servicio WHERE nombre = ?', [p.nombre])) continue;
  await db.run(
    "INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, estado, recomendado_por) VALUES (?, ?, ?, ?, ?, ?, 'aprobado', ?)",
    [p.nombre, p.contacto, p.telefono, p.whatsapp, p.categorias, p.descripcion, p.recomendado_por]
  );
  console.log(`✓ proveedor: ${p.nombre}`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
