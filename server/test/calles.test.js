// Pruebas de las calles del residencial. Se corren con:  cd server && npm test
// Base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'calles-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/calles.js');

let servidor; let base;
async function pedir(metodo, ruta, cuerpo) {
  const r = await fetch(`${base}/c${ruta}`, { method: metodo, headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { estado: r.status, datos: await r.json() };
}
const tramo = (lat) => db.run("INSERT INTO calles_tramos (puntos, largo_m) VALUES (?, 100)", [JSON.stringify([[lat, -70.12], [lat + 0.0009, -70.12]])]);

before(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: 1, nombre: 'Supervisor Ficticio', rol: 'supervisor' }; next(); });
  app.use('/c', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { servidor?.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('la pantalla carga el borrador del GPS la primera vez, y una sola vez', async () => {
  let g = await pedir('GET', '/');
  assert.equal(g.estado, 200);
  assert.equal(g.datos.tramos.length, 76);
  assert.ok(g.datos.tramos.every((t) => t.nombre === null && t.origen === 'gps' && t.puntos.length >= 2));
  // Si se borran (p. ej. tramos que no son calle), no vuelven a aparecer.
  await db.run('DELETE FROM calles_tramos');
  g = await pedir('GET', '/');
  assert.equal(g.datos.tramos.length, 0);
  const { cargarBorrador } = await import('../src/routes/calles.js');
  assert.equal((await cargarBorrador()).cargados, 0);
});

test('pone nombre a los tramos y une la misma calle aunque cambien mayúsculas o tildes', async () => {
  const a = (await tramo(18.56)).lastID;
  const b = (await tramo(18.561)).lastID;
  let r = await pedir('PUT', `/${a}`, { nombre: '  Calle  Los   Almendros ' });
  assert.equal(r.estado, 200);
  assert.equal(r.datos.nombre, 'Calle Los Almendros');
  r = await pedir('PUT', `/${b}`, { nombre: 'calle los almendros' });
  assert.equal(r.datos.nombre, 'Calle Los Almendros');
  const g = await pedir('GET', '/');
  assert.deepEqual(g.datos.nombres, ['Calle Los Almendros']);
  assert.equal(g.datos.tramos.find((t) => t.id === a).puntos.length, 2);
  const fila = await db.get('SELECT actualizado_por FROM calles_tramos WHERE id = ?', [a]);
  assert.equal(fila.actualizado_por, 'Supervisor Ficticio');
  // Quitar el nombre.
  r = await pedir('PUT', `/${b}`, { nombre: '' });
  assert.equal(r.datos.nombre, null);
  // Nombre demasiado largo: dice qué hacer.
  r = await pedir('PUT', `/${b}`, { nombre: 'x'.repeat(61) });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /más corto/);
});

test('renombra una calle entera y la junta si el nombre nuevo ya existe', async () => {
  const a = (await tramo(18.562)).lastID;
  const b = (await tramo(18.563)).lastID;
  await pedir('PUT', `/${a}`, { nombre: 'Calle Uno' });
  await pedir('PUT', `/${b}`, { nombre: 'Calle Dos' });
  let r = await pedir('PUT', '/renombrar', { de: 'Calle Uno', a: 'calle dos' });
  assert.equal(r.estado, 200);
  assert.equal(r.datos.nombre, 'Calle Dos');
  assert.equal(r.datos.juntadas, true);
  assert.equal((await db.get('SELECT nombre FROM calles_tramos WHERE id = ?', [a])).nombre, 'Calle Dos');
  r = await pedir('PUT', '/renombrar', { de: 'Calle Dos', a: 'Calle Las Palmas' });
  assert.equal(r.datos.tramos, 2);
  r = await pedir('PUT', '/renombrar', { de: 'No Existe', a: 'Otra' });
  assert.equal(r.estado, 404);
});

test('dibuja un tramo nuevo y borra uno que no es calle', async () => {
  let r = await pedir('POST', '/', { puntos: [[18.5650, -70.1200]] });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /al menos 2 puntos/);
  r = await pedir('POST', '/', { puntos: [[18.5650, -70.1200], [18.5660, -70.1200]], nombre: 'Calle Las Palmas' });
  assert.equal(r.estado, 200);
  assert.ok(r.datos.largo_m > 100 && r.datos.largo_m < 120); // ~111 m
  const t = await db.get('SELECT origen, nombre FROM calles_tramos WHERE id = ?', [r.datos.id]);
  assert.equal(t.origen, 'dibujado');
  assert.equal(t.nombre, 'Calle Las Palmas');
  r = await pedir('DELETE', `/${r.datos.id}`);
  assert.equal(r.estado, 200);
  r = await pedir('DELETE', '/99999');
  assert.equal(r.estado, 404);
});

