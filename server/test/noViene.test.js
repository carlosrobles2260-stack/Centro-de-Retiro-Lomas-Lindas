// «🚫 Ya no viene» en Visitas de hoy. Se corre con:  cd server && npm test
// Base SQLite temporal y nueva: no toca datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'noviene-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db, hoyRD } = await import('../src/db.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/acceso.js');
const { invitadosEsperadosHoy } = await import('../src/esperados.js');

let servidor; let base;
const pedir = async (ruta, cuerpo) => {
  const r = await fetch(`${base}/a${ruta}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
  return { estado: r.status, datos: await r.json() };
};

before(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: 1, nombre: 'Garita Ficticia', rol: 'jefe_garita' }; next(); });
  app.use('/a', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => { servidor?.close(); rmSync(carpeta, { recursive: true, force: true }); });

test('«Ya no viene» lo saca de sin llegar; deshacer lo devuelve; si ya entró, no deja', async () => {
  const hoy = hoyRD();
  const id = (await db.run("INSERT INTO visitantes (nombre, tipo, acompanantes, fecha_visita, codigo) VALUES ('Invitado Ficticio', 'invitado', 3, ?, 'NOVIENE1')", [hoy])).lastID;
  const esta = async () => (await invitadosEsperadosHoy()).personas.some((p) => p.id === id);
  assert.equal(await esta(), true);
  assert.equal((await invitadosEsperadosHoy()).dia, hoy);

  let r = await pedir(`/visitante/${id}/no-viene`);
  assert.equal(r.estado, 200, r.datos.error);
  assert.equal(await esta(), false);
  assert.equal((await invitadosEsperadosHoy({ detalle: false })).total, 0);

  r = await pedir(`/visitante/${id}/no-viene`, { deshacer: true });
  assert.equal(r.estado, 200);
  assert.equal(await esta(), true);

  await db.run("INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion) VALUES ('visitante', ?, 'entrada')", [id]);
  r = await pedir(`/visitante/${id}/no-viene`);
  assert.equal(r.estado, 409);
  assert.match(r.datos.error, /ya entró/);

  r = await pedir('/visitante/999999/no-viene');
  assert.equal(r.estado, 404);
});
