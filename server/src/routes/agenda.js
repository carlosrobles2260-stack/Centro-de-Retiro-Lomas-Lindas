// Agenda de actividades de la asociación (misa, asambleas, caminatas…).
// La ven todos; la programan la oficina, la Presidencia y la Directiva.
import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { avisarActividadNueva } from '../alertas.js';
import { temaDe, temasOcultos, sqlSinTemas } from '../temas.js';
import { guardarArchivoBase64 } from '../fotos.js';

const router = Router();
const PROGRAMAN = requiereRol('administracion', 'presidente', 'directiva');
const TIPOS = ['misa', 'asamblea', 'caminata', 'reunion', 'social', 'deportiva', 'limpieza', 'otra'];
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;

function datos(b) {
  const d = {
    titulo: String(b?.titulo || '').trim().slice(0, 120),
    tipo: TIPOS.includes(b?.tipo) ? b.tipo : 'otra',
    fecha: String(b?.fecha || ''),
    hora: HORA.test(b?.hora || '') ? b.hora : null,
    hora_fin: HORA.test(b?.hora_fin || '') ? b.hora_fin : null,
    lugar: String(b?.lugar || '').trim().slice(0, 120) || null,
    descripcion: String(b?.descripcion || '').trim().slice(0, 1500) || null,
  };
  if (!d.titulo) return { error: 'El título es obligatorio.' };
  if (!FECHA.test(d.fecha)) return { error: 'La fecha no es válida.' };
  // Religión / política: se oculta a los residentes que lo desactivaron en su perfil.
  d.tema = temaDe(b, d);
  return { d };
}

// GET /api/agenda?mes=yyyy-mm  (o ?desde=yyyy-mm-dd para las próximas)
// A un residente no se le envían las de religión o política que desactivó en
// su perfil (Mi perfil → Mis preferencias; ver /api/temas).
router.get('/', ah(async (req, res) => {
  const SEL = `SELECT a.*, ${SQL.conAlias('u')} AS creado_por_nombre FROM actividades_programadas a LEFT JOIN usuarios u ON u.id = a.creado_por`;
  const ocultos = await temasOcultos(req.usuario);
  const filtro = sqlSinTemas('a', ocultos);
  let donde; let params; let porPeriodo = false;
  if (/^\d{4}-\d{2}$/.test(req.query.mes || '')) {
    donde = 'a.fecha LIKE ?'; params = [req.query.mes + '-%'];
  } else if (FECHA.test(req.query.desde || '') && FECHA.test(req.query.hasta || '')) {
    // Filtro por periodo (Hoy, Esta semana, Este mes o uno elegido en el calendario).
    let [desde, hasta] = [req.query.desde, req.query.hasta];
    if (hasta < desde) [desde, hasta] = [hasta, desde];
    const dias = (new Date(hasta + 'T12:00:00Z') - new Date(desde + 'T12:00:00Z')) / 86400000;
    if (dias > 731) return res.status(400).json({ error: 'El periodo es muy largo: elige hasta 2 años. ¿Necesitas más? Consulta un periodo y luego el siguiente.' });
    donde = 'a.fecha >= ? AND a.fecha <= ?'; params = [desde, hasta]; porPeriodo = true;
  } else {
    const desde = FECHA.test(req.query.desde || '') ? req.query.desde : new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
    donde = 'a.fecha >= ? AND a.cancelada = 0'; params = [desde];
  }
  const limite = req.query.mes || porPeriodo ? '' : ` LIMIT ${Math.min(50, Number(req.query.limite) || 10)}`;
  res.json(await db.all(`${SEL} WHERE ${donde}${filtro.sql} ORDER BY a.fecha, a.hora${limite}`, [...params, ...filtro.params]));
}));

router.post('/', PROGRAMAN, ah(async (req, res) => {
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const info = await db.run(
    'INSERT INTO actividades_programadas (titulo, tipo, fecha, hora, hora_fin, lugar, descripcion, tema, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [d.titulo, d.tipo, d.fecha, d.hora, d.hora_fin, d.lugar, d.descripcion, d.tema, req.usuario.id]
  );
  const a = await db.get('SELECT * FROM actividades_programadas WHERE id = ?', [info.lastID]);
  // Aviso a los residentes (sin esperar: no bloquea la respuesta).
  if (req.body?.avisar !== false) avisarActividadNueva(a).catch((e) => console.warn('Aviso de actividad:', e.message));
  res.status(201).json(a);
}));

