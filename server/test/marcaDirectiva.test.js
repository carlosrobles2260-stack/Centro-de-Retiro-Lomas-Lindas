// Historial y avisos de la marca «Miembro de la Directiva». Se corre con:  cd server && npm test
// Base SQLite temporal y nueva: no toca datos reales.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const carpeta = mkdtempSync(join(tmpdir(), 'marca-dir-prueba-'));
process.env.DB_PATH = join(carpeta, 'prueba.db');
delete process.env.DATABASE_URL;
delete process.env.DB_CLIENT;

const { default: db } = await import('../src/db.js');
const { registrarMarcaDirectiva } = await import('../src/marcaDirectiva.js');

after(() => rmSync(carpeta, { recursive: true, force: true }));

const crear = async (nombre, email, extra = {}) => (await db.run(
  'INSERT INTO usuarios (nombre, email, password, rol, cargo_directiva) VALUES (?, ?, ?, ?, ?)',
  [nombre, email, 'x', extra.rol || 'propietario', extra.cargo || null],
)).lastID;

test('marcar y quitar queda en el historial y avisa a Presidencia y a la persona', async () => {
  const admin = await crear('Oficina Ficticia', 'oficina@prueba.test', { rol: 'admin' });
  const pres = await crear('Presidente Ficticio', 'presidencia@directiva.lomaslindas', { rol: 'presidente', cargo: 'presidencia' });
  const persona = await crear('Socio Ficticio', 'socio@prueba.test');
  const req = { usuario: { id: admin, nombre: 'Oficina Ficticia' } };

  await registrarMarcaDirectiva({ usuario_id: persona, nombre: 'Socio Ficticio', marcado: true, req });
  await registrarMarcaDirectiva({ usuario_id: persona, nombre: 'Socio Ficticio', marcado: false, req });

  const hist = await db.all('SELECT accion, hecho_por_nombre FROM marcas_directiva WHERE usuario_id = ? ORDER BY id', [persona]);
  assert.deepEqual(hist.map((h) => h.accion), ['marcado', 'quitado']);
  assert.equal(hist[0].hecho_por_nombre, 'Oficina Ficticia');

  const avisosPres = await db.all('SELECT titulo, mensaje FROM avisos WHERE usuario_id = ? ORDER BY id', [pres]);
  assert.equal(avisosPres.length, 2);
  assert.match(avisosPres[0].mensaje, /Socio Ficticio quedó marcado/);
  assert.match(avisosPres[0].mensaje, /Oficina Ficticia/);
  assert.equal((await db.all('SELECT id FROM avisos WHERE usuario_id = ?', [persona])).length, 2);
  // Quien hizo el cambio no se avisa a sí mismo.
  assert.equal((await db.all('SELECT id FROM avisos WHERE usuario_id = ?', [admin])).length, 0);
});
