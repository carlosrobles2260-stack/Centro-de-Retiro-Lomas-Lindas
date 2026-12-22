// Arregla la Directiva 2026-2028 tras los duplicados del seed anterior:
//  1) Elimina los duplicados que creó el seed ('Francisco Abreu', 'Ernesto Jansen').
//  2) Asigna las fotos a las tarjetas reales del usuario (Frank Abreu, Hensel),
//     y su profesión si no la tienen.
//  3) Re-asigna TODAS las fotos con un nombre de archivo nuevo (sufijo -2026) para
//     romper el caché del navegador (así Orlando deja de mostrar la foto vieja).
//
// Una sola vez (marca). Uso: docker compose exec -T server node src/seed-directiva-arreglo.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const MARCA = 'directiva_arreglo_2026';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos');
const DESTINO = path.join(UPLOADS_DIR, 'directiva');

// base de archivo (sin .png). La foto se publica como <base>-2026.png (rompe caché).
function publicar(base) {
  const origen = path.join(ORIGEN, `${base}.png`);
  if (!fs.existsSync(origen)) { console.log('⚠ falta foto en el repo:', base); return null; }
  fs.mkdirSync(DESTINO, { recursive: true });
  fs.copyFileSync(origen, path.join(DESTINO, `${base}-2026.png`));
  return `/uploads/directiva/${base}-2026.png`;
}

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• arreglo de la Directiva ya aplicado antes. No se hace nada.'); process.exit(0); }

// 1) Elimina los duplicados creados por el seed (dejan las tarjetas reales del usuario).
// (Ernesto Jansen ya no se borra: desde dic-2026 la galería usa ese nombre,
// el correcto, y dejó de ser un duplicado. En producción esto ya corrió.)
const del = await db.run("DELETE FROM directiva WHERE tipo = 'directiva' AND nombre IN ('Francisco Abreu')");
console.log('duplicados eliminados:', del.changes || 0);

// 2) Re-asigna por nombre exacto (cache-bust) a los que ya coinciden.
const PORNOMBRE = [
  ['María Isabel Núñez', 'maria-isabel-nunez'],
  ['Gustavo Ortiz', 'gustavo-ortiz'],
  ['Joel Lantigua', 'joel-lantigua'],
  ['Alejandro Meneses', 'alejandro-meneses'],
  ['Orlando Núñez', 'orlando-nunez'],
];
for (const [nombre, base] of PORNOMBRE) {
  const ruta = publicar(base);
  if (!ruta) continue;
  const r = await db.run("UPDATE directiva SET foto = ? WHERE tipo = 'directiva' AND nombre = ?", [ruta, nombre]);
  console.log(r.changes ? `✓ foto: ${nombre}` : `• sin registro: ${nombre}`);
}

// 3) Tesorero sin foto = Frank Abreu -> foto + profesión.
const rutaFrank = publicar('francisco-abreu');
if (rutaFrank) {
  const r = await db.run(
    "UPDATE directiva SET foto = ?, profesion = COALESCE(NULLIF(profesion, ''), 'Administrador de Empresas') WHERE tipo = 'directiva' AND cargo = 'Tesorero' AND (foto IS NULL OR foto = '')",
    [rutaFrank]
  );
  console.log(r.changes ? '✓ foto: Tesorero (Frank Abreu)' : '• Tesorero ya tenía foto');
}

// 4) Vocal sin foto restante = Hensel -> foto + profesión.
const rutaHensel = publicar('ernesto-jansen');
if (rutaHensel) {
  const r = await db.run(
    "UPDATE directiva SET foto = ?, profesion = COALESCE(NULLIF(profesion, ''), 'Abogado') WHERE tipo = 'directiva' AND cargo = 'Vocal' AND (foto IS NULL OR foto = '')",
    [rutaHensel]
  );
  console.log(r.changes ? '✓ foto: Vocal sin foto (Hensel)' : '• no quedaban vocales sin foto');
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log('\nListo.');
process.exit(0);
