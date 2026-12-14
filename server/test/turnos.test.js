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

// ===== Calendario por día y ausencia de varios días =====
const hoyRDp = () => new Date(Date.now() - 4 * 3600e3).toISOString().slice(0, 10);
const mas = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
async function llamar(metodo, ruta, cuerpo) {
  const r = await fetch(`${base}/t${ruta}`, { method: metodo, headers: { 'content-type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { estado: r.status, datos: await r.json() };
}

test('el día muestra quién trabaja y quién está libre y descansado', async () => {
  const d1 = mas(hoyRDp(), 1);
  const e = async (n) => (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES (?, 'seguridad', 1)", [n])).lastID;
  const noche0 = await e('Noche Anterior Ficticio');
  const libre = await e('Libre Ficticio');
  const trabaja = await e('Trabaja Ficticio');
  await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, 'patrulla', '18:00', '07:00', 'nocturno', 'auto', 'programado')", [noche0, hoyRDp()]);
  const tid = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, 'patrulla', '07:00', '18:00', 'diurno', 'auto', 'programado')", [trabaja, d1])).lastID;
  const r = await llamar('GET', `/dia?fecha=${d1}`);
  assert.equal(r.estado, 200, r.datos.error);
  assert.deepEqual(r.datos.turnos.map((t) => t.empleado_id), [trabaja]);
  const disp = Object.fromEntries(r.datos.disponibles.map((x) => [x.id, x]));
  assert.ok(!disp[trabaja]);
  assert.equal(disp[libre].puede_dia, true);
  assert.equal(disp[noche0].puede_dia, false);   // salió de la noche a las 7 a. m.
  assert.equal(disp[noche0].puede_noche, true);

  // Pasar el turno de día a noche desde el calendario.
  const p = await llamar('PUT', `/${tid}`, { tipo: 'nocturno', motivo: 'Pasado al turno de noche' });
  assert.equal(p.estado, 200, p.datos.error);
  assert.equal(p.datos.tipo, 'nocturno');
  assert.equal(p.datos.hora_inicio, '18:00');
  // No se puede poner a alguien dos veces en la misma tanda.
  const t2 = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, 'patrulla', '18:00', '07:00', 'nocturno', 'manual', 'programado')", [libre, d1])).lastID;
  const dup = await llamar('PUT', `/${t2}`, { empleado_id: trabaja, motivo: 'prueba' });
  assert.equal(dup.estado, 409);
});

test('ausencia de varios días: la app propone y el supervisor confirma', async () => {
  const d1 = mas(hoyRDp(), 2); const d2 = mas(hoyRDp(), 3);
  const e = async (n, puesto) => {
    const id = (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES (?, 'seguridad', 1)", [n])).lastID;
    if (puesto) await db.run("INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, activo) VALUES (?, ?, 'L', '2027-01-01', 1)", [id, puesto]);
    return id;
  };
  const accidentado = await e('Accidentado Ficticio');
  const jg = await e('Jefe Libre Ficticio', 'jefe_garita');
  const t1 = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, 'jefe_garita', '07:00', '18:00', 'diurno', 'auto', 'programado')", [accidentado, d1])).lastID;
  const t2 = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado) VALUES (?, ?, 'jefe_garita', '07:00', '18:00', 'diurno', 'auto', 'programado')", [accidentado, d2])).lastID;

  assert.match((await llamar('GET', `/ausencia?empleado_id=${accidentado}&desde=${d1}&hasta=${mas(hoyRDp(), 40)}`)).datos.error, /4 semanas/);
  const prop = await llamar('GET', `/ausencia?empleado_id=${accidentado}&desde=${d1}&hasta=${d2}`);
  assert.equal(prop.estado, 200, prop.datos.error);
  assert.deepEqual(prop.datos.turnos.map((t) => t.id), [t1, t2]);
  assert.equal(prop.datos.turnos[0].propuesto_id, jg); // misma función primero

  const ok = await llamar('POST', '/ausencia', { empleado_id: accidentado, desde: d1, hasta: d2, motivo: 'accidente', asignaciones: { [t1]: jg, [t2]: null } });
  assert.equal(ok.estado, 200, ok.datos.error);
  assert.deepEqual([ok.datos.cubiertos, ok.datos.sin_cubrir], [1, 1]);
  const a = await db.get('SELECT empleado_id, estado FROM turnos WHERE id = ?', [t1]);
  const b = await db.get('SELECT estado, motivo FROM turnos WHERE id = ?', [t2]);
  assert.equal(a.empleado_id, jg);
  assert.equal(b.estado, 'cancelado');
  assert.match(b.motivo, /^SIN CUBRIR/);
});

