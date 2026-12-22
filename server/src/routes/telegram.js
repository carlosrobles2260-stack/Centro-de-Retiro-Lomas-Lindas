// Bot de Telegram para recuperar la contraseña (gratis, sin SMS).
//
// 1) La oficina crea el bot con @BotFather y pega su clave en Notificaciones →
//    «Bot de Telegram». La clave se guarda en `configuracion` y NUNCA sale por la API.
// 2) Cada persona vincula su Telegram una sola vez:
//    - compartiendo su número en el bot (se compara con el teléfono de su ficha), o
//    - desde la app, con el botón «Vincular Telegram» (enlace de un solo uso).
// 3) Si olvida la contraseña, le escribe al bot y recibe el enlace para crear
//    una nueva (válido 1 hora, se invalida en cuanto la cambia).
import { Router } from 'express';
import crypto from 'node:crypto';
import db from '../db.js';
import { ah } from '../async.js';
import { requiereAuth, requiereRol, firmarReset } from '../auth.js';
import { urlPublica } from '../urlPublica.js';

const router = Router();
const OFICINA = ['admin', 'administracion'];
const BOTON_CLAVE = '🔑 Olvidé mi contraseña';
const BOTON_NUMERO = '📱 Compartir mi número';

// ===== Configuración guardada =====
async function leer(clave) {
  return (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [clave]))?.valor || '';
}
async function guardar(clave, valor) {
  const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
  if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [String(valor), clave]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, String(valor)]);
}

