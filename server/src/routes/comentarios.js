// Registro de comentarios de los propietarios (pedido de Henry García, 1-dic-2026:
// «hay que ir guardando esos comentarios con fecha y autor»). Decisiones de
// Carlos (13-dic-2026):
// - Solo la Directiva: cuentas de presidencia y Directiva, el administrador y
//   los propietarios marcados «miembro de la Directiva» (desde su portal).
// - Lo anotado NO se cambia: si hay un error se agrega una nota. Solo el
//   administrador puede borrar, con motivo, y el registro borrado se conserva.
// - Se guarda quién lo dijo, dónde, fecha y hora, el texto y la captura. La
//   captura va a una carpeta PRIVADA (no se sirve en /uploads) y solo se ve
//   por GET /:id/captura con sesión de la Directiva.
import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import db from '../db.js';
import { ah } from '../async.js';
import { guardarImagenBase64, UPLOADS_DIR } from '../fotos.js';

const router = Router();

export const MEDIOS = {
  whatsapp: 'Grupo de WhatsApp',
  asamblea: 'Asamblea o reunión',
  correo: 'Correo o carta',
  redes: 'Redes sociales',
  persona: 'En persona o por teléfono',
  otro: 'Otro',
};

export function esDeLaDirectiva(u) {
  return !!u && (['admin', 'presidente', 'directiva'].includes(u.rol) || !!u.miembro_directiva);
}

router.use((req, res, next) => (esDeLaDirectiva(req.usuario)
  ? next()
  : res.status(403).json({ error: 'El registro de comentarios es solo para la Directiva. Si eres miembro, pide al administrador que marque tu cuenta como «Miembro de la Directiva».' })));

const recortar = (v, max) => String(v ?? '').trim().slice(0, max);

// Fecha y hora del comentario, como la escribe quien lo anota (hora de RD).
function fechaValida(v) {
  const s = String(v || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(s);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4] || '12'}:${m[5] || '00'}:00-04:00`);
  if (Number.isNaN(ms) || ms > Date.now() + 5 * 60 * 1000) return null;
  return m[4] ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}` : `${m[1]}-${m[2]}-${m[3]}`;
}

async function conNotas(filas) {
  if (!filas.length) return filas;
  const ids = filas.map((f) => f.id);
  const notas = await db.all(
    `SELECT id, comentario_id, texto, anotado_por_nombre, creado_en FROM comentarios_notas
      WHERE comentario_id IN (${ids.map(() => '?').join(', ')}) ORDER BY id`, ids);
  return filas.map(({ captura, ...f }) => ({ ...f, tiene_captura: !!captura, notas: notas.filter((n) => n.comentario_id === f.id) }));
}

const SELECT = `
  SELECT c.*, p.nombre AS propietario_nombre, p.propiedad
    FROM comentarios_registro c
    LEFT JOIN propietarios p ON p.id = c.propietario_id`;

// GET / -> todos los comentarios (los más recientes primero). El administrador
// puede pedir también los borrados con ?borrados=1.
router.get('/', ah(async (req, res) => {
  const borrados = req.query.borrados === '1' && req.usuario.rol === 'admin';
  const filas = await db.all(`${SELECT} WHERE c.eliminado_en IS ${borrados ? 'NOT ' : ''}NULL ORDER BY c.fecha_comentario DESC, c.id DESC`);
  res.json({ medios: MEDIOS, comentarios: await conNotas(filas), puede_borrar: req.usuario.rol === 'admin' });
}));

// GET /propietarios -> lista para el buscador (solo nombre, casa y carnet:
// los miembros de la Directiva entran desde su portal y no ven Propietarios).
router.get('/propietarios', ah(async (_req, res) => {
  res.json(await db.all('SELECT id, nombre, propiedad, carnet FROM propietarios ORDER BY nombre'));
}));

