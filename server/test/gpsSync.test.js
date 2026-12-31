// Pruebas de la sincronización con Systrack+ (Traccar) y del aviso de la
// basura. Se corren con:  cd server && npm test
// Usan una base SQLite temporal y un servidor Traccar de mentira: no tocan
// datos reales ni el servidor de Systrack+.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'gps-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

// Reloj fijo: sábado 12-dic-2026, 10:00 a. m. en República Dominicana (14:00 UTC),
// dentro del horario del aviso de la basura.
const AHORA = Date.parse('2026-12-12T14:00:00Z');
const dateNowReal = Date.now;
Date.now = () => AHORA;

const { default: db } = await import('../src/db.js');
const { sincronizar, urlDePosiciones } = await import('../src/gpsSync.js');
const { avisarBasuraCerca } = await import('../src/basura.js');

// Casa ficticia y posiciones a su alrededor.
const CASA = { lat: 18.9000, lng: -70.4000 };
const LEJOS = { lat: 18.9100, lng: -70.4000 };   // ~1.1 km
const CERCA = { lat: 18.9010, lng: -70.4000 };   // ~110 m

let servidor;
let url;
let autorizacion = null;
let respuesta = 200;
let posiciones = [];
const dispositivos = [
  { id: 7, name: 'Basura Rojo', uniqueId: '860000000000071' },
  { id: 8, name: 'Moto Ficticia Sin Registrar', uniqueId: '860000000000082' },
];
const pos = (deviceId, { lat, lng }, minutosAtras = 0, extra = {}) => ({
  id: Math.floor(Math.random() * 1e6), deviceId, latitude: lat, longitude: lng,
  speed: 10, course: 90, valid: true, fixTime: new Date(AHORA - minutosAtras * 60000).toISOString(), ...extra,
});

async function configurar(clave, valor) {
  if (await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave])) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [valor, clave]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, valor]);
}

let vecino;
let camion;
before(async () => {
  servidor = http.createServer((req, res) => {
    autorizacion = req.headers.authorization || null;
    if (respuesta !== 200) { res.writeHead(respuesta); return res.end(); }
    const ruta = new URL(req.url, 'http://x').pathname;
    const cuerpo = ruta === '/api/positions' ? posiciones : ruta === '/api/devices' ? dispositivos : null;
    if (!cuerpo) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(cuerpo));
  });
  await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
  url = `http://127.0.0.1:${servidor.address().port}`;
  await configurar('gps_sync_url', url);
  await configurar('gps_sync_token', 'lectura:clave-ficticia');

  camion = (await db.run("INSERT INTO vehiculos (nombre, tipo, activo) VALUES ('Basura Rojo', 'basura', 1)")).lastID;
  vecino = (await db.run(
    "INSERT INTO usuarios (nombre, email, password, rol, activo, casa_lat, casa_lng, aviso_basura) VALUES ('Vecino Ficticio', 'vecino@prueba.test', 'x', 'propietario', 1, ?, ?, 1)",
    [CASA.lat, CASA.lng])).lastID;
});

after(() => {
  Date.now = dateNowReal;
  servidor?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

const avisosDelVecino = async () => (await db.all("SELECT * FROM avisos WHERE usuario_id = ? AND tipo = 'basura'", [vecino])).length;

test('con solo la dirección del servidor se consulta /api/positions', () => {
  assert.equal(urlDePosiciones('http://10.0.0.1:8082'), 'http://10.0.0.1:8082/api/positions');
  assert.equal(urlDePosiciones('http://10.0.0.1:8082/'), 'http://10.0.0.1:8082/api/positions');
  assert.equal(urlDePosiciones('https://gps.test/api/positions'), 'https://gps.test/api/positions');
});

test('lee Traccar: une por nombre, guarda el IMEI y avisa las unidades que faltan', async () => {
  posiciones = [pos(7, LEJOS, 2), pos(8, LEJOS, 2)];
  const r = await sincronizar();
  assert.equal(r.ok, true, r.error);
  assert.equal(r.formato, 'traccar');
  assert.equal(r.registradas, 1);
  assert.deepEqual(r.sin_vehiculo, ['Moto Ficticia Sin Registrar']);
  assert.equal(autorizacion, 'Basic ' + Buffer.from('lectura:clave-ficticia').toString('base64'));
  const v = await db.get('SELECT gps_id FROM vehiculos WHERE id = ?', [camion]);
  assert.equal(v.gps_id, '860000000000071');
  const p = await db.get('SELECT velocidad, fecha_hora FROM posiciones_gps WHERE vehiculo_id = ?', [camion]);
  assert.equal(Number(p.velocidad), 18.5); // 10 nudos
  assert.equal(p.fecha_hora, '2026-12-12 13:58:00'); // la hora del GPS, no la de la consulta
});

test('la misma posición repetida no se vuelve a guardar', async () => {
  const r = await sincronizar();
  assert.equal(r.registradas, 0);
  assert.equal(r.repetidas, 1);
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM posiciones_gps WHERE vehiculo_id = ?', [camion])).n, 1);
});

test('el camión pasa cerca de la casa: un solo aviso en el día', async () => {
  assert.equal(await avisosDelVecino(), 0);
  posiciones = [pos(7, CERCA, 1)];
  const r = await sincronizar();
  assert.equal(r.registradas, 1);
  assert.deepEqual(r.eventos.map((e) => e.tipo), ['aviso_basura']);
  assert.equal(await avisosDelVecino(), 1);
  posiciones = [pos(7, { lat: CERCA.lat + 0.0003, lng: CERCA.lng }, 0)];
  await sincronizar();
  assert.equal(await avisosDelVecino(), 1);
});

test('posiciones sin señal o atrasadas no avisan', async () => {
  await db.run("DELETE FROM avisos WHERE tipo = 'basura'");
  posiciones = [pos(7, CASA, 0, { valid: false, fixTime: new Date(AHORA + 30000).toISOString() })];
  assert.equal((await sincronizar()).registradas, 0);
  // Una posición de hace 30 minutos (por ejemplo, el GPS se reconectó) ya no avisa.
  const n = await avisarBasuraCerca({ tipo: 'basura' }, LEJOS, CASA, AHORA - 30 * 60000);
  assert.equal(n, 0);
  assert.equal(await avisosDelVecino(), 0);
});

test('los errores dicen qué hacer', async () => {
  respuesta = 401;
  let r = await sincronizar();
  assert.equal(r.ok, false);
  assert.match(r.error, /usuario:clave/);
  respuesta = 404;
  r = await sincronizar();
  assert.match(r.error, /sin nada al final/);
  respuesta = 200;
  await configurar('gps_sync_url', 'http://127.0.0.1:1');
  r = await sincronizar();
  assert.match(r.error, /Revisa la dirección/);
  await configurar('gps_sync_url', 'esto no es una dirección');
  r = await sincronizar();
  assert.match(r.error, /http:\/\//);
  await configurar('gps_sync_url', url);
});
