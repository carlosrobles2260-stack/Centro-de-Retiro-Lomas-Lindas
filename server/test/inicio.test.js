// Pruebas del inicio personalizable («anclar al inicio»).
// Se corren con:  cd server && npm test
// Usan una base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'inicio-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { inicializarPermisos, fijarPermiso } = await import('../src/permisos.js');
const inicio = await import('../src/inicio.js');
const { MAXIMO } = await import('../src/modulosInicio.js');
const { default: express } = await import('express');
const { default: rutasInicio } = await import('../src/routes/inicio.js');

let servidor;
let base;
const usuarios = {};

// Usuario ficticio por rol (la ruta recibe req.usuario como lo pone requiereAuth).
async function crearUsuario(rol) {
  const r = await db.run('INSERT INTO usuarios (nombre, email, password, rol) VALUES (?, ?, ?, ?)',
    [`Prueba ${rol}`, `${rol}@prueba.test`, 'x', rol]);
  usuarios[rol] = { id: r.lastID, rol };
}

async function pedir(rol, metodo, ruta, cuerpo) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'content-type': 'application/json', 'x-rol': rol },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { estado: r.status, datos: await r.json() };
}

before(async () => {
  await inicializarPermisos();
  await inicio.sembrarInicioDefecto();
  for (const rol of ['seguridad', 'jefe_garita', 'supervisor', 'patrullero', 'administracion', 'presidente', 'directiva', 'admin', 'propietario']) {
    await crearUsuario(rol);
  }
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = usuarios[req.headers['x-rol']]; next(); });
  app.use('/inicio', rutasInicio);
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  servidor?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

const claves = (lista) => lista.map((x) => x.clave);

test('sin personalizar, cada rol recibe el inicio por defecto de su rol', async () => {
  const esperado = {
    seguridad: ['porton', 'visitas', 'incidentes'],
    jefe_garita: ['porton', 'visitas', 'incidentes'],
    supervisor: ['porton', 'visitas', 'incidentes', 'rondas', 'turnos'],
    patrullero: ['rondas', 'incidentes'],
  };
  for (const [rol, lista] of Object.entries(esperado)) {
    const { estado, datos } = await pedir(rol, 'GET', '/inicio');
    assert.equal(estado, 200);
    assert.equal(datos.personalizado, false);
    assert.deepEqual(claves(datos.recuadros), lista, rol);
  }
  // Directiva, presidencia y administrador: 10 (el máximo); lo demás desde ☰.
  for (const rol of ['presidente', 'directiva', 'admin', 'administracion']) {
    const { datos } = await pedir(rol, 'GET', '/inicio');
    assert.equal(datos.recuadros.length, MAXIMO, rol);
    assert.equal(datos.maximo, MAXIMO);
  }
});

test('el inicio por defecto sale de configuracion y se puede cambiar sin tocar el código', async () => {
  await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?',
    [JSON.stringify([{ clave: 'rondas' }, { clave: 'mapa', tamano: 'ancho' }]), 'inicio_defecto_patrullero']);
  const { datos } = await pedir('patrullero', 'GET', '/inicio');
  assert.deepEqual(datos.recuadros, [{ clave: 'rondas', tamano: 'normal' }, { clave: 'mapa', tamano: 'ancho' }]);
  // La siembra no pisa el cambio.
  await inicio.sembrarInicioDefecto();
  const otra = await pedir('patrullero', 'GET', '/inicio');
  assert.deepEqual(claves(otra.datos.recuadros), ['rondas', 'mapa']);
});

test('el catálogo solo trae módulos permitidos (el cliente nunca ve los demás)', async () => {
  const { datos } = await pedir('seguridad', 'GET', '/inicio');
  const c = new Set(claves(datos.catalogo));
  assert.ok(c.has('porton') && c.has('visitas'));
  for (const prohibido of ['cuentas_por_cobrar', 'panel_financiero', 'nomina', 'usuarios', 'permisos', 'control_acceso']) {
    assert.ok(!c.has(prohibido), prohibido);
  }
  const admin = await pedir('admin', 'GET', '/inicio');
  assert.ok(claves(admin.datos.catalogo).includes('permisos'));
});

