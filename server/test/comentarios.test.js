// Pruebas del registro de comentarios (solo la Directiva; lo anotado no se
// cambia; solo el administrador borra, con motivo). Se corren con:
//   cd server && npm test
// Usan una base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'comentarios-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { UPLOADS_DIR } = await import('../src/fotos.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/comentarios.js');

let servidor;
let base;
let casa;
const usuarios = {};
const capturas = [];

// Imagen PNG de 1×1 píxel.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

async function pedir(quien, metodo, ruta, cuerpo) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'content-type': 'application/json', 'x-prueba': quien },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const tipo = r.headers.get('content-type') || '';
  return { estado: r.status, datos: tipo.includes('json') ? await r.json() : null, cache: r.headers.get('cache-control') };
}

before(async () => {
  casa = (await db.run('INSERT INTO propietarios (nombre, propiedad) VALUES (?, ?)', ['Dueño Ficticio', 'Casa 998'])).lastID;
  const crear = async (clave, nombre, rol, extra = {}) => {
    const id = (await db.run('INSERT INTO usuarios (nombre, email, password, rol) VALUES (?, ?, ?, ?)', [nombre, `${clave}@prueba.test`, 'x', rol])).lastID;
    usuarios[clave] = { id, nombre, rol, ...extra };
  };
  await crear('admin', 'Admin Ficticio', 'admin');
  await crear('presi', 'Presidencia Ficticia', 'presidente');
  await crear('ofi', 'Oficina Ficticia', 'administracion');
  await crear('segu', 'Garita Ficticia', 'seguridad');
  await crear('miembro', 'Vocal Ficticio', 'propietario', { propietario_id: casa, miembro_directiva: true });
  await crear('vecino', 'Vecino Ficticio', 'propietario', { propietario_id: casa, miembro_directiva: false });
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use((req, _res, next) => { req.usuario = usuarios[req.get('x-prueba')]; next(); });
  app.use('/c', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  servidor?.close();
  for (const c of capturas) rmSync(join(UPLOADS_DIR, c.replace(/^\/uploads\//, '')), { force: true });
  rmSync(carpeta, { recursive: true, force: true });
});

test('solo la Directiva entra al registro', async () => {
  for (const quien of ['ofi', 'segu', 'vecino']) {
    const r = await pedir(quien, 'GET', '/c');
    assert.equal(r.estado, 403, quien);
    assert.match(r.datos.error, /Miembro de la Directiva/);
  }
  for (const quien of ['admin', 'presi', 'miembro']) {
    const r = await pedir(quien, 'GET', '/c');
    assert.equal(r.estado, 200, quien);
    assert.equal(r.datos.puede_borrar, quien === 'admin');
  }
});

test('anotar valida los datos y guarda autor, fecha y quién lo anotó', async () => {
  const bien = { propietario_id: casa, medio: 'whatsapp', medio_detalle: 'Grupo Ficticio', fecha_comentario: '2026-11-20T19:45', texto: 'Comentario ficticio de prueba.' };
  assert.equal((await pedir('presi', 'POST', '/c', { ...bien, propietario_id: null })).estado, 400);
  assert.equal((await pedir('presi', 'POST', '/c', { ...bien, propietario_id: 99999 })).estado, 400);
  assert.equal((await pedir('presi', 'POST', '/c', { ...bien, medio: 'paloma' })).estado, 400);
  assert.equal((await pedir('presi', 'POST', '/c', { ...bien, fecha_comentario: '2099-01-01' })).estado, 400);
  assert.equal((await pedir('presi', 'POST', '/c', { ...bien, texto: 'ok' })).estado, 400);
  const largo = await pedir('presi', 'POST', '/c', { ...bien, texto: 'x'.repeat(5001) });
  assert.equal(largo.estado, 400);
  assert.match(largo.datos.error, /adjunta la captura/);

  const r = await pedir('presi', 'POST', '/c', bien);
  assert.equal(r.estado, 201);
  assert.equal(r.datos.propietario_nombre, 'Dueño Ficticio');
  assert.equal(r.datos.fecha_comentario, '2026-11-20T19:45');
  assert.equal(r.datos.anotado_por_nombre, 'Presidencia Ficticia');
  assert.equal(r.datos.tiene_captura, false);
  assert.equal(r.datos.captura, undefined);

  const otro = await pedir('miembro', 'POST', '/c', { autor_texto: 'Persona Ficticia', medio: 'asamblea', fecha_comentario: '2026-11-01', texto: 'Dicho en la asamblea ficticia.' });
  assert.equal(otro.estado, 201);
  assert.equal(otro.datos.autor_texto, 'Persona Ficticia');
  assert.equal(otro.datos.propietario_id, null);
});

test('lo anotado no se cambia: se agrega una nota', async () => {
  const { datos: c } = await pedir('admin', 'POST', '/c', { propietario_id: casa, medio: 'correo', fecha_comentario: '2026-10-05', texto: 'Texto ficticio con un error.' });
  const put = await pedir('admin', 'PUT', `/c/${c.id}`, { texto: 'cambiado' });
  assert.equal(put.estado, 405);
  assert.match(put.datos.error, /nota de corrección/);
  assert.equal((await pedir('miembro', 'POST', `/c/${c.id}/notas`, { texto: '' })).estado, 400);
  const nota = await pedir('miembro', 'POST', `/c/${c.id}/notas`, { texto: 'Corrección ficticia: fue el día 6.' });
  assert.equal(nota.estado, 201);
  assert.equal(nota.datos.texto, 'Texto ficticio con un error.');
  assert.equal(nota.datos.notas.length, 1);
  assert.equal(nota.datos.notas[0].anotado_por_nombre, 'Vocal Ficticio');
});

test('la captura se guarda en carpeta privada y solo se ve con sesión', async () => {
  const r = await pedir('presi', 'POST', '/c', { propietario_id: casa, medio: 'redes', fecha_comentario: '2026-12-01T13:59', texto: 'Comentario ficticio con captura.', captura_base64: PNG });
  assert.equal(r.estado, 201);
  assert.equal(r.datos.tiene_captura, true);
  const fila = await db.get('SELECT captura FROM comentarios_registro WHERE id = ?', [r.datos.id]);
  capturas.push(fila.captura);
  assert.match(fila.captura, /^\/uploads\/privado\/comentarios\//);
  assert.ok(existsSync(join(UPLOADS_DIR, fila.captura.replace(/^\/uploads\//, ''))));

  const ver = await pedir('miembro', 'GET', `/c/${r.datos.id}/captura`);
  assert.equal(ver.estado, 200);
  assert.equal(ver.cache, 'private, no-store');
  assert.equal((await pedir('ofi', 'GET', `/c/${r.datos.id}/captura`)).estado, 403);
  assert.equal((await pedir('presi', 'POST', '/c', { propietario_id: casa, medio: 'redes', fecha_comentario: '2026-12-01', texto: 'Con imagen mala.', captura_base64: 'data:text/plain;base64,aG9sYQ==' })).estado, 400);
});

test('solo el administrador borra, con motivo, y el registro se conserva', async () => {
  const { datos: c } = await pedir('presi', 'POST', '/c', { propietario_id: casa, medio: 'otro', fecha_comentario: '2026-09-09', texto: 'Anotado por equivocación (ficticio).' });
  assert.equal((await pedir('presi', 'DELETE', `/c/${c.id}`, { motivo: 'Me equivoqué de persona' })).estado, 403);
  assert.equal((await pedir('admin', 'DELETE', `/c/${c.id}`, { motivo: 'no' })).estado, 400);
  assert.equal((await pedir('admin', 'DELETE', `/c/${c.id}?motivo=${encodeURIComponent('Se anotó a la persona equivocada')}`)).estado, 200);
  assert.equal((await pedir('admin', 'DELETE', `/c/${c.id}`, { motivo: 'Otra vez el mismo' })).estado, 404);

  const lista = await pedir('presi', 'GET', '/c');
  assert.ok(!lista.datos.comentarios.some((x) => x.id === c.id));
  const borradosPresi = await pedir('presi', 'GET', '/c?borrados=1');
  assert.ok(!borradosPresi.datos.comentarios.some((x) => x.id === c.id));
  const borrados = await pedir('admin', 'GET', '/c?borrados=1');
  const b = borrados.datos.comentarios.find((x) => x.id === c.id);
  assert.equal(b.motivo_eliminacion, 'Se anotó a la persona equivocada');
  assert.equal(b.eliminado_por_nombre, 'Admin Ficticio');
  assert.equal((await pedir('miembro', 'POST', `/c/${c.id}/notas`, { texto: 'Nota a un borrado.' })).estado, 404);
});
