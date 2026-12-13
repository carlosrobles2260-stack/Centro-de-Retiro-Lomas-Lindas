// Inicio personalizable del personal: GET (catálogo + inicio resuelto),
// PUT (guardar todo el inicio de una vez), DELETE (volver al del rol) y
// contadores en vivo solo de los recuadros visibles.
import { Router } from 'express';
import { ah } from '../async.js';
import { respuestaInicio, validarInicio, guardarInicio } from '../inicio.js';
import { contadoresDe } from '../contadores.js';

const router = Router();
const RESIDENTES = ['propietario', 'inquilino'];

// Los residentes tienen su propio portal (Mi cuenta).
router.use((req, res, next) => {
  if (RESIDENTES.includes(req.usuario?.rol)) {
    return res.status(403).json({ error: 'Tu portal de residente tiene su propio inicio. Toca «Inicio» en tu portal.' });
  }
  next();
});

router.get('/', ah(async (req, res) => {
  res.json(await respuestaInicio(req.usuario));
}));

router.put('/', ah(async (req, res) => {
  const v = validarInicio(req.usuario.rol, req.body);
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
  res.json(await contadoresDe(req.usuario.rol, claves));
}));

export default router;
