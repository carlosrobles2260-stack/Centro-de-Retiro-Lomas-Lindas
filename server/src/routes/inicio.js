// Inicio personalizable (personal y residentes, cada portal con su registro):
// GET (catálogo + inicio resuelto), PUT (guardar todo el inicio de una vez),
// DELETE (volver al del rol) y contadores en vivo de los recuadros visibles.
import { Router } from 'express';
import { ah } from '../async.js';
import { respuestaInicio, validarInicio, guardarInicio, ocultasDe } from '../inicio.js';
import { contadoresDe } from '../contadores.js';

const router = Router();
router.get('/', ah(async (req, res) => {
  res.json(await respuestaInicio(req.usuario));
}));

router.put('/', ah(async (req, res) => {
  const v = validarInicio(req.usuario.rol, req.body, await ocultasDe(req.usuario));
  if (v.error) return res.status(400).json({ error: v.error });
  await guardarInicio(req.usuario.id, v.recuadros);
  res.json(await respuestaInicio(req.usuario));
}));

// «Restablecer inicio del rol»: olvida el personalizado.
router.delete('/', ah(async (req, res) => {
  await guardarInicio(req.usuario.id, null);
  res.json(await respuestaInicio(req.usuario));
}));

// GET /api/inicio/contadores?claves=visitas,incidentes
router.get('/contadores', ah(async (req, res) => {
  const claves = String(req.query.claves || '').split(',').map((c) => c.trim()).filter(Boolean).slice(0, 20);
  res.json(await contadoresDe(req.usuario, claves));
}));

export default router;
