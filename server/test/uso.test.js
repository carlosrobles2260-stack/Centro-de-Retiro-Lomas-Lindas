// Pruebas del registro de entradas y del informe «Uso de la plataforma».
// Se corren con:  cd server && npm test   (base SQLite temporal y nueva).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'uso-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { anotarLatido, olvidarEntradasAbiertas } = await import('../src/ingresos.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/uso.js');

let servidor; let base;
const ids = {};
const MIN = 60 * 1000;
const T0 = Date.parse('2027-02-10T14:00:00Z'); // 10 a. m. en RD

before(async () => {
  ids.dir = (await db.run("INSERT INTO usuarios (nombre, email, password, rol, miembro_directiva) VALUES ('Directivo Ficticio', 'dir@prueba.test', 'x', 'propietario', 1)")).lastID;
  ids.prop = (await db.run("INSERT INTO usuarios (nombre, email, password, rol) VALUES ('Propietaria Ficticia', 'prop@prueba.test', 'x', 'propietario')")).lastID;
  ids.nunca = (await db.run("INSERT INTO usuarios (nombre, email, password, rol) VALUES ('Nunca Entra Ficticio', 'nunca@prueba.test', 'x', 'propietario')")).lastID;
  const app = express();
  app.use('/u', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { servidor?.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('los latidos seguidos son una entrada; una pausa de más de 5 min abre otra', async () => {
  // Directivo: 10 min seguidos, pausa de 20 min, luego 3 min.
  for (let m = 0; m <= 10; m++) await anotarLatido(ids.dir, T0 + m * MIN);
  for (let m = 30; m <= 33; m++) await anotarLatido(ids.dir, T0 + m * MIN);
  // Propietaria: una sola vez, un instante.
  await anotarLatido(ids.prop, T0);
  const filas = await db.all('SELECT usuario_id, segundos FROM ingresos_usuario ORDER BY id');
  assert.deepEqual(filas.filter((f) => f.usuario_id === ids.dir).map((f) => f.segundos), [600, 180]);
  assert.deepEqual(filas.filter((f) => f.usuario_id === ids.prop).map((f) => f.segundos), [0]);
});

test('tras reiniciar el servidor sigue la misma entrada si no pasó la pausa', async () => {
  olvidarEntradasAbiertas();
  await anotarLatido(ids.dir, T0 + 35 * MIN);
  const ultimas = await db.all('SELECT segundos FROM ingresos_usuario WHERE usuario_id = ? ORDER BY id', [ids.dir]);
  assert.equal(ultimas.length, 2);
  assert.equal(ultimas[1].segundos, 300);
});

test('el informe da entradas, tiempo y grupo de cada persona, por fechas', async () => {
  const r = await (await fetch(`${base}/u?desde=2027-02-10&hasta=2027-02-10`)).json();
  const de = (id) => r.personas.find((p) => p.id === id);
  assert.equal(de(ids.dir).grupo, 'directiva');
  assert.equal(de(ids.dir).entradas, 2);
  assert.equal(de(ids.dir).segundos, 900);
  assert.equal(de(ids.prop).grupo, 'propietario');
  assert.equal(de(ids.prop).entradas, 1);
  assert.equal(de(ids.nunca).entradas, 0);
  // Otro día: nadie entró.
  const otro = await (await fetch(`${base}/u?desde=2027-02-11&hasta=2027-02-11`)).json();
  assert.equal(otro.personas.find((p) => p.id === ids.dir).entradas, 0);
  // Detalle de una persona.
  const d = await (await fetch(`${base}/u/${ids.dir}?desde=2027-02-10&hasta=2027-02-10`)).json();
  assert.equal(d.entradas.length, 2);
  assert.equal(d.entradas[0].segundos, 300); // la más reciente primero
});
