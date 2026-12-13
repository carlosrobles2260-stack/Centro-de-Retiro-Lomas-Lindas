// Pruebas de «Sustituir a alguien» en Turnos. Se corren con:  cd server && npm test
// Usan una base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'turnos-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/turnos.js');

let servidor;
let base;
const FECHA = '2027-01-15';
const ids = {};

async function pedir(cuerpo) {
  const r = await fetch(`${base}/t/sustituir`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) });
  return { estado: r.status, datos: await r.json() };
}

before(async () => {
  const sup = (await db.run("INSERT INTO usuarios (nombre, email, password, rol) VALUES ('Supervisor Ficticio', 'sup@prueba.test', 'x', 'supervisor')")).lastID;
  for (const n of ['Ausente Ficticio', 'Cubre Ficticio', 'Ya En Turno Ficticio', 'Sin Turno Ficticio']) {
    ids[n] = (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES (?, 'seguridad', 1)", [n])).lastID;
  }
  const turno = (emp, ini, fin, tipo, puesto = 'patrulla') => db.run(
    "INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, ?, ?, ?, ?, 'auto', 'programado')",
    [emp, FECHA, puesto, ini, fin, tipo]);
  await turno(ids['Ausente Ficticio'], '18:00', '07:00', 'nocturno');
  await turno(ids['Ya En Turno Ficticio'], '18:00', '07:00', 'nocturno', 'jefe_garita');
  await turno(ids['Cubre Ficticio'], '07:00', '18:00', 'diurno');
  await db.run("INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, activo) VALUES (?, 'jefe_garita', 'D,N,L', '2027-01-01', 1)", [ids['Sin Turno Ficticio']]);

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: sup, rol: 'supervisor' }; next(); });
  app.use('/t', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  servidor?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

test('valida los datos y dice qué hacer', async () => {
  const bien = { ausente_id: ids['Ausente Ficticio'], cubre_id: ids['Cubre Ficticio'], fecha: FECHA, tipo: 'nocturno', motivo: 'tuvo un accidente' };
  assert.match((await pedir({ ...bien, ausente_id: null })).datos.error, /no puede venir/);
  assert.match((await pedir({ ...bien, cubre_id: null })).datos.error, /cubrir/);
  assert.match((await pedir({ ...bien, cubre_id: bien.ausente_id })).datos.error, /Cancelar turno/);
  assert.match((await pedir({ ...bien, motivo: '' })).datos.error, /razón/);
  const ocupado = await pedir({ ...bien, cubre_id: ids['Ya En Turno Ficticio'] });
  assert.equal(ocupado.estado, 409);
  assert.match(ocupado.datos.error, /ya trabaja en ese turno de noche/);
});

test('si el ausente tiene turno, pasa a nombre de quien cubre', async () => {
  // «Cubre» trabaja de día ese mismo día: puede cubrir la noche.
  const r = await pedir({ ausente_id: ids['Ausente Ficticio'], cubre_id: ids['Cubre Ficticio'], fecha: FECHA, tipo: 'nocturno', motivo: 'tuvo un accidente' });
  assert.equal(r.estado, 200, r.datos.error);
  assert.equal(r.datos.accion, 'cambiado');
  assert.equal(r.datos.turnos[0].empleado_id, ids['Cubre Ficticio']);
  assert.equal(r.datos.turnos[0].puesto, 'patrulla');
  assert.match(r.datos.turnos[0].motivo, /No viene Ausente Ficticio: tuvo un accidente\. Lo cubre Cubre Ficticio/);
  const noche = await db.all("SELECT empleado_id FROM turnos WHERE fecha = ? AND tipo = 'nocturno' AND estado <> 'cancelado'", [FECHA]);
  assert.ok(!noche.some((t) => t.empleado_id === ids['Ausente Ficticio']));
  const h = await db.get("SELECT * FROM turnos_cambios WHERE accion = 'cambio' ORDER BY id DESC");
  assert.match(h.detalle, /Ausente Ficticio → Cubre Ficticio/);
});

test('si el ausente no tiene turno cargado, se agrega el de quien cubre con su puesto', async () => {
  const r = await pedir({ ausente_id: ids['Sin Turno Ficticio'], cubre_id: ids['Ausente Ficticio'], fecha: FECHA, tipo: 'diurno', motivo: 'está enfermo' });
  assert.equal(r.estado, 201, r.datos.error);
  assert.equal(r.datos.accion, 'agregado');
  const t = r.datos.turnos[0];
  assert.equal(t.empleado_id, ids['Ausente Ficticio']);
  assert.equal(t.puesto, 'jefe_garita'); // el de la rotación del ausente
  assert.equal(t.hora_inicio, '07:00');
  assert.equal(t.origen, 'manual');
});
