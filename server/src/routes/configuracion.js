import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { enviarEmail } from '../notificaciones.js';

const router = Router();

// Claves sensibles que NUNCA se devuelven en la consulta general.
// Claves que NUNCA salen ni entran por esta ruta (tienen su endpoint propio):
// contraseña SMTP, llave del puente del portón y llaves del GPS.
const SECRETAS = ['smtp_pass', 'acceso_bridge_token', 'gps_token', 'gps_sync_token', 'push_vapid_privada', 'telegram_token', 'telegram_secreto'];
// La oficina (y el admin) ve y cambia toda la configuración.
const OFICINA = ['admin', 'administracion'];
// El resto del personal solo lee lo que usan sus pantallas: meta de rondas
// (seguridad), montos de cuota y fundamentos estatutarios (consulta).
const LECTURA_PERSONAL = /^(meta_rondas_turno|cuota_solar|cuota_edificado|fundamento_.*)$/;
// Fuera de la oficina nadie cambia la configuración (la meta de rondas y los
// demás ajustes también los fija la oficina).
const ESCRITURA_POR_ROL = {};

function puedeLeer(rol, clave) {
  if (SECRETAS.includes(clave)) return false;
  return OFICINA.includes(rol) || LECTURA_PERSONAL.test(clave);
}

// GET /api/configuracion -> { clave: valor, ... } (según el rol, sin secretos)
router.get('/', ah(async (req, res) => {
  const rol = req.usuario?.rol;
  // Propietarios e inquilinos usan /api/mi-cuenta, no la configuración interna.
  if (rol === 'propietario' || rol === 'inquilino') return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  const filas = await db.all('SELECT clave, valor FROM configuracion');
  const obj = {};
  for (const f of filas) if (puedeLeer(rol, f.clave)) obj[f.clave] = f.valor;
  // Indica si la contraseña SMTP ya está guardada, sin revelarla.
  const pass = await db.get("SELECT valor FROM configuracion WHERE clave = 'smtp_pass'");
  obj.smtp_pass_set = !!(pass?.valor && pass.valor.length);
  res.json(obj);
}));

// PUT /api/configuracion  body: { clave: valor, ... }  (crea o actualiza cada clave)
router.put('/', ah(async (req, res) => {
  const rol = req.usuario?.rol;
  const cambios = req.body || {};
  const permitidas = OFICINA.includes(rol) ? null : (ESCRITURA_POR_ROL[rol] || []);
  if (permitidas && (permitidas.length === 0 || Object.keys(cambios).some((k) => !permitidas.includes(k)))) {
    return res.status(403).json({ error: 'No tienes permiso para cambiar la configuración' });
  }
  for (const [clave, valor] of Object.entries(cambios)) {
    // Nunca se escribe una clave secreta desde aquí (va por su endpoint dedicado).
    if (SECRETAS.includes(clave)) continue;
    const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
    if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [String(valor), clave]);
    else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, String(valor)]);
  }
  const filas = await db.all('SELECT clave, valor FROM configuracion');
  const obj = {};
  for (const f of filas) if (puedeLeer(rol, f.clave)) obj[f.clave] = f.valor;
  res.json(obj);
}));

// ===== Correo saliente (SMTP) — solo administración =====

async function leerSmtp() {
  const filas = await db.all("SELECT clave, valor FROM configuracion WHERE clave LIKE 'smtp_%'");
  const c = {}; for (const f of filas) c[f.clave] = f.valor;
  return c;
}
async function guardarConfig(clave, valor) {
  const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
  if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [String(valor), clave]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, String(valor)]);
}

// GET /api/configuracion/smtp -> config SMTP SIN la contraseña (solo si está puesta).
router.get('/smtp', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const c = await leerSmtp();
  res.json({
    smtp_activo: c.smtp_activo || '0',
    smtp_host: c.smtp_host || '',
    smtp_port: c.smtp_port || '587',
    smtp_user: c.smtp_user || '',
    smtp_from: c.smtp_from || '',
    smtp_pass_set: !!(c.smtp_pass && c.smtp_pass.length),
  });
}));

// PUT /api/configuracion/smtp  -> guarda la config. La contraseña solo se cambia
// si se envía un valor nuevo (no vacío); así se puede guardar sin re-escribirla.
router.put('/smtp', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const b = req.body || {};
  if (b.smtp_activo !== undefined) await guardarConfig('smtp_activo', b.smtp_activo === '1' || b.smtp_activo === true ? '1' : '0');
  if (b.smtp_host !== undefined) await guardarConfig('smtp_host', String(b.smtp_host).trim());
  if (b.smtp_port !== undefined) await guardarConfig('smtp_port', String(b.smtp_port).trim() || '587');
  if (b.smtp_user !== undefined) await guardarConfig('smtp_user', String(b.smtp_user).trim());
  if (b.smtp_from !== undefined) await guardarConfig('smtp_from', String(b.smtp_from).trim());
  if (typeof b.smtp_pass === 'string' && b.smtp_pass.length > 0) await guardarConfig('smtp_pass', b.smtp_pass);
  const c = await leerSmtp();
  res.json({
    smtp_activo: c.smtp_activo || '0',
    smtp_host: c.smtp_host || '',
    smtp_port: c.smtp_port || '587',
    smtp_user: c.smtp_user || '',
    smtp_from: c.smtp_from || '',
    smtp_pass_set: !!(c.smtp_pass && c.smtp_pass.length),
  });
}));

// POST /api/configuracion/smtp/probar  { to } -> envía un correo de prueba.
router.post('/smtp/probar', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const to = String(req.body?.to || '').trim();
  if (!to) return res.status(400).json({ error: 'Indica un correo de destino para la prueba.' });
  const r = await enviarEmail({
    to,
    subject: 'Prueba de correo · Lomas Lindas',
    text: 'Este es un correo de prueba del sistema de Lomas Lindas. Si lo recibiste, el correo saliente (SMTP) está funcionando correctamente.',
  });
  res.json(r);
}));

export default router;
