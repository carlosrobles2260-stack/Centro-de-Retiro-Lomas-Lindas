// Carga los CONTACTOS DE INTERÉS reales del portal del propietario (categoría
// 'contactos'), ya PUBLICADOS, y retira los borradores de ejemplo que reemplazan.
//
// Una sola vez (marcado en configuracion) para no pisar ediciones que el
// administrador haga luego desde el panel. Los teléfonos de la Directiva se
// dejan pendientes (se llenan cuando los tengan).
//
// Uso: docker compose exec -T server node src/seed-contactos-interes.js
import db from './db.js';

const MARCA = 'contactos_interes_2026_11';

// Borradores de ejemplo que estos datos reales reemplazan (solo se borran si
// siguen como borrador sin publicar; 'Directiva' se conserva como pendiente).
const EJEMPLOS_A_RETIRAR = ['Oficina administrativa', 'Garita / Seguridad (24 horas)', 'Emergencias'];

const CONTACTOS = [
  { orden: 1, titulo: 'Oficina administrativa · Garita / Seguridad (24h)',
    descripcion: 'Tel.: 809-559-8337',
    contenido: 'Portón y oficina, las 24 horas. Para accesos, visitas, incidentes, pagos y trámites de la asociación.' },
  { orden: 2, titulo: 'Emergencias (9-1-1)',
    descripcion: 'Tel.: 911',
    contenido: 'Bomberos, Ambulancia, Policía Nacional y Medio Ambiente.' },
  { orden: 3, titulo: 'Departamento Antirruidos',
    descripcion: 'Tel.: 212',
    contenido: 'Para denuncias por ruido.' },
  { orden: 4, titulo: 'Alcaldía de Pedro Brand',
    descripcion: 'Tel.: 849-326-1111',
    contenido: '' },
  { orden: 5, titulo: 'Edesur (electricidad)',
    descripcion: 'Tel.: 809-683-9393',
    contenido: 'Averías y servicio eléctrico.' },
  { orden: 6, titulo: 'CAASD (agua)',
    descripcion: 'Tel.: 809-562-3500',
    contenido: 'Acueducto y alcantarillado.' },
];

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• contactos de interés ya cargados antes. No se hace nada.'); process.exit(0); }

// Retira los borradores de ejemplo (solo si siguen sin publicar).
for (const titulo of EJEMPLOS_A_RETIRAR) {
  const r = await db.run(
    "DELETE FROM documentos WHERE categoria = 'contactos' AND publicado = 0 AND titulo = ?",
    [titulo]
  );
  if (r.changes) console.log('– borrador de ejemplo retirado:', titulo);
}

// Inserta/actualiza los contactos reales como publicados.
let n = 0;
for (const c of CONTACTOS) {
  const existe = await db.get("SELECT id FROM documentos WHERE categoria = 'contactos' AND titulo = ?", [c.titulo]);
  if (existe) {
    await db.run(
      'UPDATE documentos SET descripcion = ?, contenido = ?, publicado = 1, orden = ? WHERE id = ?',
      [c.descripcion, c.contenido || null, c.orden, existe.id]
    );
    console.log('↻ actualizado y publicado:', c.titulo);
  } else {
    await db.run(
      `INSERT INTO documentos (titulo, categoria, descripcion, contenido, publicado, orden)
       VALUES (?, 'contactos', ?, ?, 1, ?)`,
      [c.titulo, c.descripcion, c.contenido || null, c.orden]
    );
    console.log('✓ contacto publicado:', c.titulo);
  }
  n++;
}

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log(`\nListo. Contactos de interés publicados: ${n}.`);
process.exit(0);
