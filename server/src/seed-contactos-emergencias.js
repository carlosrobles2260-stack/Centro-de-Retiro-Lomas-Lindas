// Contactos de interés: separa la tarjeta «Emergencias (9-1-1)» en una tarjeta
// por institución (Bomberos, Ambulancia, Policía Nacional y Medio Ambiente),
// como en el aviso de la Junta Directiva, y reordena las demás.
//
// SEGURO: la tarjeta agrupada se borra solo si sigue como la cargó el sistema
// («Tel.: 911»); si la oficina la cambió, solo se despublica (queda como
// borrador). Las tarjetas nuevas no se duplican (se buscan por título).
// Un solo uso (marca en configuracion).
// Uso: docker compose exec -T server node src/seed-contactos-emergencias.js
import db from './db.js';

const MARCA = 'contactos_emergencias_separadas_2026_12';
const AGRUPADA = 'Emergencias (9-1-1)';

export const EMERGENCIAS = [
  { orden: 2, titulo: 'Bomberos (9-1-1)', descripcion: 'Tel.: 911', contenido: 'Incendios, rescates y fugas de gas.' },
  { orden: 3, titulo: 'Ambulancia (9-1-1)', descripcion: 'Tel.: 911', contenido: 'Emergencias médicas y accidentes con heridos.' },
  { orden: 4, titulo: 'Policía Nacional (9-1-1)', descripcion: 'Tel.: 911', contenido: 'Robos, agresiones y situaciones de peligro.' },
  { orden: 5, titulo: 'Medio Ambiente (9-1-1)', descripcion: 'Tel.: 911', contenido: 'Quemas, tala de árboles y vertidos.' },
];
// Las demás bajan para dejar sitio a las cuatro de emergencias.
const NUEVO_ORDEN = [
  ['Departamento Antirruidos', 6],
  ['Alcaldía de Pedro Brand', 7],
  ['Edesur (electricidad)', 8],
  ['CAASD (agua)', 9],
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• contactos de emergencia ya separados antes. No se hace nada.'); process.exit(0); }

const agrupada = await db.get("SELECT id, descripcion FROM documentos WHERE categoria = 'contactos' AND titulo = ?", [AGRUPADA]);
if (agrupada) {
  if (String(agrupada.descripcion || '').trim() === 'Tel.: 911') {
    await db.run('DELETE FROM documentos WHERE id = ?', [agrupada.id]);
    console.log('– tarjeta agrupada retirada:', AGRUPADA);
  } else {
    await db.run('UPDATE documentos SET publicado = 0 WHERE id = ?', [agrupada.id]);
    console.log('– tarjeta agrupada despublicada (la oficina la había cambiado):', AGRUPADA);
  }
}

for (const c of EMERGENCIAS) {
  const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'contactos' AND titulo = ?", [c.titulo]);
  if (existe) continue;
  await db.run(
    "INSERT INTO documentos (titulo, categoria, descripcion, contenido, publicado, orden) VALUES (?, 'contactos', ?, ?, 1, ?)",
    [c.titulo, c.descripcion, c.contenido, c.orden],
  );
  console.log('✓ contacto publicado:', c.titulo);
}
for (const [titulo, orden] of NUEVO_ORDEN) {
  await db.run("UPDATE documentos SET orden = ? WHERE categoria = 'contactos' AND titulo = ?", [orden, titulo]);
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA],
);
process.exit(0);
