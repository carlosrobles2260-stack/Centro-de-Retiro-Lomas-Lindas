// Cierra el incidente del 10-nov-2026 (escombros en la zona de poda, reportado
// por Wilson) y le pone sus 6 fotos de evidencia. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-incidente-wilson-fotos.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'incidente_wilson_fotos_2026_12';
// Las 6 fotos originales que Wilson mandó por WhatsApp (en el orden del chat).
const FOTOS = [1, 2, 3, 4, 5, 6].map((n) => `2026-11-10_1137_${n}.jpg`);

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• incidente del 10-nov ya cerrado con fotos antes. No se hace nada.');
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const origenDir = path.join(__dirname, '..', 'seed-fotos', 'incidentes');
const destinoDir = path.join(UPLOADS_DIR, 'incidentes');
const faltan = FOTOS.filter((f) => !fs.existsSync(path.join(origenDir, f)));
if (faltan.length) { console.log('⚠ faltan fotos en el repo:', faltan.join(', ')); process.exit(1); }

const inc = await db.get("SELECT id FROM incidentes WHERE descripcion LIKE 'Le informo que los sacos de color azul%' ORDER BY id LIMIT 1");
if (!inc) { console.log('⚠ no se encontró el incidente del 10-nov'); process.exit(1); }

fs.mkdirSync(destinoDir, { recursive: true });
const rutas = FOTOS.map((f) => {
  fs.copyFileSync(path.join(origenDir, f), path.join(destinoDir, `wilson-${f}`));
  return `/uploads/incidentes/wilson-${f}`;
});
await db.run("UPDATE incidentes SET foto = ?, fotos_extra = ?, estado = 'cerrado' WHERE id = ?",
  [rutas[0], JSON.stringify(rutas.slice(1)), inc.id]);
await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
console.log('✓ incidente', inc.id, 'cerrado con', rutas.length, 'fotos');
process.exit(0);