test('guarda el orden y el tamaño, y los devuelve igual', async () => {
  const lista = [{ clave: 'incidentes', tamano: 'ancho' }, { clave: 'rondas', tamano: 'normal' }, { clave: 'porton', tamano: 'normal' }];
  const put = await pedir('supervisor', 'PUT', '/inicio', { recuadros: lista });
  assert.equal(put.estado, 200);
  assert.deepEqual(put.datos.recuadros, lista);
  assert.equal(put.datos.personalizado, true);
  const get = await pedir('supervisor', 'GET', '/inicio');
  assert.deepEqual(get.datos.recuadros, lista);
});

test('un inicio vacío a propósito se respeta (no vuelve al del rol)', async () => {
  await pedir('jefe_garita', 'PUT', '/inicio', { recuadros: [] });
  const { datos } = await pedir('jefe_garita', 'GET', '/inicio');
  assert.deepEqual(datos.recuadros, []);
  assert.equal(datos.personalizado, true);
});

test('restablecer vuelve al inicio del rol', async () => {
  const { datos } = await pedir('jefe_garita', 'DELETE', '/inicio');
  assert.equal(datos.personalizado, false);
  assert.deepEqual(claves(datos.recuadros), ['porton', 'visitas', 'incidentes']);
});

test('rechaza más de 10 recuadros con un mensaje que dice qué hacer', async () => {
  const { datos: cat } = await pedir('admin', 'GET', '/inicio');
  const once = cat.catalogo.slice(0, MAXIMO + 1).map((m) => ({ clave: m.clave }));
  const r = await pedir('admin', 'PUT', '/inicio', { recuadros: once });
  assert.equal(r.estado, 400);
  assert.match(r.datos.error, /hasta 10/);
  assert.match(r.datos.error, /Quita 1/);
});

test('rechaza claves inexistentes, sin permiso, repetidas o con tamaño inválido', async () => {
  const casos = [
    [[{ clave: 'no_existe' }], /no es una opción/],
    [[{ clave: 'nomina' }], /no está entre tus permisos/],
    [[{ clave: 'rondas' }, { clave: 'rondas' }], /dos veces/],
    [[{ clave: 'rondas', tamano: 'gigante' }], /tamaño/],
    [{ clave: 'rondas' }, /No llegó la lista/],
  ];
  for (const [recuadros, mensaje] of casos) {
    const r = await pedir('patrullero', 'PUT', '/inicio', { recuadros });
    assert.equal(r.estado, 400, JSON.stringify(recuadros));
    assert.match(r.datos.error, mensaje);
  }
});

test('si le quitan un permiso, ese recuadro desaparece de su inicio guardado y del de su rol', async () => {
  await pedir('administracion', 'PUT', '/inicio', { recuadros: [{ clave: 'bancos' }, { clave: 'gastos' }] });
  await fijarPermiso('administracion', 'bancos', false, false);
  const { datos } = await pedir('administracion', 'GET', '/inicio');
  assert.deepEqual(claves(datos.recuadros), ['gastos']);
  assert.ok(!claves(datos.catalogo).includes('bancos'));
  await pedir('administracion', 'DELETE', '/inicio');
  const rol = await pedir('administracion', 'GET', '/inicio');
  assert.ok(!claves(rol.datos.recuadros).includes('bancos'));
  // Y ya no puede volver a anclarlo.
  const r = await pedir('administracion', 'PUT', '/inicio', { recuadros: [{ clave: 'bancos' }] });
  assert.equal(r.estado, 400);
  await fijarPermiso('administracion', 'bancos', true, true);
});

test('contadores: solo de las claves pedidas y permitidas', async () => {
  const { estado, datos } = await pedir('seguridad', 'GET', '/inicio/contadores?claves=rondas,incidentes,cuentas_por_cobrar,agenda');
  assert.equal(estado, 200);
  assert.deepEqual(Object.keys(datos).sort(), ['incidentes', 'rondas']);
  assert.equal(datos.rondas.sub, '0 hoy');
  assert.equal(datos.incidentes.sub, '0 abiertos');
});

test('los residentes no usan este inicio (tienen su portal)', async () => {
  const r = await pedir('propietario', 'GET', '/inicio');
  assert.equal(r.estado, 403);
});
