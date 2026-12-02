import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { guardarImagenBase64, UPLOADS_DIR } from '../fotos.js';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { enviarEmail } from '../notificaciones.js';
import { responderLista } from '../paginar.js';

const router = Router();

// Fotos adicionales: arreglo JSON en fotos_extra (la principal sigue en 'foto').
function leerExtras(txt) { try { const a = JSON.parse(txt || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function guardarVarias(lista) { return (Array.isArray(lista) ? lista : []).map((b) => guardarImagenBase64(b)).filter(Boolean); }

const SELECT_INCIDENTE = `
  SELECT i.*,
         ${SQL.conAlias('u')} AS reportado_por_nombre,
         ${SQL.conAlias('e')} AS responsable_nombre,
         p.nombre AS propietario_nombre, p.propiedad
  FROM incidentes i
  LEFT JOIN usuarios u      ON u.id = i.reportado_por
  LEFT JOIN empleados e     ON e.id = i.responsable_id
  LEFT JOIN propietarios p  ON p.id = i.propietario_id
`;

// Avisa a la Directiva cuando un incidente es de gravedad alta o crítica.
async function avisarDirectiva(incidente) {
  if (!['alta', 'critica'].includes(incidente.gravedad)) return;
  const correos = (process.env.DIRECTIVA_EMAILS || '')
    .split(',').map((c) => c.trim()).filter(Boolean);
  const mensaje =
    `Se registró un incidente de gravedad ${incidente.gravedad.toUpperCase()} en el Centro de Retiro Lomas Lindas.\n\n` +
    `Tipo: ${incidente.tipo || '—'}\n` +
    `Ubicación: ${incidente.ubicacion || '—'}\n` +
    `Descripción: ${incidente.descripcion}\n` +
    `Fecha: ${new Date().toLocaleString('es-ES')}`;
  const asunto = `⚠️ Incidente ${incidente.gravedad} · Lomas Lindas`;

  for (const destino of correos) {
    const r = await enviarEmail({ to: destino, subject: asunto, text: mensaje }).catch(() => ({ estado: 'error', detalle: 'fallo' }));
    await db.run(
      `INSERT INTO notificaciones (canal, destino, asunto, mensaje, estado, detalle, enviado_en)
       VALUES ('email', ?, ?, ?, ?, ?, ${SQL.AHORA})`,
      [destino, asunto, mensaje, r.estado, r.detalle]
    ).catch(() => {});
  }
  // Si no hay correos configurados, deja constancia de que hay un incidente grave pendiente de avisar.
  if (correos.length === 0) {
    await db.run(
      `INSERT INTO notificaciones (canal, destino, asunto, mensaje, estado, detalle)
       VALUES ('email', NULL, ?, ?, 'pendiente', 'No hay correos de la Directiva configurados (DIRECTIVA_EMAILS)')`,
      [asunto, mensaje]
    ).catch(() => {});
  }
}

// GET /api/incidentes  (filtros: estado, gravedad)
router.get('/', ah(async (req, res) => {
  const cond = [];
  const params = [];
  if (req.query.estado) { cond.push('i.estado = ?'); params.push(req.query.estado); }
  if (req.query.gravedad) { cond.push('i.gravedad = ?'); params.push(req.query.gravedad); }
  const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
  await responderLista(req, res, SELECT_INCIDENTE + where + ' ORDER BY i.fecha DESC', params);
}));

// GET /api/incidentes/:id
router.get('/:id', ah(async (req, res) => {
  const fila = await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [req.params.id]);
  if (!fila) return res.status(404).json({ error: 'No encontrado' });
  res.json(fila);
}));

// POST /api/incidentes
router.post('/', ah(async (req, res) => {
  const { tipo, descripcion, ubicacion, gravedad, estado, responsable_id, propietario_id, involucrado, foto_base64, fotos_base64 } = req.body || {};
  if (!descripcion) return res.status(400).json({ error: 'La descripción es obligatoria' });

  let foto = foto_base64 ? guardarImagenBase64(foto_base64) : null;
  const extras = guardarVarias(fotos_base64);
  if (!foto && extras.length) foto = extras.shift();
  const info = await db.run(
    `INSERT INTO incidentes (tipo, descripcion, ubicacion, gravedad, estado, reportado_por, responsable_id, propietario_id, involucrado, foto, fotos_extra)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      tipo ?? 'otro', descripcion, ubicacion ?? null,
      gravedad ?? 'baja', estado ?? 'abierto',
      req.usuario?.id ?? null, responsable_id || null, propietario_id || null, involucrado || null, foto,
      extras.length ? JSON.stringify(extras) : null,
    ]
  );
  const creado = await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [info.lastID]);
  avisarDirectiva(creado); // no bloquea la respuesta
  res.status(201).json(creado);
}));

// PUT /api/incidentes/:id
router.put('/:id', ah(async (req, res) => {
  const actual = await db.get('SELECT * FROM incidentes WHERE id = ?', [req.params.id]);
  if (!actual) return res.status(404).json({ error: 'No encontrado' });

  const { tipo, descripcion, ubicacion, gravedad, estado, responsable_id, propietario_id, involucrado, foto_base64, fotos_base64 } = req.body || {};
  let foto = foto_base64 ? guardarImagenBase64(foto_base64) : actual.foto;
  // Las fotos nuevas se agregan a las existentes (no las reemplazan).
  const nuevas = guardarVarias(fotos_base64);
  if (!foto && nuevas.length) foto = nuevas.shift();
  const extras = [...leerExtras(actual.fotos_extra), ...nuevas];

  await db.run(
    `UPDATE incidentes SET tipo = ?, descripcion = ?, ubicacion = ?, gravedad = ?, estado = ?, responsable_id = ?, propietario_id = ?, involucrado = ?, foto = ?, fotos_extra = ?
     WHERE id = ?`,
    [
      tipo ?? actual.tipo, descripcion ?? actual.descripcion, ubicacion ?? actual.ubicacion,
      gravedad ?? actual.gravedad, estado ?? actual.estado,
      responsable_id === undefined ? actual.responsable_id : (responsable_id || null),
      propietario_id === undefined ? actual.propietario_id : (propietario_id || null),
      involucrado === undefined ? actual.involucrado : (involucrado || null),
      foto, extras.length ? JSON.stringify(extras) : null, req.params.id,
    ]
  );
  res.json(await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [req.params.id]));
}));

// DELETE /api/incidentes/:id
// Borrar un incidente es solo para la oficina: seguridad reporta y edita,
// pero no puede eliminar lo reportado (queda la bitácora completa).
router.delete('/:id', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const info = await db.run('DELETE FROM incidentes WHERE id = ?', [req.params.id]);
  if (info.changes === 0) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
}));

// POST /api/incidentes/:id/video  (cuerpo = el archivo de video, no JSON)
// Video con voz grabado en el celular como evidencia. Máximo 80 MB y 3 por incidente.
const TIPOS_VIDEO = { 'video/webm': 'webm', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/3gpp': '3gp', 'video/x-matroska': 'mkv' };
router.post('/:id/video', express.raw({ type: () => true, limit: '80mb' }), ah(async (req, res) => {
  const inc = await db.get('SELECT id, videos FROM incidentes WHERE id = ?', [req.params.id]);
  if (!inc) return res.status(404).json({ error: 'Incidente no encontrado.' });
  const tipo = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const ext = TIPOS_VIDEO[tipo];
  if (!ext) return res.status(400).json({ error: 'Formato de video no válido.' });
  if (!Buffer.isBuffer(req.body) || req.body.length < 1000) return res.status(400).json({ error: 'El video llegó vacío. Inténtalo de nuevo.' });
  let lista = []; try { lista = JSON.parse(inc.videos || '[]'); } catch { lista = []; }
  if (lista.length >= 3) return res.status(400).json({ error: 'Este incidente ya tiene 3 videos.' });
  const dir = path.join(UPLOADS_DIR, 'incidentes', 'videos');
  fs.mkdirSync(dir, { recursive: true });
  const nombre = `inc-${inc.id}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, nombre), req.body);
  lista.push(`/uploads/incidentes/videos/${nombre}`);
  await db.run('UPDATE incidentes SET videos = ? WHERE id = ?', [JSON.stringify(lista), inc.id]);
  res.status(201).json({ ok: true, videos: lista });
}));

export default router;
