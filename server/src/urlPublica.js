// Dirección pública del sistema (siempre https), para enlaces que salen hacia
// afuera: el webhook de Telegram y los enlaces de recuperar contraseña.
// Detrás de Caddy, Node no siempre ve el https original, así que no se confía en
// req.protocol: se usa el host de la petición con https. Si el host es local
// (pruebas o acceso directo al puerto), se usa URL_PUBLICA o el dominio oficial.
const OFICIAL = 'https://lomaslindas.duckdns.org';

export function urlPublica(req) {
  const fija = String(process.env.URL_PUBLICA || '').replace(/\/$/, '');
  const host = String((req && (req.get('x-forwarded-host') || req.get('host'))) || '').split(',')[0].trim();
  const local = !host || /^(localhost|127\.|10\.|192\.168\.|\[?::1)/.test(host) || /^\d+\.\d+\.\d+\.\d+(:\d+)?$/.test(host);
  if (!local) return `https://${host}`;
  return fija || OFICIAL;
}

// Enlace de primer acceso de un usuario (ver firmarInvitacion en auth.js).
export function enlaceDeAcceso(req, token) {
  return `${urlPublica(req)}/restablecer?token=${encodeURIComponent(token)}`;
}
