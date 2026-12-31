// Publica en «Informes y finanzas» del portal del propietario:
//  1. El informe de rendición de cuentas de la Junta Directiva 2024-2026.
//  2. El estado de ingresos y gastos de enero a octubre de 2026 (solo el resumen
//     y el detalle de gastos; el detalle de pagos por propietario no se publica y
//     la cédula manuscrita junto a la firma se tapó).
// Carlos los subió el 5-dic-2026 y pidió publicarlos.
// Una sola vez (marca): no pisa ediciones de la oficina ni reaparecen si se borran.
// Uso: docker compose exec -T server node src/seed-informes-asoprololi-2026.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'informes_asoprololi_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• informes de ASOPROLOLI 2026 ya publicados antes. No se hace nada.');
  process.exit(0);
}

const DOCUMENTOS = [
  {
    archivo: 'informe-rendicion-cuentas-directiva-2024-2026.pdf',
    titulo: 'Rendición de cuentas de la Junta Directiva 2024-2026',
    fecha: '2026-11-20',
    orden: 1,
    descripcion: 'Informe de la Junta Directiva saliente de ASOPROLOLI sobre su gestión del 24 de noviembre de 2024 '
      + 'al 15 de noviembre de 2026: obras, seguridad, servicios, cuotas y finanzas.',
  },
  {
    archivo: 'estado-ingresos-gastos-2026-10.pdf',
    titulo: 'Estado de ingresos y gastos (enero a octubre de 2026)',
    fecha: '2026-11-14',
    orden: 2,
    descripcion: 'Resumen de ingresos y gastos de enero a octubre de 2026, firmado por el contador, con el detalle '
      + 'de gastos. El detalle de pagos por propietario no se publica.',
  },
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const destinoDir = path.join(UPLOADS_DIR, 'documentos');
fs.mkdirSync(destinoDir, { recursive: true });

for (const d of DOCUMENTOS) {
  const origen = path.join(__dirname, '..', 'seed-fotos', d.archivo);
  if (!fs.existsSync(origen)) { console.log('⚠ falta el archivo en el repo:', d.archivo); process.exit(1); }
  fs.copyFileSync(origen, path.join(destinoDir, d.archivo));
  const ruta = `/uploads/documentos/${d.archivo}`;

  const existe = await db.get('SELECT id FROM documentos WHERE titulo = ?', [d.titulo]);
  if (existe) { console.log('• ya estaba publicado (no se toca):', d.titulo); continue; }
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, archivo, fecha, publicado, orden) VALUES (?, 'informes', ?, ?, ?, 1, ?)",
    [d.titulo, d.descripcion, ruta, d.fecha, d.orden]
  );
  console.log('✓ informe publicado:', d.titulo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
