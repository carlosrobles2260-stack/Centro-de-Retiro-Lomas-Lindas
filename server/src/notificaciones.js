import db, { SQL } from './db.js';

// Lee la configuración SMTP: primero la del panel (base de datos); si no está
// activa, usa las variables de entorno (compatibilidad). Devuelve null si no hay.
export async function configSmtp() {
  const filas = await db.all(
    "SELECT clave, valor FROM configuracion WHERE clave IN ('smtp_activo','smtp_host','smtp_port','smtp_user','smtp_pass','smtp_from')"
  );
  const c = {}; for (const f of filas) c[f.clave] = f.valor;
  if (c.smtp_activo === '1' && (c.smtp_host || '').trim()) {
    return {
      host: c.smtp_host.trim(),
      port: Number(c.smtp_port) || 587,
      user: (c.smtp_user || '').trim(),
      pass: c.smtp_pass || '',
      from: (c.smtp_from || '').trim() || (c.smtp_user || '').trim() || 'no-reply@lomaslindas.com',
    };
  }
  if (process.env.SMTP_HOST) {
    return {
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      user: process.env.SMTP_USER || '',
      pass: process.env.SMTP_PASS || '',
      from: process.env.SMTP_FROM || 'no-reply@lomaslindas.com',
    };
  }
  return null;
}

// Crea el transporte SMTP a partir de la configuración actual (o null).
async function obtenerTransporter() {
  const cfg = await configSmtp();
  if (!cfg) return null;
  const nm = await import('nodemailer');
  const transporter = nm.default.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465, // 465 = SSL; 587 = STARTTLS
    auth: cfg.user ? { user: cfg.user, pass: cfg.pass } : undefined,
  });
  return { transporter, from: cfg.from };
}

/**
 * Envía un correo genérico (con HTML y adjuntos opcionales).
 * Devuelve { estado: 'enviada' | 'simulada' | 'error', detalle }.
 */
export async function enviarEmail({ to, subject, text, html, attachments }) {
  if (!to) return { estado: 'error', detalle: 'Sin destinatario' };
  const t = await obtenerTransporter();
  if (!t) {
    console.log(`📨 [simulada] Correo a ${to}: ${subject}`);
    return { estado: 'simulada', detalle: 'SMTP no configurado; correo no enviado realmente' };
  }
  try {
    await t.transporter.sendMail({ from: t.from, to, subject, text, html, attachments });
    return { estado: 'enviada', detalle: null };
  } catch (e) {
    return { estado: 'error', detalle: String(e.message || e) };
  }
}

/**
 * Registra una notificación para el propietario y la intenta enviar.
 * Si no hay SMTP configurado, queda en estado 'simulada'.
 */
export async function notificarPropietario({ propietario_id, visita_id, asunto, mensaje, destinatario = null }) {
  // «destinatario» ({ nombre, email }) reemplaza al propietario, p. ej. cuando
  // el visitante lo registró un inquilino: el aviso le llega al inquilino.
  const propietario = destinatario || (propietario_id
    ? await db.get('SELECT * FROM propietarios WHERE id = ?', [propietario_id])
    : null);
  const destino = propietario?.email || null;

  const info = await db.run(
    `INSERT INTO notificaciones (propietario_id, visita_id, canal, destino, nombre_destino, asunto, mensaje, estado)
     VALUES (?, ?, 'email', ?, ?, ?, ?, 'pendiente')`,
    [propietario_id ?? null, visita_id ?? null, destino, propietario?.nombre || null, asunto, mensaje]
  );

  await enviar(info.lastID);
  return info.lastID;
}

// Intenta enviar una notificación por su id y actualiza su estado.
export async function enviar(id) {
  const n = await db.get('SELECT * FROM notificaciones WHERE id = ?', [id]);
  if (!n) return;

  if (!n.destino) {
    await marcar(id, 'error', 'El propietario no tiene correo registrado');
    return;
  }

  try {
    // obtenerTransporter devuelve { transporter, from }: el remitente es el
    // verificado en el panel (Brevo). Antes se llamaba sendMail sobre ese
    // objeto y todos estos correos quedaban en «error» sin salir.
    const t = await obtenerTransporter();
    if (!t) {
      await marcar(id, 'simulada', 'SMTP no configurado; notificación registrada sin enviar');
      console.log(`📨 [simulada] Para ${n.destino}: ${n.asunto}`);
      return;
    }
    await t.transporter.sendMail({
      from: t.from,
      to: n.destino,
      subject: n.asunto || 'Notificación · Lomas Lindas',
      text: n.mensaje,
    });
    await marcar(id, 'enviada', null);
  } catch (e) {
    await marcar(id, 'error', String(e.message || e));
  }
}

async function marcar(id, estado, detalle) {
  await db.run(
    `UPDATE notificaciones SET estado = ?, detalle = ?, enviado_en = ${SQL.AHORA} WHERE id = ?`,
    [estado, detalle, id]
  );
}
