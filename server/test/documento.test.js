// Pruebas del documento obligatorio de los trabajadores de los propietarios y
// de sus dependientes de 18 años o más. Se corren con:  cd server && npm test
// Usan una base SQLite temporal y nueva: no tocan datos reales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'documento-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { inicializarPermisos } = await import('../src/permisos.js');
const { tieneDocumento, edadEn } = await import('../src/documentoTrabajador.js');
const { default: express } = await import('express');
const { default: rutas } = await import('../src/routes/empleadosPropietario.js');

let servidor;
let base;
let casa;

async function pedir(metodo, ruta, cuerpo) {
  const r = await fetch(base + ruta, {
    method: metodo,
    headers: { 'content-type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  return { estado: r.status, datos: await r.json() };
}

// Fecha AAAA-MM-DD de hace `anios` años (un día menos, para que ya los cumplió).
const haceAnios = (anios) => {
  const d = new Date(Date.now() - 2 * 864e5);
  d.setFullYear(d.getFullYear() - anios);
  return d.toISOString().slice(0, 10);
};

before(async () => {
  await inicializarPermisos();
  casa = (await db.run('INSERT INTO propietarios (nombre, propiedad) VALUES (?, ?)', ['Casa Ficticia', 'Casa 999'])).lastID;
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.usuario = { id: 1, rol: 'administracion' }; next(); });
  app.use('/emp', rutas);
  app.use((err, _req, res, _next) => res.status(500).json({ error: err.message }));
  await new Promise((ok) => { servidor = app.listen(0, ok); });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => {
  servidor?.close();
  rmSync(carpeta, { recursive: true, force: true });
});

test('qué cuenta como documento y cálculo de la edad', () => {
  assert.equal(tieneDocumento('001-0000000-1'), true);
  assert.equal(tieneDocumento('AB1234567'), true);
  for (const malo of ['', null, '-', 'no', '0000000', '12 3']) assert.equal(tieneDocumento(malo), false, String(malo));
  assert.equal(edadEn('2008-12-13', '2026-12-13'), 18);
  assert.equal(edadEn('2008-12-14', '2026-12-13'), 17);
  assert.equal(edadEn('', '2026-12-13'), null);
});

test('trabajador nuevo: sin documento no se registra, con documento sí', async () => {
  const sin = await pedir('POST', '/emp', { propietario_id: casa, nombre: 'Trabajador Ficticio', documento: '' });
  assert.equal(sin.estado, 400);
  assert.match(sin.datos.error, /cédula o el pasaporte/);
  const con = await pedir('POST', '/emp', { propietario_id: casa, nombre: 'Trabajador Ficticio', documento: '001-0000000-1' });
  assert.equal(con.estado, 201);
  // No se puede borrar el documento al editar.
  const borrar = await pedir('PUT', `/emp/${con.datos.id}`, { nombre: 'Trabajador Ficticio', documento: '' });
  assert.equal(borrar.estado, 400);
});

test('trabajador viejo sin documento: se completa para editar, pero se puede desactivar', async () => {
  const viejo = (await db.run('INSERT INTO empleados_propietario (propietario_id, nombre) VALUES (?, ?)', [casa, 'Registro Viejo'])).lastID;
  assert.equal((await pedir('PUT', `/emp/${viejo}`, { nombre: 'Registro Viejo', telefono: '809-000-0000', documento: '' })).estado, 400);
  assert.equal((await pedir('PUT', `/emp/${viejo}`, { activo: 0 })).estado, 200);
  assert.equal((await pedir('PUT', `/emp/${viejo}`, { nombre: 'Registro Viejo', documento: 'AB1234567' })).estado, 200);
});

test('dependientes: el adulto necesita documento; el menor no; sin fecha se pide', async () => {
  const emp = (await db.run('INSERT INTO empleados_propietario (propietario_id, nombre, documento) VALUES (?, ?, ?)', [casa, 'Con Familia', '00100000002'])).lastID;
  const adulto = await pedir('POST', `/emp/${emp}/dependientes`, { nombre: 'Hijo Mayor', fecha_nacimiento: haceAnios(20) });
  assert.equal(adulto.estado, 400);
  assert.match(adulto.datos.error, /20 años/);
  const sinFecha = await pedir('POST', `/emp/${emp}/dependientes`, { nombre: 'Sin Fecha' });
  assert.equal(sinFecha.estado, 400);
  assert.match(sinFecha.datos.error, /fecha de nacimiento/);
  const menor = await pedir('POST', `/emp/${emp}/dependientes`, { nombre: 'Hija Menor', fecha_nacimiento: haceAnios(10) });
  assert.equal(menor.estado, 201);
  const conDoc = await pedir('POST', `/emp/${emp}/dependientes`, { nombre: 'Hijo Mayor', fecha_nacimiento: haceAnios(20), documento: '00100000003' });
  assert.equal(conDoc.estado, 201);
  // Al editar no se le puede quitar el documento al adulto.
  assert.equal((await pedir('PUT', `/emp/dependientes/${conDoc.datos.id}`, { documento: '' })).estado, 400);
  // El guardia recibe si tiene documento, no el número.
  const { dependientesDe } = await import('../src/routes/empleadosPropietario.js');
  const deps = await dependientesDe(emp);
  assert.ok(deps.every((d) => d.documento === undefined && typeof d.con_documento === 'boolean'));
});