router.put('/:id', PROGRAMAN, ah(async (req, res) => {
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const cancelada = req.body?.cancelada ? 1 : 0;
  const info = await db.run(
    'UPDATE actividades_programadas SET titulo = ?, tipo = ?, fecha = ?, hora = ?, hora_fin = ?, lugar = ?, descripcion = ?, tema = ?, cancelada = ? WHERE id = ?',
    [d.titulo, d.tipo, d.fecha, d.hora, d.hora_fin, d.lugar, d.descripcion, d.tema, cancelada, req.params.id]
  );
  if (!info.changes) return res.status(404).json({ error: 'Actividad no encontrada.' });
  // Sus fotos (subidas desde la Agenda) siguen el nombre y la fecha nuevos.
  await db.run("UPDATE documentos SET titulo = ?, fecha = ? WHERE actividad_id = ? AND categoria = 'actividades'", [d.titulo, d.fecha, req.params.id]);
  res.json(await db.get('SELECT * FROM actividades_programadas WHERE id = ?', [req.params.id]));
}));

// ===== Fotos de una actividad (desde la misma Agenda) =====
// Se guardan como «Actividades realizadas» (las ve el portal), unidas a la
// actividad por actividad_id. No envían notificaciones.
const NO_ESTA = 'Esa actividad ya no está en la agenda (quizás la borraron). Actualiza la página.';

// POST /api/agenda/:id/fotos  { fotos: [dataUrl, …] }  (hasta 10 por envío)
router.post('/:id/fotos', PROGRAMAN, ah(async (req, res) => {
  const a = await db.get('SELECT id, titulo, fecha FROM actividades_programadas WHERE id = ?', [req.params.id]);
  if (!a) return res.status(404).json({ error: NO_ESTA });
  const fotos = Array.isArray(req.body?.fotos) ? req.body.fotos : [];
  if (!fotos.length) return res.status(400).json({ error: 'No llegó ninguna foto. Toca «📷 Agregar fotos» y elige una o varias de tu galería.' });
  if (fotos.length > 10) return res.status(400).json({ error: 'Máximo 10 fotos por envío. ¿Son más? Sube 10 y luego toca «📷 Agregar fotos» otra vez para el resto.' });
  if (fotos.some((f) => !/^data:image\//.test(String(f || '')))) return res.status(400).json({ error: 'Solo se pueden subir fotos (JPG o PNG). Elige imágenes de tu galería.' });
  const orden = Number((await db.get('SELECT MAX(orden) AS m FROM documentos WHERE actividad_id = ?', [a.id]))?.m) || 0;
  const nuevas = [];
  for (const [i, f] of fotos.entries()) {
    const ruta = guardarArchivoBase64(f, 'documentos');
    if (!ruta) return res.status(400).json({ error: `La foto ${i + 1} no se pudo guardar (¿pesa más de 15 MB?). Elige otra o tómale una captura y súbela.`, guardadas: nuevas.length });
    const info = await db.run(
      "INSERT INTO documentos (titulo, categoria, archivo, fecha, publicado, orden, actividad_id) VALUES (?, 'actividades', ?, ?, 1, ?, ?)",
      [a.titulo, ruta, a.fecha, orden + i + 1, a.id]
    );
    nuevas.push({ id: info.lastID, archivo: ruta });
  }
  res.status(201).json({ ok: true, agregadas: nuevas.length, fotos: nuevas });
}));

// DELETE /api/agenda/:id/fotos/:fotoId -> quita una foto de la actividad.
router.delete('/:id/fotos/:fotoId', PROGRAMAN, ah(async (req, res) => {
  const info = await db.run("DELETE FROM documentos WHERE id = ? AND actividad_id = ? AND categoria = 'actividades'", [req.params.fotoId, req.params.id]);
  if (!info.changes) return res.status(404).json({ error: 'Esa foto ya no está (quizás la quitaron). Actualiza la página.' });
  res.json({ ok: true });
}));

router.delete('/:id', PROGRAMAN, ah(async (req, res) => {
  const info = await db.run('DELETE FROM actividades_programadas WHERE id = ?', [req.params.id]);
  if (!info.changes) return res.status(404).json({ error: 'Actividad no encontrada.' });
  res.json({ ok: true });
}));

export default router;