async function telegram(metodo, datos, token) {
  const t = token || await leer('telegram_token');
  if (!t) throw new Error('El bot de Telegram no está configurado.');
  const r = await fetch(`https://api.telegram.org/bot${t}/${metodo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(datos || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.description || `Telegram respondió ${r.status}`);
  return j.result;
}


// Últimos 10 dígitos (números dominicanos: 809/829/849 + 7 dígitos).
const digitos = (t) => String(t || '').replace(/\D/g, '').slice(-10);

// Cuentas activas cuyo teléfono (ficha de empleado o propietario) coincide.
async function cuentasPorTelefono(telefono) {
  const d = digitos(telefono);
  if (d.length < 10) return [];
  const ids = new Set();
  for (const e of await db.all('SELECT usuario_id, telefono FROM empleados WHERE usuario_id IS NOT NULL AND telefono IS NOT NULL')) {
    if (digitos(e.telefono) === d) ids.add(e.usuario_id);
  }
  for (const p of await db.all('SELECT id, telefono FROM propietarios WHERE telefono IS NOT NULL')) {
    if (digitos(p.telefono) !== d) continue;
    for (const u of await db.all("SELECT id FROM usuarios WHERE propietario_id = ? AND rol = 'propietario'", [p.id])) ids.add(u.id);
  }
  const cuentas = [];
  for (const id of ids) {
    const u = await db.get('SELECT id, nombre, activo FROM usuarios WHERE id = ?', [id]);
    if (u && Number(u.activo) === 1) cuentas.push(u);
  }
  return cuentas;
}

async function vincular(usuarioId, chatId) {
  // Un chat queda ligado a una sola cuenta.
  await db.run('UPDATE usuarios SET telegram_chat_id = NULL WHERE telegram_chat_id = ?', [String(chatId)]);
  await db.run('UPDATE usuarios SET telegram_chat_id = ? WHERE id = ?', [String(chatId), usuarioId]);
}

const tecladoVinculado = { keyboard: [[{ text: BOTON_CLAVE }]], resize_keyboard: true };
const tecladoNumero = { keyboard: [[{ text: BOTON_NUMERO, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };

async function responder(chatId, texto, extra = {}) {
  await telegram('sendMessage', { chat_id: chatId, text: texto, parse_mode: 'HTML', ...extra });
}

async function enviarEnlace(req, chatId, usuario) {
  const enlace = `${urlPublica(req)}/restablecer?token=${encodeURIComponent(firmarReset(usuario))}`;
  await responder(chatId,
    `Hola, <b>${usuario.nombre.split(' ')[0]}</b>. Toque el botón para crear una contraseña nueva.\n\n` +
    'El enlace sirve <b>1 hora</b> y una sola vez. Si usted no lo pidió, no lo toque: su contraseña no cambia.',
    { reply_markup: { inline_keyboard: [[{ text: '🔑 Crear contraseña nueva', url: enlace }]] } });
}

// ===== Webhook: Telegram envía aquí los mensajes del bot (sin sesión) =====
router.post('/webhook', ah(async (req, res) => {
  const secreto = await leer('telegram_secreto');
  if (!secreto || req.get('X-Telegram-Bot-Api-Secret-Token') !== secreto) return res.status(403).end();
  res.json({ ok: true }); // se responde de inmediato; Telegram no espera

  const m = req.body?.message;
  if (!m?.chat?.id || m.chat.type !== 'private') return;
  const chatId = m.chat.id;
  const texto = String(m.text || '').trim();
  try {
    const actual = await db.get('SELECT * FROM usuarios WHERE telegram_chat_id = ? AND activo = 1', [String(chatId)]);

    // Desde «Recuperar por Telegram» en la pantalla de entrada: /start clave
    if (/^\/start\s+clave$/i.test(texto)) {
      if (actual) return enviarEnlace(req, chatId, actual);
      return responder(chatId,
        '👋 Bienvenido al bot de <b>Lomas Lindas</b>.\n\n' +
        'Para mandarle el enlace de su contraseña, primero tengo que saber quién es usted: ' +
        `toque <b>«${BOTON_NUMERO}»</b> abajo. Después toque «${BOTON_CLAVE}».`,
        { reply_markup: tecladoNumero });
    }

    // Vinculación desde la app: /start <código de un solo uso>
    const cod = /^\/start\s+([a-f0-9]{32})$/.exec(texto);
    if (cod || /^\/start\s+\S/.test(texto)) {
      const u = cod ? await db.get('SELECT * FROM usuarios WHERE telegram_codigo = ? AND activo = 1', [cod[1]]) : null;
      if (!u || !(Number(u.telegram_codigo_vence) > Date.now())) {
        return responder(chatId, 'Ese enlace ya venció. Vuelva a tocar «Vincular Telegram» en la app.');
      }
      await db.run('UPDATE usuarios SET telegram_codigo = NULL, telegram_codigo_vence = NULL WHERE id = ?', [u.id]);
      await vincular(u.id, chatId);
      return responder(chatId,
        `✅ Listo, <b>${u.nombre}</b>. Su Telegram quedó vinculado a su cuenta de Lomas Lindas.\n\n` +
        `Si algún día olvida su contraseña, escríbame y toque «${BOTON_CLAVE}».`,
        { reply_markup: tecladoVinculado });
    }

    // Vinculación compartiendo el número propio.
    if (m.contact) {
      if (m.contact.user_id !== m.from?.id) {
        return responder(chatId, 'Por seguridad, solo puede compartir <b>su propio</b> número con el botón de abajo.', { reply_markup: tecladoNumero });
      }
      const cuentas = await cuentasPorTelefono(m.contact.phone_number);
      if (cuentas.length !== 1) {
        return responder(chatId,
          (cuentas.length === 0
            ? 'No encontré una cuenta con ese número.'
            : 'Ese número está en más de una cuenta.') +
          '\n\nEntre a la app y toque <b>«Vincular Telegram»</b> en el panel, o pida ayuda en la oficina.',
          { reply_markup: { remove_keyboard: true } });
      }
      await vincular(cuentas[0].id, chatId);
      return responder(chatId,
        `✅ Listo, <b>${cuentas[0].nombre}</b>. Su Telegram quedó vinculado.\n\n` +
        `Si algún día olvida su contraseña, escríbame y toque «${BOTON_CLAVE}».`,
        { reply_markup: tecladoVinculado });
    }

    if (actual) {
      if (texto === BOTON_CLAVE || /^\/(clave|olvide|recuperar)/i.test(texto) || /olvid/i.test(texto)) {
        return enviarEnlace(req, chatId, actual);
      }
      return responder(chatId,
        `Hola, <b>${actual.nombre.split(' ')[0]}</b>. Este bot sirve para recuperar su contraseña de Lomas Lindas.\n` +
        `Si la olvidó, toque «${BOTON_CLAVE}».`,
        { reply_markup: tecladoVinculado });
    }

    return responder(chatId,
      '👋 Bienvenido al bot de <b>Lomas Lindas</b>.\n\n' +
      'Sirve para recuperar su contraseña si la olvida. Primero hay que vincular su cuenta: ' +
      `toque <b>«${BOTON_NUMERO}»</b> abajo.`,
      { reply_markup: tecladoNumero });
  } catch (e) {
    console.error('[telegram]', e.message);
  }
}));

// Descripción, mensaje de bienvenida y comandos del bot (lo que se ve en
// Telegram antes de tocar «Iniciar»). Se aplica al conectar el bot y una vez
// tras cada cambio de esta versión (marca en configuracion).
const VERSION_PERFIL = '1';
async function prepararBot(token) {
  await telegram('setMyDescription', { description:
    'Bot oficial de Lomas Lindas (ASOPROLOLI).\n\n' +
    'Sirve para recuperar su contraseña de la app si la olvida. Toque «Iniciar».' }, token);
  await telegram('setMyShortDescription', { short_description: 'Recupere su contraseña de la app de Lomas Lindas.' }, token);
  await telegram('setMyCommands', { commands: [
    { command: 'clave', description: 'Olvidé mi contraseña' },
    { command: 'start', description: 'Empezar / vincular mi cuenta' },
  ] }, token);
  await guardar('telegram_perfil', VERSION_PERFIL);
}
setTimeout(async () => {
  try {
    if ((await leer('telegram_token')) && (await leer('telegram_perfil')) !== VERSION_PERFIL) await prepararBot();
  } catch (e) { console.error('[telegram] perfil:', e.message); }
}, 5000);

// ===== Público: ¿hay bot? (para el enlace de la pantalla de entrada) =====
router.get('/info', ah(async (req, res) => {
  const [token, bot] = [await leer('telegram_token'), await leer('telegram_bot')];
  res.json({ activo: !!(token && bot), bot: bot || null });
}));

// ===== Con sesión: estado y enlace para vincular =====
router.get('/mio', requiereAuth, ah(async (req, res) => {
  const bot = await leer('telegram_bot');
  const u = await db.get('SELECT telegram_chat_id FROM usuarios WHERE id = ?', [req.usuario.id]);
  res.json({ activo: !!bot, bot: bot || null, vinculado: !!u?.telegram_chat_id });
}));

router.post('/vincular', requiereAuth, ah(async (req, res) => {
  const bot = await leer('telegram_bot');
  if (!bot) return res.status(400).json({ error: 'El bot de Telegram todavía no está configurado.' });
  // Telegram acepta en el enlace hasta 64 letras/números: código corto de un
  // solo uso, válido 30 minutos.
  const codigo = crypto.randomBytes(16).toString('hex');
  await db.run('UPDATE usuarios SET telegram_codigo = ?, telegram_codigo_vence = ? WHERE id = ?', [codigo, String(Date.now() + 30 * 60 * 1000), req.usuario.id]);
  res.json({ enlace: `https://t.me/${bot}?start=${codigo}` });
}));

