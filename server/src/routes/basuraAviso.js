// Aviso de la basura a mano (pedido de Carlos, 13-dic-2026): el GPS de las
// motos no transmite bien por la mala señal de internet, así que la garita o
// la patrulla avisa desde la app:
//  - tocando en el mapa por dónde va el camión (o con el GPS del celular, si
//    está junto al camión): se avisa a las casas a menos de RADIO metros;
//  - o «salió la basura»: a todas las casas con el aviso activado.
// Lo reciben los residentes que marcaron su casa («📍 Estoy en mi casa»). Una
// casa recibe un solo aviso de cada clase por día, igual que el automático.
import { Router } from 'express';
import db from '../db.js';
import { avisar } from '../alertas.js';
import { distanciaMetros } from '../gps.js';
import { ahoraRD } from '../basura.js';

const router = Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const RADIO_MANUAL = 300; // metros: el punto tocado a mano es aproximado
const HORA_DESDE = 6, HORA_HASTA = 19;

const casasConAviso = () => db.all(
  'SELECT id, casa_lat, casa_lng FROM usuarios WHERE activo = 1 AND aviso_basura = 1 AND casa_lat IS NOT NULL AND casa_lng IS NOT NULL'
);
// creado_en llega como Date (PostgreSQL) o como «AAAA-MM-DD HH:MM:SS» en UTC (SQLite).
const msDe = (v) => (v instanceof Date ? v.getTime() : Date.parse(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')));
const numero = (v) => (v === null || v === undefined || v === '' ? NaN : Number(v));

// GET /api/basura-aviso — casas con el aviso (solo el punto, sin nombres) y
// los avisos mandados hoy.
router.get('/', ah(async (_req, res) => {
  const casas = await casasConAviso();
  const { fecha } = ahoraRD();
  const hoy = (await db.all('SELECT usuario_nombre, todos, avisados, creado_en FROM basura_avisos_manual ORDER BY id DESC LIMIT 30'))
    .map((a) => ({ ...a, creado_en: new Date(msDe(a.creado_en)).toISOString() }))
    .filter((a) => ahoraRD(Date.parse(a.creado_en)).fecha === fecha);
  res.json({
    radio: RADIO_MANUAL,
    casas: casas.map((c) => [Number(c.casa_lat), Number(c.casa_lng)]),
    hoy,
  });
}));

// POST /api/basura-aviso  { lat, lng }  o  { todos: true }
router.post('/', ah(async (req, res) => {
  const b = req.body || {};
  const { fecha, hora } = ahoraRD();
  if (hora < HORA_DESDE || hora >= HORA_HASTA) {
    return res.status(400).json({ error: 'Los avisos de la basura se mandan de 6 a. m. a 7 p. m., para no molestar a nadie de noche. Mándalo mañana cuando salga el camión.' });
  }
  const casas = await casasConAviso();
  if (!casas.length) {
    return res.status(400).json({ error: 'Ningún residente ha activado todavía el aviso de la basura. Pídeles que en la app, en su casa, toquen «📍 Estoy en mi casa» en el aviso de la basura.' });
  }
  const todos = b.todos === true;
  let destino = casas;
  let lat = null, lng = null;
  if (!todos) {
    lat = numero(b.lat); lng = numero(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ error: 'Toca en el mapa por dónde va el camión (o «📍 Estoy junto al camión») y después «Avisar».' });
    }
    destino = casas.filter((c) => distanciaMetros(lat, lng, Number(c.casa_lat), Number(c.casa_lng)) <= RADIO_MANUAL);
    if (!destino.length) {
      return res.status(400).json({ error: 'No hay casas con el aviso activado cerca de ese punto. Toca más cerca de las casas (los puntos azules), o usa «Avisar a todos».' });
    }
  }
  let avisados = 0;
  for (const c of destino) {
    const nuevo = await avisar(c.id, todos
      ? { tipo: 'basura', clave: `basura-salida:${fecha}`, enlace: '/?vista=basura', titulo: '🚛 Hoy pasa la basura', mensaje: 'Ya salió el camión de la basura. Ten tu funda lista.' }
      : { tipo: 'basura', clave: `basura:${fecha}`, enlace: '/?vista=basura', titulo: '🚛 La basura va por tu calle', mensaje: 'El camión está cerca de tu casa. Saca tu funda ahora.' });
    if (nuevo) avisados++;
  }
  await db.run('INSERT INTO basura_avisos_manual (usuario_id, usuario_nombre, lat, lng, todos, avisados, creado_en) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [req.usuario?.id ?? null, req.usuario?.nombre || null, lat, lng, todos ? 1 : 0, avisados, new Date().toISOString()]);
  res.json({ ok: true, avisados, ya_avisados: destino.length - avisados, en_zona: destino.length });
}));

export default router;
