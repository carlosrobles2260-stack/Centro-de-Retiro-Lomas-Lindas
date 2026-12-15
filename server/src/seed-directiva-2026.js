// Actualiza la Junta Directiva 2026-2028 (según la plancha oficial ASOPROLOLI):
// crea/actualiza los 7 miembros con su cargo y les asigna su foto (recortada del
// afiche). Las fotos van al volumen de uploads y se fijan en la tabla `directiva`.
//
// Se ejecuta UNA SOLA VEZ (marca en configuracion) para no pisar ediciones que
// el administrador haga luego (cargos o fotos propias que suba).
//
// Uso: docker compose exec -T server node src/seed-directiva-2026.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'directiva_2026_2028';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos');
const DESTINO = path.join(UPLOADS_DIR, 'directiva');

const PERIODO = '2026-2028';
const MIEMBROS = [
  { cargo: 'Presidente',     nombre: 'María Isabel Núñez', archivo: 'maria-isabel-nunez.png', orden: 1 },
  { cargo: 'Vicepresidente', nombre: 'Gustavo Ortiz',      archivo: 'gustavo-ortiz.png',      orden: 2 },
  { cargo: 'Secretario',     nombre: 'Joel Lantigua',      archivo: 'joel-lantigua.png',      orden: 3 },
  { cargo: 'Tesorero',       nombre: 'Francisco Abreu',    archivo: 'francisco-abreu.png',    orden: 4 },
  { cargo: 'Vocal',          nombre: 'Alejandro Meneses',  archivo: 'alejandro-meneses.png',  orden: 5 },
  { cargo: 'Vocal',          nombre: 'Orlando Núñez',      archivo: 'orlando-nunez.png',      orden: 6 },
  { cargo: 'Vocal',          nombre: 'Ernesto Jansen',     archivo: 'ernesto-jansen.png',     orden: 7 },
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• Directiva 2026-2028 ya cargada antes. No se hace nada.'); process.exit(0); }

fs.mkdirSync(DESTINO, { recursive: true });

let n = 0;
for (const m of MIEMBROS) {
  // Copia la foto al volumen de uploads (si está en el repo).
  let fotoRuta = null;
  const origen = path.join(ORIGEN, m.archivo);
  if (fs.existsSync(origen)) {
    fs.copyFileSync(origen, path.join(DESTINO, m.archivo));
    fotoRuta = `/uploads/directiva/${m.archivo}`;
  } else {
    console.log('⚠ falta la foto en el repo:', m.archivo);
  }

  const fila = await db.get("SELECT id FROM directiva WHERE tipo = 'directiva' AND nombre = ?", [m.nombre]);
  if (fila) {
    if (fotoRuta) {
      await db.run('UPDATE directiva SET cargo = ?, periodo = ?, anio_desde = 2026, anio_hasta = 2028, orden = ?, foto = ? WHERE id = ?',
        [m.cargo, PERIODO, m.orden, fotoRuta, fila.id]);
    } else {
      await db.run('UPDATE directiva SET cargo = ?, periodo = ?, anio_desde = 2026, anio_hasta = 2028, orden = ? WHERE id = ?',
        [m.cargo, PERIODO, m.orden, fila.id]);
    }
    console.log('↻ actualizado:', m.cargo, '-', m.nombre);
  } else {
    await db.run(
      "INSERT INTO directiva (tipo, cargo, nombre, periodo, anio_desde, anio_hasta, orden, foto) VALUES ('directiva', ?, ?, ?, 2026, 2028, ?, ?)",
      [m.cargo, m.nombre, PERIODO, m.orden, fotoRuta]
    );
    console.log('✓ agregado:', m.cargo, '-', m.nombre);
  }
  n++;
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log(`\nListo. Miembros de la Directiva 2026-2028 procesados: ${n}.`);
process.exit(0);
