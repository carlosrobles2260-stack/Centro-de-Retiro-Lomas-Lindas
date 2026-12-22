// Enlace con el "puente" de la caseta del portón (modo barrera 'local').
// Es PÚBLICO (el puente no es un usuario del sistema): se autentica con un token
// propio, igual que la ingesta de GPS. El puente consulta las órdenes de apertura
// pendientes y las ejecuta en el relé de la red local, luego confirma.
import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { comandosPendientesBridge, confirmarComandoBridge } from '../acceso.js';

const router = Router();

async function tokenEsperado() {
  const r = await db.get("SELECT valor FROM configuracion WHERE clave = 'acceso_bridge_token'");
  return (r?.valor || '').trim();
}

function tokenRecibido(req) {
  return String(req.get('x-brazo-token') || req.query.token || (req.body && req.body.token) || '').trim();
}

// Candado por token para todas las rutas del puente.
router.use(ah(async (req, res, next) => {
  const esperado = await tokenEsperado();
  if (!esperado) return res.status(503).json({ error: 'El puente aún no está configurado en el servidor.' });
  if (tokenRecibido(req) !== esperado) return res.status(401).json({ error: 'Token del puente inválido.' });
  next();
}));

// GET /api/brazo/pendientes -> órdenes de apertura por ejecutar + heartbeat.
router.get('/pendientes', ah(async (req, res) => {
  const pendientes = await comandosPendientesBridge();
  res.json({ pendientes });
}));

// POST /api/brazo/confirmar { id, resultado } -> el puente reporta la ejecución.
router.post('/confirmar', ah(async (req, res) => {
  const { id, resultado } = req.body || {};
  if (!id) return res.status(400).json({ error: 'Falta el id de la orden.' });
  await confirmarComandoBridge(id, resultado || 'ok');
  res.json({ ok: true });
}));

export default router;
