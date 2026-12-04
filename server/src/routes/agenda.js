// Agenda de actividades de la asociación (misa, asambleas, caminatas…).
// La ven todos; la programan la oficina, la Presidencia y la Directiva.
import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { avisarActividadNueva } from '../alertas.js';
import { temaDe, temasOcultos, sqlSinTemas } from '../temas.js';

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
  let donde; let params;
  if (/^\d{4}-\d{2}$/.test(req.query.mes || '')) {
    donde = 'a.fecha LIKE ?'; params = [req.query.mes + '-%'];
  } else {
    const desde = FECHA.test(req.query.desde || '') ? req.query.desde : new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);
    donde = 'a.fecha >= ? AND a.cancelada = 0'; params = [desde];
  }
  const limite = req.query.mes ? '' : ` LIMIT ${Math.min(50, Number(req.query.limite) || 10)}`;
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
  res.json(await db.get('SELECT * FROM actividades_programadas WHERE id = ?', [req.params.id]));
}));

router.delete('/:id', PROGRAMAN, ah(async (req, res) => {
  const info = await db.run('DELETE FROM actividades_programadas WHERE id = ?', [req.params.id]);
  if (!info.changes) return res.status(404).json({ error: 'Actividad no encontrada.' });
  res.json({ ok: true });
}));

export default router;
