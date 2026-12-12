// Línea de la garita para reportar incidentes: 809-350-4505 (llamada y WhatsApp).
//  1) La guarda en la configuración (garita_telefono): el portal muestra la
//     tarjeta «Reportar a la garita» con ese número.
//  2) En «Contactos de interés», rotula ese número como la línea de la garita.
// Una sola vez (marca), para no pisar cambios posteriores de la oficina.
// Uso: docker compose exec -T server node src/seed-garita-telefono.js
import db from './db.js';

const MARCA = 'garita_telefono_2026_12';
const NUMERO = '809-350-4505';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• teléfono de la garita ya cargado antes. No se hace nada.');
  process.exit(0);
}
if (!(await db.get("SELECT clave FROM configuracion WHERE clave = 'garita_telefono'"))) {
  await db.run("INSERT INTO configuracion (clave, valor) VALUES ('garita_telefono', ?)", [NUMERO]);
}
const c = await db.get("SELECT id, descripcion FROM documentos WHERE categoria = 'contactos' AND titulo = 'Oficina administrativa · Garita / Seguridad (24h)'");
if (c && String(c.descripcion || '').includes(`WhatsApp: ${NUMERO}`)) {
  await db.run('UPDATE documentos SET descripcion = ? WHERE id = ?',
    [c.descripcion.replace(`WhatsApp: ${NUMERO}`, `Garita, reportar incidentes: ${NUMERO}`), c.id]);
  console.log('↻ contacto: número de la garita rotulado.');
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log(`✓ teléfono de la garita: ${NUMERO}`);
process.exit(0);
