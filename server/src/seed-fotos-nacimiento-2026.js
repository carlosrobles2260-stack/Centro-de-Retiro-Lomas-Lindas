// Fotos del encendido del nacimiento (sábado 12-dic-2026), guardadas de los
// grupos de WhatsApp «ASOPROLOLI» y «Directiva 2024 - 2026» (Carlos pidió
// guardarlas el 22-dic-2026; Frank Abreu había pedido publicarlas).
// Se unen a la actividad de la Agenda del 12-dic (hoy «Encendido del arbolito
// de Navidad») como las fotos que se suben desde la Agenda: salen en su
// detalle y en «📸 Actividades realizadas», y se pueden quitar una por una.
// Toma todas las imágenes de server/seed-fotos/nacimiento-2026/ en orden.
// No manda notificaciones. Una sola vez (marca): si la oficina quita una foto,
// no reaparece.
// Uso: docker compose exec -T server node src/seed-fotos-nacimiento-2026.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'fotos_nacimiento_2026';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• fotos del encendido del nacimiento ya cargadas antes. No se hace nada.');
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos', 'nacimiento-2026');
const fotos = fs.existsSync(ORIGEN)
  ? fs.readdirSync(ORIGEN).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort()
  : [];
if (!fotos.length) {
  console.log('• no hay fotos en seed-fotos/nacimiento-2026 (no se hace nada).');
  process.exit(0);
}

// La actividad del 12-dic: con el nombre nuevo o el de antes.
const act = await db.get(
  `SELECT id, titulo, fecha FROM actividades_programadas
    WHERE fecha = '2026-12-12' AND titulo IN ('Encendido del arbolito de Navidad', 'Encendido del nacimiento')
    ORDER BY id LIMIT 1`,
);
if (!act) {
  console.log('⚠ no está en la agenda la actividad del encendido del 12-dic (no se cargan las fotos).');
  process.exit(0);
}

const DESTINO = path.join(UPLOADS_DIR, 'documentos');
fs.mkdirSync(DESTINO, { recursive: true });
let orden = Number((await db.get('SELECT MAX(orden) AS m FROM documentos WHERE actividad_id = ?', [act.id]))?.m) || 0;
for (const f of fotos) {
  const nombre = `nacimiento-2026-12-12-${f.toLowerCase()}`;
  const ruta = `/uploads/documentos/${nombre}`;
  if (await db.get('SELECT id FROM documentos WHERE archivo = ?', [ruta])) { console.log('• ya estaba:', f); continue; }
  fs.copyFileSync(path.join(ORIGEN, f), path.join(DESTINO, nombre));
  orden += 1;
  await db.run(
    "INSERT INTO documentos (titulo, categoria, archivo, fecha, publicado, orden, actividad_id) VALUES (?, 'actividades', ?, ?, 1, ?, ?)",
    [act.titulo, ruta, act.fecha, orden, act.id],
  );
  console.log('✓ foto unida a', act.titulo + ':', f);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
