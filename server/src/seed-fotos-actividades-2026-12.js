// Fotos de las actividades de diciembre de 2026, guardadas de los grupos de
// WhatsApp «ASOPROLOLI» y «Directiva 2024 - 2026». Carlos, 27-dic-2026: «En
// actividades no figuran las de chapeo y otras con sus fotos».
// «📸 Actividades realizadas» muestra fotos: cada carpeta de
// server/seed-fotos/actividades-2026-12/ se une a su actividad de la Agenda
// (actividad_id), como las fotos que se suben desde la Agenda: salen juntas en
// una tarjeta y se pueden quitar una por una. Si la actividad no está en la
// Agenda (los chapeos, que se habían cargado solo como aviso), se crea con su
// fecha (ya pasada: no manda recordatorios).
// No manda notificaciones. Cada carpeta se carga UNA sola vez (su marca): si
// la oficina quita una foto, no reaparece. Una carpeta vacía no hace nada.
// Uso: docker compose exec -T server node src/seed-fotos-actividades-2026-12.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db from './db.js';
import { UPLOADS_DIR } from './fotos.js';

const ACTIVIDADES = [
  {
    carpeta: 'nacimiento', fecha: '2026-12-12',
    // Con el nombre de hoy o el de antes (ver seed-arbolito-nombre-2026.js).
    titulos: ['Encendido del arbolito de Navidad', 'Encendido del nacimiento'],
  },
  {
    carpeta: 'chapeo-rio', fecha: '2026-12-16', tipo: 'otra',
    titulos: ['Chapeo y limpieza del balneario del río'], // ya en la agenda (seed-agenda-chapeos-2026-12.js)
    descripcion: 'Se hizo el chapeo y la limpieza del balneario del río. La Junta Directiva pide a todos recoger sus '
      + 'residuos (botellas, plásticos, restos de comida y bebidas), ponerlos en fundas y echarlos en los zafacones. '
      + 'Un balneario limpio es responsabilidad de todos. Cuidemos nuestro río.',
  },
  {
    carpeta: 'brindis', fecha: '2026-12-19', tipo: 'social',
    titulos: ['Brindis de Navidad con los empleados'],
    descripcion: 'Compartir navideño con los empleados del proyecto, con entrega de canastas navideñas y de la regalía '
      + 'pascual. La Junta Directiva agradece a los propietarios que colaboraron con artículos para las canastas y con '
      + 'donaciones para el personal.',
  },
  {
    carpeta: 'chapeo-lorie', fecha: '2026-12-21', tipo: 'otra',
    titulos: ['Chapeo de la calle Joaquín Lorié'],
    descripcion: 'Chapeo de la calle Joaquín Lorié y limpieza de los plásticos desde la autopista Duarte hasta la garita.',
  },
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ORIGEN = path.join(__dirname, '..', 'seed-fotos', 'actividades-2026-12');
const DESTINO = path.join(UPLOADS_DIR, 'documentos');
const esFoto = (f) => /\.(jpe?g|png|webp)$/i.test(f);

for (const a of ACTIVIDADES) {
  const marca = `fotos_actividades_2026_12_${a.carpeta}`;
  if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [marca])) { console.log('• ya cargadas antes:', a.carpeta); continue; }
  const dir = path.join(ORIGEN, a.carpeta);
  const fotos = fs.existsSync(dir) ? fs.readdirSync(dir).filter(esFoto).sort() : [];
  if (!fotos.length) { console.log('• sin fotos todavía:', a.carpeta); continue; }

  // La actividad de la Agenda (por título y fecha); si no está, se crea.
  let act = await db.get(
    `SELECT id, titulo, fecha FROM actividades_programadas WHERE fecha = ? AND titulo IN (${a.titulos.map(() => '?').join(', ')}) ORDER BY id LIMIT 1`,
    [a.fecha, ...a.titulos],
  );
  if (!act) {
    if (!a.descripcion) { console.log('⚠ no está en la agenda (no se cargan sus fotos):', a.titulos[0]); continue; }
    const r = await db.run(
      'INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion) VALUES (?, ?, ?, NULL, NULL, NULL, ?)',
      [a.titulos[0], a.tipo || 'otra', a.fecha, a.descripcion],
    );
    act = { id: r.lastID, titulo: a.titulos[0], fecha: a.fecha };
    console.log('✓ agenda:', a.fecha, a.titulos[0]);
  }

  fs.mkdirSync(DESTINO, { recursive: true });
  let orden = Number((await db.get('SELECT MAX(orden) AS m FROM documentos WHERE actividad_id = ?', [act.id]))?.m) || 0;
  for (const f of fotos) {
    const nombre = `actividad-${a.fecha}-${a.carpeta}-${f.toLowerCase()}`;
    const ruta = `/uploads/documentos/${nombre}`;
    if (await db.get('SELECT id FROM documentos WHERE archivo = ?', [ruta])) continue;
    fs.copyFileSync(path.join(dir, f), path.join(DESTINO, nombre));
    orden += 1;
    await db.run(
      "INSERT INTO documentos (titulo, categoria, archivo, fecha, publicado, orden, actividad_id) VALUES (?, 'actividades', ?, ?, 1, ?, ?)",
      [act.titulo, ruta, act.fecha, orden, act.id],
    );
  }
  console.log(`✓ ${fotos.length} foto(s) unidas a «${act.titulo}»`);
  await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
    [marca, new Date().toISOString(), marca]);
}
process.exit(0);
