// Avisos de seguridad para los residentes: los publican la oficina, el
// supervisor o el jefe de garita, sin nombres (p. ej. «personas sospechosas en
// la calle 3»). Llegan a la campanita y al celular de propietarios e inquilinos.
import { Router } from 'express';
import db, { SQL, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { avisar } from '../alertas.js';

const router = Router();
const PUBLICAN = requiereRol('administracion', 'supervisor', 'jefe_garita');
const NIVELES = ['informativo', 'precaucion', 'urgente'];
const ICONO = { informativo: 'ℹ️', precaucion: '⚠️', urgente: '🚨' };

router.get('/', ah(async (req, res) => {
  const vigentes = req.query.vigentes === '1';
  const filas = await db.all(
    `SELECT a.*, ${SQL.conAlias('u')} AS publicado_por_nombre FROM avisos_seguridad a LEFT JOIN usuarios u ON u.id = a.publicado_por
      WHERE a.activo = 1${vigentes ? ' AND (a.vigente_hasta IS NULL OR a.vigente_hasta >= ?)' : ''} ORDER BY a.id DESC LIMIT 50`,
    vigentes ? [hoyRD()] : []
  );
  // Los residentes no ven quién lo publicó.
  const residente = ['propietario', 'inquilino'].includes(req.usuario?.rol);
  res.json(filas.map((a) => (residente ? { ...a, publicado_por: undefined, publicado_por_nombre: undefined } : a)));
}));

function datos(b) {
  const d = {
    titulo: String(b?.titulo || '').trim().slice(0, 120),
    mensaje: String(b?.mensaje || '').trim().slice(0, 1500),
    nivel: NIVELES.includes(b?.nivel) ? b.nivel : 'precaucion',
    vigente_hasta: /^\d{4}-\d{2}-\d{2}$/.test(b?.vigente_hasta || '') ? b.vigente_hasta : null,
  };
  if (!d.titulo) return { error: 'Escribe un título corto.' };
  if (d.mensaje.length < 10) return { error: 'Escribe el mensaje para los residentes.' };
  return { d };
}

router.post('/', PUBLICAN, ah(async (req, res) => {
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const info = await db.run('INSERT INTO avisos_seguridad (titulo, mensaje, nivel, vigente_hasta, publicado_por) VALUES (?, ?, ?, ?, ?)',
    [d.titulo, d.mensaje, d.nivel, d.vigente_hasta, req.usuario?.id ?? null]);
  const residentes = await db.all("SELECT id FROM usuarios WHERE activo = 1 AND rol IN ('propietario', 'inquilino')");
  for (const u of residentes) {
    avisar(u.id, { tipo: 'seguridad', clave: `avs:${info.lastID}`, enlace: '/?vista=avisos-seguridad', titulo: `${ICONO[d.nivel]} ${d.titulo}`, mensaje: d.mensaje.slice(0, 160) }).catch(() => {});
  }
  res.status(201).json({ id: info.lastID, avisados: residentes.length });
}));

router.put('/:id', PUBLICAN, ah(async (req, res) => {
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const r = await db.run('UPDATE avisos_seguridad SET titulo = ?, mensaje = ?, nivel = ?, vigente_hasta = ? WHERE id = ?', [d.titulo, d.mensaje, d.nivel, d.vigente_hasta, req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'Aviso no encontrado.' });
  res.json({ ok: true });
}));

// Retirar (no se borra: queda el registro).
router.delete('/:id', PUBLICAN, ah(async (req, res) => {
  await db.run('UPDATE avisos_seguridad SET activo = 0 WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

export default router;
