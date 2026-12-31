// Corrige el apellido de Ernesto: es JANSEN, no «Hansen» (él mismo lo pidió
// a Carlos por WhatsApp, 6-dic-2026). El error venía de seed-galeria-directiva
// y se copió a la tarjeta de la Junta Directiva y, de ahí, al titular de la
// cuenta del cargo de vocal. Una sola vez (marca). No envía avisos.
// Corre ANTES de seed-galeria-directiva (ver deploy/seeds.sh): así ese seed ya
// encuentra «Ernesto Jansen» y no crea una tarjeta duplicada.
import db from './db.js';

const MARCA = 'corregir_jansen_2026_12_06';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• El apellido Jansen ya se corrigió antes. No se hace nada.');
  process.exit(0);
}

// 1) Tarjetas de la Junta Directiva (galería).
const filas = await db.all("SELECT id, nombre FROM directiva WHERE LOWER(nombre) LIKE '%hansen%'");
for (const f of filas) {
  const nuevo = f.nombre.replace(/Hansen/g, 'Jansen').replace(/HANSEN/g, 'JANSEN').replace(/hansen/g, 'jansen');
  const dup = await db.get('SELECT id FROM directiva WHERE nombre = ? AND id <> ?', [nuevo, f.id]);
  if (dup) {
    console.log(`⚠ Ya existe una tarjeta «${nuevo}»: no se renombra «${f.nombre}». Revisa en Directiva cuál dejar.`);
    continue;
  }
  await db.run('UPDATE directiva SET nombre = ? WHERE id = ?', [nuevo, f.id]);
  console.log(`✓ Directiva: «${f.nombre}» → «${nuevo}»`);
}

// 2) Cuentas (titular de la cuenta del cargo, alias).
const cuentas = await db.all("SELECT id, nombre, alias FROM usuarios WHERE LOWER(nombre) LIKE '%hansen%' OR LOWER(COALESCE(alias, '')) LIKE '%hansen%'");
for (const u of cuentas) {
  const arreglar = (t) => (t == null ? t : t.replace(/Hansen/g, 'Jansen').replace(/HANSEN/g, 'JANSEN').replace(/hansen/g, 'jansen'));
  await db.run('UPDATE usuarios SET nombre = ?, alias = ? WHERE id = ?', [arreglar(u.nombre), arreglar(u.alias), u.id]);
  console.log(`✓ Cuenta: «${u.nombre}» → «${arreglar(u.nombre)}»`);
}

if (!filas.length && !cuentas.length) console.log('• No había ningún «Hansen» que corregir.');
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
