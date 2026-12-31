// Actividades del portal (fotos de eventos de la asociación). Para agregar una
// nueva: poner la foto en server/seed-fotos/ y sumar un elemento a ACTIVIDADES.
//
// Cada actividad se publica UNA sola vez (marca propia en configuracion), así que
// no pisa ediciones del administrador ni reaparece si él la elimina.
// Uso: docker compose exec -T server node src/seed-actividades.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const ACTIVIDADES = [
  {
    clave: 'iluminacion_navidena_2026',
    archivo: 'iluminacion-navidena-entrada-2026.jpg',
    titulo: 'Iluminación navideña de la entrada',
    descripcion: 'Instalación de las luces de Navidad en el portón y la garita de Lomas Lindas.',
    fecha: '2026-12-01',
  },
  {
    // Foto que mandó Carlos el 12-dic-2026. El título comparte palabras con la
    // actividad de la Agenda («Encendido del nacimiento», mismo día) para que
    // la foto salga en su detalle aunque ese día haya otras actividades.
    clave: 'encendido_nacimiento_2026',
    archivo: 'encendido-nacimiento-2026.jpg',
    titulo: 'Encendido del nacimiento navideño',
    descripcion: 'El nacimiento y sus luces de Navidad, encendidos el sábado 12 de diciembre de 2026.',
    fecha: '2026-12-12',
  },
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos');
const DESTINO = path.join(UPLOADS_DIR, 'documentos');
fs.mkdirSync(DESTINO, { recursive: true });

let errores = 0;
for (const a of ACTIVIDADES) {
  const marca = `actividad_${a.clave}`;
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [marca])) {
    console.log('• ya publicada antes:', a.titulo);
    continue;
  }
  const origen = path.join(ORIGEN, a.archivo);
  if (!fs.existsSync(origen)) { console.log('⚠ falta la foto en el repo:', a.archivo); errores++; continue; }
  fs.copyFileSync(origen, path.join(DESTINO, a.archivo));
  const ruta = `/uploads/documentos/${a.archivo}`;

  const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'actividades' AND titulo = ?", [a.titulo]);
  if (existe) {
    await db.run('UPDATE documentos SET descripcion = ?, archivo = ?, fecha = ?, publicado = 1 WHERE id = ?',
      [a.descripcion, ruta, a.fecha || null, existe.id]);
  } else {
    await db.run(
      "INSERT INTO documentos (titulo, categoria, descripcion, archivo, fecha, publicado, orden) VALUES (?, 'actividades', ?, ?, ?, 1, 0)",
      [a.titulo, a.descripcion, ruta, a.fecha || null]
    );
  }
  await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
    [marca, new Date().toISOString(), marca]);
  console.log('✓ actividad publicada:', a.titulo);
}
process.exit(errores ? 1 : 0);
