// Publica en "Actividades" del portal la juramentación de la Junta Directiva
// 2026-2028, con su foto. Una sola vez (marca), para no pisar ediciones del admin.
// Uso: docker compose exec -T server node src/seed-actividad-juramentacion.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'actividad_juramentacion_2026';
const ARCHIVO = 'juramentacion-directiva-2026-2028.jpg';
const TITULO = 'Juramentación de la Junta Directiva 2026-2028';
const FECHA = '2026-11-29'; // domingo 29 de noviembre de 2026, el día de la asamblea en segunda convocatoria
const DESCRIPCION = 'Toma de posesión de la nueva Junta Directiva de ASOPROLOLI, presidida por la Dra. María Isabel Núñez de Giudicelli.';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• actividad de juramentación ya cargada antes. No se hace nada.'); process.exit(0); }

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const origen = path.join(__dirname, '..', 'seed-fotos', ARCHIVO);
if (!fs.existsSync(origen)) { console.log('⚠ falta la foto en el repo:', ARCHIVO); process.exit(1); }
const destinoDir = path.join(UPLOADS_DIR, 'documentos');
fs.mkdirSync(destinoDir, { recursive: true });
fs.copyFileSync(origen, path.join(destinoDir, ARCHIVO));
const ruta = `/uploads/documentos/${ARCHIVO}`;

const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'actividades' AND titulo = ?", [TITULO]);
if (existe) {
  await db.run('UPDATE documentos SET descripcion = ?, archivo = ?, fecha = ?, publicado = 1 WHERE id = ?', [DESCRIPCION, ruta, FECHA, existe.id]);
  console.log('↻ actividad actualizada:', TITULO);
} else {
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, archivo, fecha, publicado, orden) VALUES (?, 'actividades', ?, ?, ?, 1, 0)",
    [TITULO, DESCRIPCION, ruta, FECHA]
  );
  console.log('✓ actividad publicada:', TITULO);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
process.exit(0);
