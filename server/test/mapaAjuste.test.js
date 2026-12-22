// Pruebas del ajuste de la foto satelital. Se corren con:  cd server && npm test
// Base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'ajuste-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

await import('../src/db.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/mapaAjuste.js');

let servidor; let base; let rol = 'supervisor';
async function pedir(metodo, cuerpo) {
  const r = await fetch(`${base}/a`, { method: metodo, headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { estado: r.status, datos: await r.json() };
}

before(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: 1, nombre: 'Supervisor Ficticio', rol }; next(); });
  app.use('/a', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { servidor?.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('sin ajuste la foto está en cero; el supervisor lo guarda y se puede cambiar', async () => {
  let g = await pedir('GET');
  assert.deepEqual([g.datos.este_m, g.datos.norte_m], [0, 0]);
  let r = await pedir('PUT', { este_m: -12, norte_m: 3 });
  assert.equal(r.estado, 200, r.datos.error);
  g = await pedir('GET');
  assert.deepEqual([g.datos.este_m, g.datos.norte_m, g.datos.por], [-12, 3, 'Supervisor Ficticio']);
  r = await pedir('PUT', { este_m: -14.04, norte_m: 0 });
  g = await pedir('GET');
  assert.deepEqual([g.datos.este_m, g.datos.norte_m], [-14, 0]);
});

test('límites y permisos dicen qué hacer', async () => {
  let r = await pedir('PUT', { este_m: 500, norte_m: 0 });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /Volver a cero/);
  r = await pedir('PUT', { este_m: 'x' });
  assert.equal(r.estado, 400);
  rol = 'patrullero';
  r = await pedir('PUT', { este_m: 1, norte_m: 1 });
  assert.equal(r.estado, 403);
  assert.match(r.datos.error, /supervisor o la oficina/);
  // Leerlo sí puede (lo usan todos los mapas).
  assert.equal((await pedir('GET')).estado, 200);
  rol = 'supervisor';
});
