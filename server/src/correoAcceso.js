// Correo con el enlace de primer acceso (crear contraseña y entrar). Lo usan
// «📧 Enviar por correo» de la tarjeta de acceso y el envío a varios
// propietarios (routes/envioAccesos.js).
import { enviarEmail } from './notificaciones.js';

export const CORREO_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function enviarCorreoAcceso({ nombre, email, enlace }) {
  const primero = String(nombre || '').trim().split(/\s+/)[0] || '';
  const texto = `Hola ${primero}:\n\nEste es tu enlace para entrar a la plataforma del Centro de Retiro Lomas Lindas. Ábrelo, crea tu contraseña y entrarás directamente:\n${enlace}\n\nTu usuario es: ${email}\nEl enlace sirve una sola vez y vence en 7 días. Si vence, pide uno nuevo en la oficina.`;
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#1f2a24">
    <h2 style="color:#2f6e4f">Tu acceso a Lomas Lindas</h2>
    <p>Hola <strong>${esc(primero)}</strong>:</p>
    <p>Este es tu enlace para entrar a la plataforma del <strong>Centro de Retiro Lomas Lindas</strong>. Toca el botón, crea tu contraseña y entrarás directamente:</p>
    <p><a href="${esc(enlace)}" style="display:inline-block;background:#2f6e4f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Crear mi contraseña</a></p>
    <p>Tu usuario es: <strong>${esc(email)}</strong></p>
    <p style="color:#5d6b63;font-size:13px">El enlace sirve una sola vez y vence en 7 días. Si vence, pide uno nuevo en la oficina.</p>
  </div>`;
  return enviarEmail({ to: email, subject: 'Tu enlace de acceso · Lomas Lindas', text: texto, html });
}
