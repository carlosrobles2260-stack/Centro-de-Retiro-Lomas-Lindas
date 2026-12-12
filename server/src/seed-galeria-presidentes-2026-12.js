// Galería de presidentes de ASOPROLOLI (General › Directiva): agrega a los
// ex presidentes según los cuadros de la pared del club, con su período y su
// foto. Carlos mandó las fotos de los cuadros el 5-dic-2026.
//
// - Si el presidente ya está en la galería (mismo nombre, sin importar tildes
//   ni mayúsculas), no se duplica: se le pone el período del cuadro y la foto
//   solo si no tiene una foto propia que exista.
// - Si no está, se crea.
// No envía notificaciones. Una sola vez (marca), para no pisar luego lo que
// se corrija a mano desde la app.
// Uso: docker compose exec -T server node src/seed-galeria-presidentes-2026-12.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'galeria_presidentes_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• galería de presidentes ya actualizada antes. No se hace nada.');
  process.exit(0);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos');
const DESTINO = path.join(UPLOADS_DIR, 'directiva');
fs.mkdirSync(DESTINO, { recursive: true });

// Tal como dicen los cuadros. anio_desde/anio_hasta = primer y último año.
const PRESIDENTES = [
  { nombre: 'Rafael Camilo', periodo: '2004 - 2005', desde: 2004, hasta: 2005, foto: 'presidente-rafael-camilo.jpg' },
  { nombre: 'Euclides Hernández', periodo: '2005 - 2006 / 2007 - 2008', desde: 2005, hasta: 2008, foto: 'presidente-euclides-hernandez.jpg' },
  { nombre: 'Roberto Tineo', periodo: '2006 - 2007', desde: 2006, hasta: 2007, foto: 'presidente-roberto-tineo.jpg' },
  { nombre: 'Raisa Rodríguez', periodo: '2008 - 2009', desde: 2008, hasta: 2009, foto: 'presidente-raisa-rodriguez.jpg' },
  { nombre: 'Luis Pérez', periodo: '2009 - 2010', desde: 2009, hasta: 2010, foto: 'presidente-luis-perez.jpg' },
  { nombre: 'Máximo Domínguez', periodo: '2016 - 2018', desde: 2016, hasta: 2018, foto: 'presidente-maximo-dominguez.jpg' },
  { nombre: 'Gustavo Ortiz', periodo: '2018 - 2020 / 2020 - 2022 / 2022 - 2024', desde: 2018, hasta: 2024, foto: 'presidente-gustavo-ortiz.jpg' },
];

const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// «Gustavo Ortiz» encuentra «Gustavo A. Ortiz Pérez»: todas las palabras del nombre deben estar.
const mismoNombre = (registrado, buscado) => {
  const r = normalizar(registrado);
  return normalizar(buscado).split(/\s+/).every((w) => r.includes(w));
};
function fotoUsable(foto) {
  if (!foto || typeof foto !== 'string' || !foto.startsWith('/uploads/')) return false;
  return fs.existsSync(path.join(UPLOADS_DIR, foto.replace(/^\/uploads\//, '')));
}

const existentes = await db.all("SELECT id, nombre, periodo, foto FROM directiva WHERE tipo = 'presidente'");
let creados = 0, actualizados = 0;
for (const p of PRESIDENTES) {
  const origen = path.join(ORIGEN, p.foto);
  let rutaFoto = null;
  if (fs.existsSync(origen)) {
    fs.copyFileSync(origen, path.join(DESTINO, p.foto));
    rutaFoto = `/uploads/directiva/${p.foto}`;
  } else {
    console.log('⚠ falta la foto en el repo:', p.foto);
  }

  const fila = existentes.find((e) => mismoNombre(e.nombre, p.nombre));
  if (fila) {
    const foto = fotoUsable(fila.foto) ? fila.foto : rutaFoto;
    await db.run('UPDATE directiva SET periodo = ?, anio_desde = ?, anio_hasta = ?, foto = ? WHERE id = ?',
      [p.periodo, p.desde, p.hasta, foto, fila.id]);
    console.log(`↻ ya estaba: ${fila.nombre} · período ${fila.periodo || '(vacío)'} → ${p.periodo}${foto === fila.foto ? ' · conserva su foto' : ' · foto del cuadro'}`);
    actualizados++;
  } else {
    await db.run(
      "INSERT INTO directiva (tipo, nombre, periodo, anio_desde, anio_hasta, foto, orden) VALUES ('presidente', ?, ?, ?, ?, ?, 0)",
      [p.nombre, p.periodo, p.desde, p.hasta, rutaFoto]
    );
    console.log('✓ agregado:', p.nombre, p.periodo);
    creados++;
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
console.log(`\nListo. Nuevos: ${creados}. Ya estaban (actualizados): ${actualizados}.`);
process.exit(0);