test('no deja poner dos veces a la misma persona y se puede quitar un error sin dejar rastro', async () => {
  const F = '2027-01-20';
  const emp = (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES ('Doble Ficticio', 'seguridad', 1)")).lastID;
  const agregar = () => fetch(`${base}/t`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ empleado_id: emp, fecha: F, tipo: 'diurno', puesto: 'patrulla', motivo: 'Agregado desde el calendario' }) });
  const r1 = await agregar();
  assert.equal(r1.status, 201);
  const { id } = await r1.json();
  const r2 = await agregar();
  assert.equal(r2.status, 409);
  assert.match((await r2.json()).error, /ya está en el turno de día/);
  // De noche sí se puede (otro turno).
  const noche = await fetch(`${base}/t`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ empleado_id: emp, fecha: F, tipo: 'nocturno', motivo: 'x' }) });
  assert.equal(noche.status, 201);
  // Quitar el de día: se borra el turno y su nota de «agregado».
  const q = await fetch(`${base}/t/${id}`, { method: 'DELETE' });
  assert.equal(q.status, 200);
  assert.equal((await q.json()).sin_historial, true);
  assert.equal(await db.get('SELECT id FROM turnos WHERE id = ?', [id]), undefined);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM turnos_cambios WHERE turno_id = ?', [id])).n, 0);
  // Los de la rotación no se quitan: se marca «No puede».
  const auto = (await db.get("SELECT id FROM turnos WHERE origen = 'auto' LIMIT 1")).id;
  const qa = await fetch(`${base}/t/${auto}`, { method: 'DELETE' });
  assert.equal(qa.status, 400);
  assert.match((await qa.json()).error, /No puede/);
});

test('repetido en el mismo turno (caso Jhon): se puede quitar y no se vuelve a crear', async () => {
  const { generarTurnos } = await import('../src/turnosAuto.js');
  const F = mas(hoyRDp(), 5);
  const emp = (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES ('Repetido Ficticio', 'seguridad', 1)")).lastID;
  const rot = (await db.run("INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, activo) VALUES (?, 'patrulla', 'N', ?, 1)", [emp, F])).lastID;
  // Turno de noche de la rotación y otro suyo en la misma noche marcado «no puede».
  const auto = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, rotacion_id, estado, motivo) VALUES (?, ?, 'patrulla', '18:00', '07:00', 'nocturno', 'auto', ?, 'programado', 'Pasado al turno de noche')", [emp, F, rot])).lastID;
  const sinCubrir = (await db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado, motivo) VALUES (?, ?, 'patrulla', '18:00', '07:00', 'nocturno', 'manual', 'cancelado', 'SIN CUBRIR: Repetido Ficticio no puede (accidente).')", [emp, F])).lastID;
  // Quitar el repetido, aunque sea de la rotación.
  const q = await llamar('DELETE', `/${auto}`);
  assert.equal(q.estado, 200, q.datos.error);
  assert.equal(await db.get('SELECT id FROM turnos WHERE id = ?', [auto]), undefined);
  assert.equal((await db.get('SELECT rotacion_id FROM turnos WHERE id = ?', [sinCubrir])).rotacion_id, rot);
  assert.match((await db.get("SELECT motivo FROM turnos_cambios WHERE accion = 'quitado' ORDER BY id DESC")).motivo, /repetido/);
  // Ya no se le puede volver a agregar a esa noche: figura que no puede.
  const otra = await llamar('POST', '', { empleado_id: emp, fecha: F, tipo: 'nocturno', motivo: 'x' });
  assert.equal(otra.estado, 409);
  assert.match(otra.datos.error, /no puede.*Poner a alguien/s);
  // La rotación no lo vuelve a crear esa noche.
  await generarTurnos({ rotacionId: rot });
  assert.equal((await db.all("SELECT id FROM turnos WHERE empleado_id = ? AND fecha = ? AND estado <> 'cancelado'", [emp, F])).length, 0);
  // Las noches siguientes sí las crea.
  assert.ok(await db.get("SELECT id FROM turnos WHERE empleado_id = ? AND fecha = ? AND estado = 'programado'", [emp, mas(F, 1)]));
});

test('ausencia sobre un turno donde la persona ya figura sin cubrir: no deja dos huecos suyos', async () => {
  const e = (await db.run("INSERT INTO empleados (nombre, departamento, activo) VALUES ('Doble Hueco Ficticio', 'seguridad', 1)")).lastID;
  const f = mas(hoyRDp(), 2);
  const ins = (estado, motivo) => db.run("INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, estado, motivo) VALUES (?, ?, 'patrulla', '18:00', '07:00', 'nocturno', 'auto', ?, ?)", [e, f, estado, motivo]);
  await ins('cancelado', 'SIN CUBRIR: Doble Hueco Ficticio no puede (accidente).');
  const activo = (await ins('programado', 'Pasado al turno de noche')).lastID;
  const r = await llamar('POST', '/ausencia', { empleado_id: e, desde: f, hasta: f, motivo: 'accidente', asignaciones: { [activo]: null } });
  assert.equal(r.estado, 200, r.datos.error);
  const quedan = await db.all('SELECT estado FROM turnos WHERE empleado_id = ? AND fecha = ?', [e, f]);
  assert.deepEqual(quedan.map((t) => t.estado), ['cancelado']); // un solo hueco
});
