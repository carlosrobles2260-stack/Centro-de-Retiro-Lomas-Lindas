// Salida automática de invitados al vencer su invitación. Se corre con:  cd server && npm test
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

const { default: db, hoyRD } = await import('../src/db.js');
const { cerrarInvitadosVencidos, finDelDiaRD } = await import('../src/salidaAutomatica.js');
const { visitantesDentro } = await import('../src/presencia.js');
const { revisarFechaHasta, valeElDia } = await import('../src/reglasInvitacion.js');

after(() => rmSync(carpeta, { recursive: true, force: true }));

const dia = (n) => new Date(Date.parse(`${hoyRD()}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mediodia = (d) => Date.parse(`${d}T12:00:00-04:00`);
// Fecha de la bitácora como la guarda SQLite: «AAAA-MM-DD HH:MM:SS» en UTC.
const sqlite = (msx) => new Date(msx).toISOString().slice(0, 19).replace('T', ' ');
let n = 0;
const visitante = async (nombre, { tipo = 'invitado', desde = null, hasta = null } = {}) => (await db.run(
  'INSERT INTO visitantes (nombre, tipo, codigo, fecha_visita, fecha_hasta) VALUES (?, ?, ?, ?, ?)', [nombre, tipo, `AUTO${++n}`, desde, hasta],
)).lastID;
const mov = (id, direccion, msx, acompanantes = 0) => db.run(
  "INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion, acompanantes, fecha) VALUES ('visitante', ?, ?, ?, ?)",
  [id, direccion, acompanantes, sqlite(msx)],
);

test('reglas del «Hasta»: mismo día = un solo día; no antes de llegar; tope de días', () => {
  assert.equal(revisarFechaHasta('', '2027-01-09').valor, null);
  assert.equal(revisarFechaHasta('2027-01-09', '2027-01-09').valor, null);
  assert.equal(revisarFechaHasta('2027-01-10', '2027-01-09').valor, '2027-01-10');
  assert.match(revisarFechaHasta('2027-01-08', '2027-01-09').error, /antes del día en que llega/);
  assert.match(revisarFechaHasta('2027-02-20', '2027-01-09').error, /Cambiar día/);
  const finde = { fecha_visita: '2027-01-09', fecha_hasta: '2027-01-10' };
  assert.equal(valeElDia(finde, '2027-01-10'), true);
  assert.equal(valeElDia(finde, '2027-01-11'), false);
});

test('al vencer la invitación sale el invitado; el del fin de semana sigue dentro', async () => {
  // Invitado de anteayer que se fue sin marcar salida: vencido.
  const viejo = await visitante('Invitado Ficticio Viejo', { desde: dia(-2) });
  await mov(viejo, 'entrada', mediodia(dia(-2)), 2);
  // Fin de semana: llegó ayer y se queda hasta mañana.
  const finde = await visitante('Invitado Ficticio Finde', { desde: dia(-1), hasta: dia(1) });
  await mov(finde, 'entrada', mediodia(dia(-1)));
  // De hoy.
  const hoy = await visitante('Invitado Ficticio Hoy', { desde: dia(0) });
  await mov(hoy, 'entrada', Date.now() - 60 * 1000);
  // Familiar: nunca se le marca la salida.
  const familiar = await visitante('Familiar Ficticio', { tipo: 'familiar' });
  await mov(familiar, 'entrada', mediodia(dia(-3)));
  // Entró por la garita hace dos días, sin día fijo: vence al terminar ese día.
  const garita = await visitante('Invitado Ficticio Garita');
  const visita = (await db.run(
    "INSERT INTO visitas (visitante_id, estado, fecha_entrada) VALUES (?, 'dentro', ?)",
    [garita, new Date(mediodia(dia(-2))).toISOString()],
  )).lastID;
  // Salió hace tres días, pero dejó 2 acompañantes dentro.
  const sueltos = await visitante('Invitado Ficticio Sueltos', { desde: dia(-3) });
  await mov(sueltos, 'entrada', mediodia(dia(-3)), 2);
  await mov(sueltos, 'salida', mediodia(dia(-3)) + 3600e3, 0);

  const cerrados = await cerrarInvitadosVencidos();
  assert.deepEqual(cerrados.map((c) => c.visitante_id).sort(), [viejo, garita, sueltos].sort());

  const dentro = await visitantesDentro();
  assert.equal(dentro.has(viejo), false);
  assert.equal(dentro.has(garita), false);
  assert.equal(dentro.has(finde), true, 'el invitado del fin de semana sigue dentro hasta su último día');
  assert.equal(dentro.has(hoy), true);
  assert.equal(dentro.has(familiar), true, 'a los familiares no se les marca la salida');

  // La salida queda como automática, a las 11:59 p. m. del último día.
  const s = await db.get("SELECT barrera, registrado_por, acompanantes, fecha FROM accesos WHERE sujeto_id = ? AND direccion = 'salida'", [viejo]);
  assert.equal(s.barrera, 'auto');
  assert.equal(s.registrado_por, null);
  assert.equal(Number(s.acompanantes), 2);
  assert.equal(s.fecha, sqlite(finDelDiaRD(dia(-2))));
  const v = await db.get('SELECT estado, notas FROM visitas WHERE id = ?', [visita]);
  assert.equal(v.estado, 'finalizada');
  assert.match(v.notas, /Salida automática/);
  const suelta = await db.get("SELECT barrera FROM accesos WHERE tipo_sujeto = 'acompanantes' AND sujeto_id = ?", [sueltos]);
  assert.equal(suelta.barrera, 'auto');

  // Otra pasada no repite nada; pasado su último día (mañana), sale el del fin
  // de semana (y también el de hoy, cuya invitación venció esta noche).
  assert.deepEqual(await cerrarInvitadosVencidos(), []);
  const despues = await cerrarInvitadosVencidos(finDelDiaRD(dia(1)) + 60 * 1000);
  assert.deepEqual(despues.map((c) => c.visitante_id).sort(), [finde, hoy].sort());
  const sFinde = await db.get("SELECT fecha FROM accesos WHERE sujeto_id = ? AND direccion = 'salida'", [finde]);
  assert.equal(sFinde.fecha, sqlite(finDelDiaRD(dia(1))));
});