router.delete('/vincular', requiereAuth, ah(async (req, res) => {
  await db.run('UPDATE usuarios SET telegram_chat_id = NULL WHERE id = ?', [req.usuario.id]);
  res.json({ ok: true });
}));

// ===== Oficina: configurar el bot (la clave nunca se devuelve) =====
async function estado() {
  const token = await leer('telegram_token');
  const fila = await db.get('SELECT COUNT(*) AS n FROM usuarios WHERE telegram_chat_id IS NOT NULL AND activo = 1');
  let webhook = null;
  if (token) {
    try { const w = await telegram('getWebhookInfo', {}, token); webhook = { url: w.url, error: w.last_error_message || null }; }
    catch (e) { webhook = { url: '', error: e.message }; }
  }
  return { token_set: !!token, bot: (await leer('telegram_bot')) || null, vinculados: Number(fila?.n || 0), webhook };
}

router.get('/config', requiereAuth, requiereRol(...OFICINA), ah(async (req, res) => res.json(await estado())));

router.put('/config', requiereAuth, requiereRol(...OFICINA), ah(async (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) {
    return res.status(400).json({ error: 'Esa no parece una clave de bot. Cópiela completa del mensaje de @BotFather (números, dos puntos y letras).' });
  }
  let yo;
  try { yo = await telegram('getMe', {}, token); }
  catch (e) { return res.status(400).json({ error: 'Telegram no aceptó esa clave: ' + e.message }); }
  const secreto = crypto.randomBytes(24).toString('hex');
  try {
    await telegram('setWebhook', {
      url: `${urlPublica(req)}/api/telegram/webhook`,
      secret_token: secreto,
      allowed_updates: ['message'],
      drop_pending_updates: true,
    }, token);
  } catch (e) {
    return res.status(400).json({ error: 'No se pudo conectar el bot con el sistema: ' + e.message });
  }
  await guardar('telegram_token', token);
  await guardar('telegram_secreto', secreto);
  await guardar('telegram_bot', yo.username);
  try { await prepararBot(token); } catch (e) { console.error('[telegram] perfil:', e.message); }
  res.json(await estado());
}));

export default router;
