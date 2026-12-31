// Enviar el acceso a varios propietarios a la vez (Propietarios › «📨 Enviar
// accesos a varios»). Solo los que todavía no entran a la app y cuyo correo y
// WhatsApp la oficina ya confirmó. El correo sale solo (Brevo); el WhatsApp se
// abre uno por uno en su chat privado, porque cada enlace es personal y la app
// no puede escribir en WhatsApp por su cuenta.
// Nunca se le cambia la contraseña a nadie: a quien ya tiene cuenta solo se
// le genera un enlace nuevo; a quien no tiene, se le crea con clave temporal.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { ah } from '../async.js';
import { firmarInvitacion } from '../auth.js';
import { enlaceDeAcceso } from '../urlPublica.js';
import { enviarCorreoAcceso, CORREO_VALIDO } from '../correoAcceso.js';

const router = Router();
export const MAX_POR_ENVIO = 50;

// Número para wa.me (solo cifras, con código de país) o null si no sirve.
// 10 cifras = dominicano (se le pone el 1). Con «+» o «00» delante = de otro
// país (propietarios que viven fuera).
export function whatsappDe(texto) {
  const t = String(texto || '').trim();
  if (!t || t.includes('*')) return null;
  let d = t.replace(/\D/g, '');
  if (/^(\+|00)/.test(t)) {
    d = d.replace(/^00/, '');
    return d.length >= 8 && d.length <= 15 ? d : null;
  }
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10 || /^8(00|88|77|66|55|44|33)/.test(d)) return null;
  return '1' + d;
}

// Cuenta del titular de cada ficha (la misma que usa «Acceso»).
async function cuentasTitulares() {
  const filas = await db.all(
    `SELECT id, email, activo, debe_cambiar, propietario_id, relacion_titular FROM usuarios
      WHERE rol = 'propietario' AND propietario_id IS NOT NULL AND (relacion_titular = 'titular' OR relacion_titular IS NULL)
      ORDER BY CASE WHEN relacion_titular = 'titular' THEN 0 ELSE 1 END, id`,
  );
  const mapa = new Map();
  for (const f of filas) if (!mapa.has(Number(f.propietario_id))) mapa.set(Number(f.propietario_id), f);
  return mapa;
}

// En qué grupo está cada propietario y qué le falta.
function clasificar(p, cuenta, correosOcupados) {
  const email = String(p.email || '').trim().toLowerCase();
  const ws = whatsappDe(p.movil) || whatsappDe(p.telefono);
  const problemas = [];
  if (!email) problemas.push('Falta el correo.');
  else if (!CORREO_VALIDO.test(email)) problemas.push(`El correo «${email}» está mal escrito.`);
  else {
    const otro = correosOcupados.get(email);
    if (otro && Number(otro.id) !== Number(cuenta?.id)) problemas.push(`El correo ya lo usa otra cuenta (${otro.rol}). Resuélvelo con «Acceso» en su ficha.`);
  }
  if (!String(p.movil || p.telefono || '').trim()) problemas.push('Falta el celular de WhatsApp.');
  else if (!ws) problemas.push('El celular no sirve para WhatsApp: debe tener 10 cifras (809, 829 u 849) o, si es de otro país, empezar con +.');
  if (cuenta && Number(cuenta.activo) !== 1) problemas.push('Su cuenta está desactivada. Si debe entrar, actívala en «Usuarios».');

  let grupo;
  if (cuenta && Number(cuenta.activo) === 1 && Number(cuenta.debe_cambiar) !== 1) grupo = 'ya_entran';
  else if (problemas.length) grupo = 'incompletos';
  else if (!p.contacto_verificado_en) grupo = 'por_verificar';
  else if (p.acceso_enviado_en) grupo = 'enviados';
  else grupo = 'listos';
  return {
    id: p.id, nombre: p.nombre, carnet: p.carnet, propiedad: p.propiedad,
    email, telefono: p.movil || p.telefono || '', ws, grupo, problemas,
    tiene_cuenta: !!cuenta,
    verificado_en: p.contacto_verificado_en, verificado_por: p.contacto_verificado_por,
    enviado_en: p.acceso_enviado_en, enviado_por: p.acceso_enviado_canales,
  };
}

async function listar(ids = null) {
  const props = await db.all(
    `SELECT id, nombre, carnet, propiedad, email, movil, telefono, contacto_verificado_en, contacto_verificado_por,
            acceso_enviado_en, acceso_enviado_canales FROM propietarios WHERE activo = 1 ORDER BY nombre`,
  );
  const cuentas = await cuentasTitulares();
  const correos = new Map((await db.all('SELECT id, LOWER(email) AS email, rol FROM usuarios')).map((u) => [u.email, u]));
  const lista = props.map((p) => clasificar(p, cuentas.get(Number(p.id)), correos));
  return ids ? lista.filter((x) => ids.includes(Number(x.id))) : lista;
}

const ahora = () => new Date().toISOString();
const sumarCanal = (actual, canal) => [...new Set([...String(actual || '').split(',').filter(Boolean), canal])].join(',');