test('corrige la forma de un tramo sin perder el nombre', async () => {
  const id = (await tramo(18.570)).lastID;
  await pedir('PUT', `/${id}`, { nombre: 'Calle Forma' });
  let r = await pedir('PUT', `/${id}/forma`, { puntos: [[18.570, -70.12], [18.5705, -70.1203], [18.571, -70.12]] });
  assert.equal(r.estado, 200, r.datos.error);
  const t = await db.get('SELECT nombre, puntos, largo_m FROM calles_tramos WHERE id = ?', [id]);
  assert.equal(t.nombre, 'Calle Forma');
  assert.equal(JSON.parse(t.puntos).length, 3);
  assert.ok(t.largo_m > 110 && t.largo_m < 130);
  r = await pedir('PUT', `/${id}/forma`, { puntos: [[18.570, -70.12]] });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /Deshacer/);
});

test('corta un tramo en dos donde se tocó; las dos partes quedan con el nombre', async () => {
  // Recto de sur a norte, ~111 m.
  const id = (await db.run('INSERT INTO calles_tramos (nombre, puntos, largo_m) VALUES (?, ?, 111)', ['Calle Corte', JSON.stringify([[18.580, -70.12], [18.581, -70.12]])])).lastID;
  // Toque a ~40 m del inicio y 5 m al lado de la línea.
  let r = await pedir('POST', `/${id}/cortar`, { lat: 18.58036, lng: -70.11995 });
  assert.equal(r.estado, 200, r.datos.error);
  const [a, b] = r.datos.ids;
  assert.equal(a, id);
  assert.ok(Math.abs(r.datos.largos[0] - 40) <= 2, `largo A ${r.datos.largos[0]}`);
  assert.ok(Math.abs(r.datos.largos[1] - 71) <= 2, `largo B ${r.datos.largos[1]}`);
  const pa = JSON.parse((await db.get('SELECT puntos FROM calles_tramos WHERE id = ?', [a])).puntos);
  const tb = await db.get('SELECT nombre, puntos FROM calles_tramos WHERE id = ?', [b]);
  assert.deepEqual(pa[pa.length - 1], JSON.parse(tb.puntos)[0]); // se tocan en el corte
  assert.equal(tb.nombre, 'Calle Corte');
  // En la punta no hay nada que cortar; lejos de la línea, tampoco.
  r = await pedir('POST', `/${b}/cortar`, { lat: 18.58100, lng: -70.12 });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /punta/);
  r = await pedir('POST', `/${b}/cortar`, { lat: 18.5807, lng: -70.1210 });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /lejos/);
});

test('une dos tramos por las puntas más cercanas, en el orden correcto', async () => {
  const nuevo = (nombre, puntos) => db.run('INSERT INTO calles_tramos (nombre, puntos, largo_m) VALUES (?, ?, 1)', [nombre, JSON.stringify(puntos)]);
  // A va de sur a norte; B está dibujado al revés (de su punta norte hacia A).
  const a = (await nuevo('Calle Unida', [[18.590, -70.12], [18.591, -70.12]])).lastID;
  const b = (await nuevo(null, [[18.592, -70.12], [18.591005, -70.12]])).lastID;
  let r = await pedir('POST', `/${a}/unir`, { con: b });
  assert.equal(r.estado, 200, r.datos.error);
  assert.equal(r.datos.nombre, 'Calle Unida'); // el que no tenía nombre toma el del otro
  assert.ok(Math.abs(r.datos.largo_m - 221) <= 3, `largo ${r.datos.largo_m}`);
  const t = await db.get('SELECT puntos FROM calles_tramos WHERE id = ?', [a]);
  assert.deepEqual(JSON.parse(t.puntos), [[18.590, -70.12], [18.591, -70.12], [18.592, -70.12]]); // un solo punto en la unión
  assert.equal(await db.get('SELECT id FROM calles_tramos WHERE id = ?', [b]), undefined);
  // Lejos: no se unen. Con otro nombre: tampoco. El mismo tramo: tampoco.
  const lejos = (await nuevo(null, [[18.600, -70.12], [18.601, -70.12]])).lastID;
  r = await pedir('POST', `/${a}/unir`, { con: lejos });
  assert.equal(r.estado, 400); assert.match(r.datos.error, /no se tocan/);
  const otra = (await nuevo('Calle Otra', [[18.592, -70.12], [18.593, -70.12]])).lastID;
  r = await pedir('POST', `/${a}/unir`, { con: otra });
  assert.equal(r.estado, 400); assert.match(r.datos.error, /calles distintas/);
  r = await pedir('POST', `/${a}/unir`, { con: a });
  assert.equal(r.estado, 400);
});