// POST / -> anotar un comentario (no se puede cambiar después).
router.post('/', ah(async (req, res) => {
  const b = req.body || {};
  const propietarioId = b.propietario_id ? Number(b.propietario_id) : null;
  const autor = recortar(b.autor_texto, 120);
  if (propietarioId) {
    if (!(await db.get('SELECT id FROM propietarios WHERE id = ?', [propietarioId]))) {
      return res.status(400).json({ error: 'Ese propietario ya no está en la lista. Búscalo otra vez o escribe su nombre.' });
    }
  } else if (!autor) {
    return res.status(400).json({ error: 'Falta quién lo dijo: búscalo entre los propietarios o, si no es propietario, escribe su nombre.' });
  }
  const medio = Object.hasOwn(MEDIOS, b.medio) ? b.medio : null;
  if (!medio) return res.status(400).json({ error: 'Elige dónde lo dijo (grupo de WhatsApp, asamblea, correo…).' });
  const fecha = fechaValida(b.fecha_comentario);
  if (!fecha) return res.status(400).json({ error: 'Pon la fecha (y la hora, si la sabes) en que lo dijo. No puede ser una fecha futura.' });
  const texto = String(b.texto ?? '').trim();
  if (texto.length < 3) return res.status(400).json({ error: 'Copia el comentario tal como lo escribió o lo dijo.' });
  if (texto.length > 5000) return res.status(400).json({ error: `El texto es muy largo (${texto.length} letras, máximo 5000). Copia la parte importante y adjunta la captura con el resto.` });
  let captura = null;
  if (b.captura_base64) {
    captura = guardarImagenBase64(b.captura_base64, 'privado/comentarios');
    if (!captura) return res.status(400).json({ error: 'La captura no es válida: debe ser una imagen (foto o captura de pantalla) de menos de 6 MB.' });
  }
  const info = await db.run(
    `INSERT INTO comentarios_registro (propietario_id, autor_texto, medio, medio_detalle, fecha_comentario, texto, captura, anotado_por, anotado_por_nombre)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [propietarioId, propietarioId ? null : autor, medio, recortar(b.medio_detalle, 120) || null, fecha, texto, captura, req.usuario.id ?? null, req.usuario.nombre || null]
  );
  const [fila] = await conNotas([await db.get(`${SELECT} WHERE c.id = ?`, [info.lastID])]);
  res.status(201).json(fila);
}));

// No hay PUT: lo anotado no se cambia (decisión de la Directiva).
router.put('/:id', (_req, res) => res.status(405).json({ error: 'Un comentario anotado no se puede cambiar. Si hay un error, agrégale una nota de corrección.' }));

// POST /:id/notas -> nota de corrección o aclaración.
router.post('/:id/notas', ah(async (req, res) => {
  const c = await db.get('SELECT id FROM comentarios_registro WHERE id = ? AND eliminado_en IS NULL', [req.params.id]);
  if (!c) return res.status(404).json({ error: 'Ese comentario ya no está en el registro. Actualiza la página.' });
  const texto = String(req.body?.texto ?? '').trim();
  if (texto.length < 3) return res.status(400).json({ error: 'Escribe la corrección o la aclaración.' });
  if (texto.length > 2000) return res.status(400).json({ error: 'La nota es muy larga (máximo 2000 letras).' });
  await db.run('INSERT INTO comentarios_notas (comentario_id, texto, anotado_por, anotado_por_nombre) VALUES (?, ?, ?, ?)',
    [c.id, texto, req.usuario.id ?? null, req.usuario.nombre || null]);
  const [fila] = await conNotas([await db.get(`${SELECT} WHERE c.id = ?`, [c.id])]);
  res.status(201).json(fila);
}));

// GET /:id/captura -> la imagen, solo con sesión de la Directiva.
router.get('/:id/captura', ah(async (req, res) => {
  const c = await db.get('SELECT captura FROM comentarios_registro WHERE id = ?', [req.params.id]);
  const rel = String(c?.captura || '').replace(/^\/uploads\//, '');
  const ruta = path.resolve(UPLOADS_DIR, rel);
  if (!rel || !ruta.startsWith(path.resolve(UPLOADS_DIR, 'privado')) || !fs.existsSync(ruta)) {
    return res.status(404).json({ error: 'Este comentario no tiene captura guardada.' });
  }
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(ruta);
}));

// DELETE /:id -> solo el administrador, con motivo. No se borra de verdad:
// queda marcado (quién y por qué) y deja de verse en la lista.
router.delete('/:id', ah(async (req, res) => {
  if (req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Solo el administrador puede borrar un comentario. Si hay un error, agrégale una nota de corrección.' });
  const motivo = recortar(req.body?.motivo ?? req.query.motivo, 300);
  if (motivo.length < 5) return res.status(400).json({ error: 'Escribe por qué se borra (queda guardado).' });
  const info = await db.run(
    'UPDATE comentarios_registro SET eliminado_en = ?, eliminado_por_nombre = ?, motivo_eliminacion = ? WHERE id = ? AND eliminado_en IS NULL',
    [new Date().toISOString(), req.usuario.nombre || 'Administrador', motivo, req.params.id]);
  if (!info.changes) return res.status(404).json({ error: 'Ese comentario ya no está en el registro.' });
  res.json({ ok: true });
}));

export default router;
