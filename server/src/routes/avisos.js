// Avisos del usuario (campanita) y suscripción a notificaciones del celular.
import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { clavePublica, enviarPush } from '../push.js';
import { revisarAlertas } from '../alertas.js';
import { requiereRol } from '../auth.js';

const router = Router();

// GET /api/avisos -> últimos 30 avisos y cuántos sin leer.
router.get('/', ah(async (req, res) => {
  const lista = await db.all('SELECT id, tipo, titulo, mensaje, enlace, leido, creado_en FROM avisos WHERE usuario_id = ? ORDER BY id DESC LIMIT 30', [req.usuario.id]);
  const n = await db.get('SELECT COUNT(*) AS n FROM avisos WHERE usuario_id = ? AND leido = 0', [req.usuario.id]);
  res.json({ avisos: lista, sin_leer: Number(n?.n || 0) });
}));

router.post('/leer-todos', ah(async (req, res) => {
  await db.run('UPDATE avisos SET leido = 1 WHERE usuario_id = ?', [req.usuario.id]);
  res.json({ ok: true });
}));

router.post('/:id/leido', ah(async (req, res) => {
  await db.run('UPDATE avisos SET leido = 1 WHERE id = ? AND usuario_id = ?', [req.params.id, req.usuario.id]);
  res.json({ ok: true });
}));

// ===== Notificaciones al celular =====
router.get('/push/clave', ah(async (req, res) => {
  res.json({ clave: await clavePublica() });
}));

router.post('/push/suscribir', ah(async (req, res) => {
  const s = req.body || {};
  if (!s.endpoint || !s.keys?.p256dh || !s.keys?.auth) return res.status(400).json({ error: 'Suscripción no válida.' });
  const existe = await db.get('SELECT id FROM push_suscripciones WHERE endpoint = ?', [s.endpoint]);
  if (existe) await db.run('UPDATE push_suscripciones SET usuario_id = ?, p256dh = ?, auth = ? WHERE id = ?', [req.usuario.id, s.keys.p256dh, s.keys.auth, existe.id]);
  else await db.run('INSERT INTO push_suscripciones (usuario_id, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)', [req.usuario.id, s.endpoint, s.keys.p256dh, s.keys.auth]);
  res.json({ ok: true });
}));

router.post('/push/desuscribir', ah(async (req, res) => {
  if (req.body?.endpoint) await db.run('DELETE FROM push_suscripciones WHERE endpoint = ? AND usuario_id = ?', [req.body.endpoint, req.usuario.id]);
  res.json({ ok: true });
}));

router.post('/push/probar', ah(async (req, res) => {
  const n = await enviarPush(req.usuario.id, { titulo: 'Lomas Lindas', mensaje: '¡Listo! Las notificaciones llegan a este celular.', enlace: '/' });
  res.json({ ok: true, enviadas: n });
}));

// Revisión manual de las alertas del día (oficina), además de la automática.
router.post('/revisar', requiereRol('administracion'), ah(async (req, res) => {
  res.json(await revisarAlertas({ forzar: true }) || { ocupado: true });
}));

export default router;