// GET /api/envio-accesos  -> todos los propietarios activos con su grupo.
router.get('/', ah(async (req, res) => {
  res.json({ propietarios: await listar(), max: MAX_POR_ENVIO });
}));

// PUT /api/envio-accesos/:id/verificado  { verificado: true|false }
// La oficina confirmó (llamando o escribiendo) que el correo y el WhatsApp son suyos.
router.put('/:id/verificado', ah(async (req, res) => {
  const si = req.body?.verificado !== false;
  const [p] = await listar([Number(req.params.id)]);
  if (!p) return res.status(404).json({ error: 'No encontramos esa ficha (o está inactiva). Actualiza la lista.' });
  if (si && p.problemas.length) return res.status(400).json({ error: `Antes de confirmarlo, corrige su ficha en «Editar»: ${p.problemas.join(' ')}` });
  await db.run('UPDATE propietarios SET contacto_verificado_en = ?, contacto_verificado_por = ? WHERE id = ?',
    [si ? ahora() : null, si ? (req.usuario?.nombre || 'Oficina') : null, p.id]);
  const [nuevo] = await listar([p.id]);
  res.json(nuevo);
}));

// POST /api/envio-accesos/enlaces  { ids: [...], correo: true|false }
// Genera el enlace personal de cada uno y, si se pide, se lo manda por correo.
router.post('/enlaces', ah(async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean))];
  if (!ids.length) return res.status(400).json({ error: 'Marca al menos un propietario de la lista «Listos».' });
  if (ids.length > MAX_POR_ENVIO) {
    return res.status(400).json({ error: `Máximo ${MAX_POR_ENVIO} por vez (para no pasar el límite diario de correos). Desmarca algunos, envía estos y luego marca el resto.` });
  }
  const conCorreo = req.body?.correo !== false;
  const resultados = [];
  for (const p of await listar(ids)) {
    const base = { id: p.id, nombre: p.nombre, email: p.email, ws: p.ws };
    if (!['listos', 'enviados'].includes(p.grupo)) {
      const motivo = p.grupo === 'ya_entran' ? 'Ya entra a la app: no se le envió nada (su contraseña sigue igual).'
        : p.grupo === 'por_verificar' ? 'Falta confirmar su correo y su WhatsApp: toca «✓ Datos confirmados» en «Por verificar».'
          : p.problemas.join(' ');
      resultados.push({ ...base, error: motivo });
      continue;
    }
    try {
      let cuenta = await db.get(
        `SELECT * FROM usuarios WHERE propietario_id = ? AND rol = 'propietario' AND (relacion_titular = 'titular' OR relacion_titular IS NULL)
          ORDER BY CASE WHEN relacion_titular = 'titular' THEN 0 ELSE 1 END, id LIMIT 1`, [p.id]);
      if (!cuenta) {
        // Sin cuenta: se crea la del titular con una clave temporal que nadie
        // conoce; entra con el enlace y crea la suya.
        const hash = bcrypt.hashSync('LL' + Math.random().toString(36).slice(2, 10), 10);
        const info = await db.run(
          "INSERT INTO usuarios (nombre, email, password, rol, propietario_id, debe_cambiar, relacion_titular) VALUES (?, ?, ?, 'propietario', ?, 1, 'titular')",
          [p.nombre, p.email, hash, p.id]);
        cuenta = await db.get('SELECT * FROM usuarios WHERE id = ?', [info.lastID]);
      } else if (String(cuenta.email || '').toLowerCase() !== p.email) {
        // Todavía no ha entrado: su usuario pasa a ser el correo confirmado.
        await db.run('UPDATE usuarios SET email = ? WHERE id = ?', [p.email, cuenta.id]);
        cuenta.email = p.email;
      }
      const enlace = enlaceDeAcceso(req, firmarInvitacion(cuenta));
      let correo = null;
      if (conCorreo) correo = (await enviarCorreoAcceso({ nombre: p.nombre, email: p.email, enlace })).estado;
      await db.run('UPDATE propietarios SET acceso_enviado_en = ?, acceso_enviado_canales = ? WHERE id = ?',
        [ahora(), correo === 'enviada' ? sumarCanal(p.enviado_por, 'correo') : (p.enviado_por || ''), p.id]);
      resultados.push({ ...base, enlace, correo });
    } catch (e) {
      resultados.push({ ...base, error: `No se pudo preparar su enlace (${e.message}). Ábrelo con «Acceso» en su ficha.` });
    }
  }
  res.json({ resultados });
}));

// POST /api/envio-accesos/:id/whatsapp  -> se abrió su chat con el enlace.
router.post('/:id/whatsapp', ah(async (req, res) => {
  const p = await db.get('SELECT id, acceso_enviado_canales FROM propietarios WHERE id = ?', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'No encontramos esa ficha.' });
  await db.run('UPDATE propietarios SET acceso_enviado_en = ?, acceso_enviado_canales = ? WHERE id = ?',
    [ahora(), sumarCanal(p.acceso_enviado_canales, 'whatsapp'), p.id]);
  res.json({ ok: true });
}));

export default router;
