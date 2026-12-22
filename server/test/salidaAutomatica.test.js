// Salida automática de invitados a las 24 horas. Se corre con:  cd server && npm test
// Base SQLite temporal y nueva: no toca datos reales.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'salida-auto-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { cerrarInvitadosVencidos } = await import('../src/salidaAutomatica.js');
const { visitantesDentro } = await import('../src/presencia.js');

after(() => rmSync(carpeta, { recursive: true, force: true }));

const HORA = 60 * 60 * 1000;
// Fecha de la bitácora como la guarda SQLite: «AAAA-MM-DD HH:MM:SS» en UTC.
const sqlite = (msx) => new Date(msx).toISOString().slice(0, 19).replace('T', ' ');
const visitante = async (nombre, tipo = 'invitado') => (await db.run(
  'INSERT INTO visitantes (nombre, tipo, codigo) VALUES (?, ?, ?)', [nombre, tipo, `AUTO${nombre.length}${Math.random()}`],
)).lastID;
const entrada = (id, hace, acompanantes = 0) => db.run(
  "INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion, acompanantes, fecha) VALUES ('visitante', ?, 'entrada', ?, ?)",
  [id, acompanantes, sqlite(Date.now() - hace * HORA)],
);

test('a las 24 h sale el invitado (con sus acompañantes); los demás siguen dentro', async () => {
  const viejo = await visitante('Invitado Ficticio Viejo');
  await entrada(viejo, 25, 2);
  const reciente = await visitante('Invitado Ficticio Reciente');
  await entrada(reciente, 2);
  const familiar = await visitante('Familiar Ficticio', 'familiar');
  await entrada(familiar, 30);
  // Entró por la garita (Registro de visitas) hace 26 horas.
  const garita = await visitante('Invitado Ficticio Garita');
  const visita = (await db.run(
    "INSERT INTO visitas (visitante_id, estado, fecha_entrada) VALUES (?, 'dentro', ?)",
    [garita, new Date(Date.now() - 26 * HORA).toISOString()],
  )).lastID;
  // Salió hace rato, pero dejó 2 acompañantes dentro hace 30 horas.
  const sueltos = await visitante('Invitado Ficticio Sueltos');
  await entrada(sueltos, 30, 2);
  await db.run("INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion, acompanantes, fecha) VALUES ('visitante', ?, 'salida', 0, ?)",
    [sueltos, sqlite(Date.now() - 29 * HORA)]);

  const cerrados = await cerrarInvitadosVencidos();
  assert.deepEqual(cerrados.map((c) => c.visitante_id).sort(), [viejo, garita, sueltos].sort());

  const dentro = await visitantesDentro();
  assert.equal(dentro.has(viejo), false);
  assert.equal(dentro.has(garita), false);
  assert.equal(dentro.has(reciente), true);
  assert.equal(dentro.has(familiar), true, 'a los familiares no se les marca la salida');

  // La salida queda marcada como automática, a la hora en que cumplió 24 h.
  const s = await db.get("SELECT barrera, registrado_por, acompanantes, fecha FROM accesos WHERE sujeto_id = ? AND direccion = 'salida'", [viejo]);
  assert.equal(s.barrera, 'auto24');
  assert.equal(s.registrado_por, null);
  assert.equal(Number(s.acompanantes), 2);
  const v = await db.get('SELECT estado, notas FROM visitas WHERE id = ?', [visita]);
  assert.equal(v.estado, 'finalizada');
  assert.match(v.notas, /Salida automática/);
  const suelta = await db.get("SELECT barrera FROM accesos WHERE tipo_sujeto = 'acompanantes' AND sujeto_id = ?", [sueltos]);
  assert.equal(suelta.barrera, 'auto24');

  // Otra pasada no repite nada.
  assert.deepEqual(await cerrarInvitadosVencidos(), []);
});
