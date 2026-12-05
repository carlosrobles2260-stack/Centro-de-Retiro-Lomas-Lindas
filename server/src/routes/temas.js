// Preferencias del residente sobre temas sensibles (religión y política):
// GET  /api/temas  → { preferencias: { religion, politica }, ocultas: { religion: n, politica: n } }
// PUT  /api/temas  { tema, ver }
// «ocultas» cuenta lo que hoy no ve porque lo desactivó (actividades de los
// últimos 30 días en adelante y avisos vigentes), para recordarle dónde activarlo.
import { Router } from 'express';
import db, { hoyRD } from '../db.js';
import { ah } from '../async.js';
import { TEMAS, esResidente, preferenciasDe, temasOcultos, guardarPreferencia } from '../temas.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  const preferencias = await preferenciasDe(req.usuario.id);
  const ocultas = Object.fromEntries(TEMAS.map((t) => [t, 0]));
  const ocultos = await temasOcultos(req.usuario);
  if (ocultos.length) {
    const hoy = hoyRD();
    const desde = new Date(Date.parse(hoy + 'T12:00:00Z') - 30 * 86400000).toISOString().slice(0, 10);
    const marcas = ocultos.map(() => '?').join(', ');
    const filas = [
      ...await db.all(`SELECT tema, COUNT(*) AS n FROM actividades_programadas WHERE fecha >= ? AND tema IN (${marcas}) GROUP BY tema`, [desde, ...ocultos]),
      ...await db.all(`SELECT tema, COUNT(*) AS n FROM avisos_seguridad WHERE activo = 1 AND (vigente_hasta IS NULL OR vigente_hasta >= ?) AND tema IN (${marcas}) GROUP BY tema`, [hoy, ...ocultos]),
    ];
    for (const f of filas) ocultas[f.tema] += Number(f.n);
  }
  res.json({ residente: esResidente(req.usuario), preferencias, ocultas });
}));

router.put('/', ah(async (req, res) => {
  const { tema, ver } = req.body || {};
  if (!TEMAS.includes(tema)) return res.status(400).json({ error: 'Tema no válido.' });
  await guardarPreferencia(req.usuario.id, tema, !!ver);
  res.json({ ok: true, preferencias: await preferenciasDe(req.usuario.id) });
}));

export default router;
