// Notificaciones al celular (Web Push). Las claves VAPID se generan la primera
// vez y se guardan en la configuración (la privada nunca sale por la API).
import webpush from 'web-push';
import db from './db.js';

let listo = null;
async function configurar() {
  if (listo) return listo;
  listo = (async () => {
    const filas = await db.all("SELECT clave, valor FROM configuracion WHERE clave IN ('push_vapid_publica','push_vapid_privada')");
    const c = {}; for (const f of filas) c[f.clave] = f.valor;
    if (!c.push_vapid_publica || !c.push_vapid_privada) {
      const k = webpush.generateVAPIDKeys();
      c.push_vapid_publica = k.publicKey; c.push_vapid_privada = k.privateKey;
      for (const [clave, valor] of Object.entries(c)) {
        const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [clave]);
        if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [valor, clave]);
        else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [clave, valor]);
      }
    }
    webpush.setVapidDetails('https://lomaslindas.duckdns.org', c.push_vapid_publica, c.push_vapid_privada);
    return c.push_vapid_publica;
  })();
  return listo;
}

export async function clavePublica() {
  return configurar();
}

// Envía una notificación a todos los celulares del usuario. Borra las
// suscripciones vencidas (el celular desinstaló o revocó el permiso).
export async function enviarPush(usuarioId, { titulo, mensaje, enlace }) {
  await configurar();
  const subs = await db.all('SELECT * FROM push_suscripciones WHERE usuario_id = ?', [usuarioId]);
  let enviadas = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ titulo, mensaje, enlace: enlace || '/' }),
        { TTL: 60 * 60 * 24 }
      );
      enviadas += 1;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await db.run('DELETE FROM push_suscripciones WHERE id = ?', [s.id]);
      } else {
        console.warn('Push no enviado:', e.statusCode || e.message);
      }
    }
  }
  return enviadas;
}
