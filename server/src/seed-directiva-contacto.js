// Contacto de la Directiva en el portal SIN datos personales: retira el borrador
// de ejemplo que pedía teléfonos personales de los miembros y publica un contacto
// que canaliza por los medios oficiales de la asociación (protección de datos).
//
// Una sola vez (marca en configuracion). No pisa ediciones posteriores.
// Uso: docker compose exec -T server node src/seed-directiva-contacto.js
import db from './db.js';

const MARCA = 'directiva_contacto_oficial_2026_11';
const TITULO = 'Directiva';
const DESCRIPCION = 'Comunícate por los canales oficiales de la asociación.';
const CONTENIDO =
  'Para asuntos de la Directiva, escribe al WhatsApp 809-350-4505 o al correo asoprololi@hotmail.com, ' +
  'o pasa por la Oficina administrativa. Por protección de datos, no publicamos los teléfonos personales ' +
  'de los miembros de la Directiva.';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• contacto de Directiva ya ajustado antes. No se hace nada.'); process.exit(0); }

const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'contactos' AND titulo = ?", [TITULO]);
if (existe) {
  await db.run('UPDATE documentos SET descripcion = ?, contenido = ?, publicado = 1, orden = 7 WHERE id = ?', [DESCRIPCION, CONTENIDO, existe.id]);
  console.log('↻ contacto de Directiva actualizado (sin datos personales).');
} else {
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, contenido, publicado, orden) VALUES (?, 'contactos', ?, ?, 1, 7)",
    [TITULO, DESCRIPCION, CONTENIDO]
  );
  console.log('✓ contacto de Directiva creado (sin datos personales).');
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log('Listo.');
process.exit(0);
