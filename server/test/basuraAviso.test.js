// Pruebas del aviso de la basura a mano. Se corren con:  cd server && npm test
// Base SQLite temporal y nueva: no tocan datos reales ni mandan avisos reales.
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'basura-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/basuraAviso.js');

let servidor; let base;
const CASA = [18.5660, -70.1226];
const ids = {};
async function pedir(cuerpo) {
  const r = await fetch(`${base}/b`, { method: cuerpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { estado: r.status, datos: await r.json() };
}

before(async () => {
  // 10 a. m. en República Dominicana.
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-03-01T14:00:00Z') });
  const casa = (n, lat, lng) => db.run("INSERT INTO usuarios (nombre, email, password, rol, casa_lat, casa_lng, aviso_basura) VALUES (?, ?, 'x', 'propietario', ?, ?, 1)", [n, `${n}@prueba.test`, lat, lng]);
  ids.cerca = (await casa('cerca', CASA[0], CASA[1])).lastID;
  ids.lejos = (await casa('lejos', CASA[0] + 0.01, CASA[1])).lastID; // ~1,1 km
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: 1, nombre: 'Garita Ficticia', rol: 'jefe_garita' }; next(); });
  app.use('/b', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { mock.timers.reset(); servidor?.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('avisa solo a las casas cerca del punto, una vez al día', async () => {
  const r = await pedir({ lat: CASA[0] + 0.001, lng: CASA[1] }); // ~110 m
  assert.equal(r.estado, 200);
  assert.equal(r.datos.avisados, 1);
  assert.ok(await db.get("SELECT id FROM avisos WHERE usuario_id = ? AND clave LIKE 'basura:%'", [ids.cerca]));
  assert.equal(await db.get('SELECT id FROM avisos WHERE usuario_id = ?', [ids.lejos]), undefined);
  const otra = await pedir({ lat: CASA[0], lng: CASA[1] });
  assert.equal(otra.datos.avisados, 0);
  assert.equal(otra.datos.ya_avisados, 1);
});

test('lejos de las casas dice qué hacer', async () => {
  const r = await pedir({ lat: CASA[0] - 0.02, lng: CASA[1] });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /Avisar a todos/);
  assert.match((await pedir({})).datos.error, /Toca en el mapa/);
});

test('«salió la basura» llega a todas las casas con el aviso, y queda en la lista de hoy', async () => {
  const r = await pedir({ todos: true });
  assert.equal(r.datos.avisados, 2);
  const g = await pedir();
  assert.equal(g.datos.casas.length, 2);
  assert.equal(g.datos.hoy.length, 3); // dos por zona (prueba 1) y este
  assert.equal(g.datos.hoy[0].todos, 1);
});

test('de noche no se manda', async () => {
  mock.timers.setTime(Date.parse('2027-03-02T02:00:00Z')); // 10 p. m.
  const r = await pedir({ todos: true });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /6 a\. m\. a 7 p\. m\./);
});
