import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'cambia-este-secreto-en-produccion';

export function firmarToken(usuario, { recordar = false } = {}) {
  return jwt.sign(
    { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol, propietario_id: usuario.propietario_id ?? null },
    JWT_SECRET,
    // "Mantener sesión iniciada": sesión larga (90 días) para no re-escribir la
    // contraseña cada vez (pensado en propietarios mayores). Si no, 12 horas.
    { expiresIn: recordar ? '90d' : '12h' }
  );
}

// ===== Recuperación de contraseña =====
// Huella corta de la contraseña actual: permite invalidar el enlace de
// recuperación en cuanto la contraseña cambie (uso efectivo de una sola vez).
export function huellaPassword(hash) {
  return crypto.createHash('sha256').update(String(hash)).digest('hex').slice(0, 16);
}

// Token de restablecimiento, válido 1 hora, ligado a la contraseña actual.
export function firmarReset(usuario) {
  return jwt.sign({ id: usuario.id, prop: 'reset', h: huellaPassword(usuario.password) }, JWT_SECRET, { expiresIn: '1h' });
}

// Enlace de primer acceso: la oficina lo entrega (WhatsApp, QR, tarjeta) y la
// persona crea su propia contraseña sin tener que escribir la clave temporal.
// Vale 7 días y un solo uso: queda ligado a la contraseña actual, así que deja
// de servir en cuanto la persona crea la suya o la oficina restablece el acceso.
export function firmarInvitacion(usuario) {
  return jwt.sign({ id: usuario.id, prop: 'invitacion', h: huellaPassword(usuario.password) }, JWT_SECRET, { expiresIn: '7d' });
}

// Acepta tanto el enlace de restablecer como el de primer acceso.
export function verificarReset(token) {
  const d = jwt.verify(token, JWT_SECRET);
  if (d.prop !== 'reset' && d.prop !== 'invitacion') throw new Error('Token no válido');
  return d; // { id, h, prop }
}

// Verifica el token JWT del encabezado Authorization: Bearer <token>.
// Estado vigente de cada cuenta (activa, rol, nombre), guardado 30 s en memoria.
// Así una cuenta desactivada queda fuera de inmediato aunque su sesión dure
// 90 días, y un cambio de rol se aplica sin volver a iniciar sesión.
const vigente = new Map();
const VIGENCIA_MS = 30 * 1000;
export function olvidarUsuario(id) { vigente.delete(Number(id)); }
async function estadoCuenta(id) {
  const c = vigente.get(Number(id));
  if (c && Date.now() - c.t < VIGENCIA_MS) return c.u;
  const { default: db } = await import('./db.js');
  const u = await db.get('SELECT id, nombre, rol, activo, propietario_id, sesiones_desde, miembro_directiva FROM usuarios WHERE id = ?', [id]);
  vigente.set(Number(id), { t: Date.now(), u: u || null });
  return u || null;
}

export async function requiereAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'No autenticado' });
  }
  let datos;
  try {
    datos = jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
  try {
    const u = await estadoCuenta(datos.id);
    if (!u || !u.activo) return res.status(401).json({ error: 'Tu cuenta está desactivada. Consulta con la oficina.' });
    // Traspaso de cargo (cuentas de la Directiva): las sesiones abiertas por
    // el titular anterior dejan de valer.
    if (u.sesiones_desde && Number(datos.iat || 0) < Math.floor(Date.parse(u.sesiones_desde) / 1000)) {
      return res.status(401).json({ error: 'Tu sesión se cerró porque la cuenta cambió de titular. Inicia sesión de nuevo.' });
    }
    req.usuario = { ...datos, nombre: u.nombre, rol: u.rol, propietario_id: u.propietario_id ?? null, miembro_directiva: Number(u.miembro_directiva) === 1 };
    // Acceso solo en turno (patrulleros y jefes de garita): fuera de su horario
    // solo pueden ver su próximo turno. Ver servicio.js.
    const sv = await import('./servicio.js');
    if (sv.ROLES_CON_TURNO.includes(u.rol)) {
      const e = await sv.estadoServicio({ id: u.id, rol: u.rol });
      if (!sv.rutaPermitidaFueraDeTurno(req.originalUrl) && e.controlado && !e.deServicio) {
        return res.status(403).json({ error: 'No está de servicio. La app se abre durante su turno.', codigo: 'fuera_de_turno', fuera_de_turno: sv.resumenFueraDeTurno(e) });
      }
      // Patrullero cubriendo la garita: trabaja como jefe de garita durante ese turno.
      const efectivo = sv.rolEfectivo(u.rol, e);
      if (efectivo !== u.rol) req.usuario = { ...req.usuario, rol: efectivo, rol_base: u.rol, cubre_garita: 1 };
    }
    next();
  } catch (e) {
    next(e);
  }
}

// Restringe el acceso a los roles indicados. 'admin' siempre tiene acceso.
export function requiereRol(...roles) {
  return (req, res, next) => {
    if (!req.usuario) return res.status(401).json({ error: 'No autenticado' });
    if (req.usuario.rol === 'admin' || roles.includes(req.usuario.rol)) {
      return next();
    }
    return res.status(403).json({ error: 'No tienes permisos para esta acción' });
  };
}
