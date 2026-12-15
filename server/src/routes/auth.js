import { Router } from 'express';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { ah } from '../async.js';
import { firmarToken, requiereAuth, requiereRol, firmarReset, firmarInvitacion, verificarReset, huellaPassword, olvidarUsuario } from '../auth.js';
import { urlPublica, enlaceDeAcceso } from '../urlPublica.js';
import { estadoServicio, resumenFueraDeTurno, rolEfectivo } from '../servicio.js';
import { avisar } from '../alertas.js';
import { anotarLatido } from '../ingresos.js';
import { enviarEmail } from '../notificaciones.js';
import { enviarCorreoAcceso, CORREO_VALIDO } from '../correoAcceso.js';
import { esRelacionValida, FALTA_RELACION, errorTitularRepetido, alDarAcceso, agregarAlNucleo, avisarAlTitular } from '../relacionTitular.js';
import { cargoPorClave, esCorreoDeCargo, normalizarUsuario } from '../cargosDirectiva.js';
import { registrarMarcaDirectiva } from '../marcaDirectiva.js';

// Roles que existen en el sistema (evita crear usuarios con un rol mal escrito).
// El rol genérico «seguridad» se retiró (2026-12): el vigilante del portón es el
// Jefe de garita. Queda en el código solo por compatibilidad con cuentas viejas.
const ROLES_VALIDOS = ['admin', 'administracion', 'presidente', 'directiva', 'supervisor', 'patrullero', 'jefe_garita', 'propietario', 'inquilino'];

const router = Router();

// Genera una contraseña temporal legible (sin caracteres ambiguos como O/0, I/1).
function generarTempPassword() {
  const may = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const min = 'abcdefghijkmnpqrstuvwxyz';
  const num = '23456789';
  const elegir = (s, n) => Array.from({ length: n }, () => s[Math.floor(Math.random() * s.length)]).join('');
  return elegir(may, 2) + elegir(min, 3) + elegir(num, 3); // ej. "KPabc482"
}

// Correo de bienvenida: el enlace de primer acceso (crea su contraseña y entra
// sin escribir nada más) y, como plan B, el usuario y la contraseña temporal.
async function enviarBienvenida({ nombre, email, clave, enlace, base }) {
  const texto = `Hola ${nombre}:\n\nSe creó tu cuenta en el sistema del Centro de Retiro Lomas Lindas.\n\nAbre este enlace para crear tu contraseña y entrar (sirve una sola vez y vence en 7 días):\n${enlace}\n\nSi el enlace no te funciona, entra en ${base} con:\nUsuario: ${email}\nContraseña temporal: ${clave}\n\nAl ingresar con la clave temporal, el sistema te pedirá crear tu propia contraseña.`;
  const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#1f2a24">
    <h2 style="color:#2f6e4f">Tu acceso al sistema</h2>
    <p>Hola <strong>${nombre}</strong>:</p>
    <p>Se creó tu cuenta en el sistema del <strong>Centro de Retiro Lomas Lindas</strong>. Toca el botón para crear tu contraseña y entrar:</p>
    <p><a href="${enlace}" style="display:inline-block;background:#2f6e4f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Crear mi contraseña</a></p>
    <p style="color:#5d6b63;font-size:13px">El enlace sirve una sola vez y vence en 7 días.</p>
    <p style="margin-top:20px">Si el botón no te funciona, entra en <a href="${base}">${base}</a> con estos datos:</p>
    <table style="border-collapse:collapse;margin:12px 0">
      <tr><td style="padding:4px 8px;color:#5d6b63">Usuario</td><td style="padding:4px 8px"><strong>${email}</strong></td></tr>
      <tr><td style="padding:4px 8px;color:#5d6b63">Contraseña temporal</td><td style="padding:4px 8px"><strong>${clave}</strong></td></tr>
    </table>
    <p style="color:#5d6b63;font-size:13px">Al ingresar con la clave temporal, el sistema te pedirá <strong>crear tu propia contraseña</strong>.</p>
  </div>`;
  return enviarEmail({ to: email, subject: 'Tu acceso al sistema · Lomas Lindas', text: texto, html });
}

// POST /api/auth/login
router.post('/login', ah(async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
  }
  // Las cuentas de la Directiva entran con su usuario corto («presidencia»).
  const usuario = await db.get('SELECT * FROM usuarios WHERE LOWER(email) = ? AND activo = 1', [normalizarUsuario(email)]);
  if (!usuario || !bcrypt.compareSync(password, usuario.password)) {
    // Regla 3: el aviso dice qué hacer. No revela si el correo existe.
    return res.status(401).json({
      error: 'El usuario o la contraseña no coinciden. Revisa que el correo esté bien escrito y las mayúsculas de la contraseña. '
        + 'Si es tu primera vez, usa la clave temporal que te dio la oficina (en la tarjeta o el mensaje). '
        + 'Si no la recuerdas, toca «¿Olvidaste tu contraseña?» aquí abajo y te llega un enlace a tu correo para crear una nueva, '
        + 'o pide a la oficina (809-350-4505) un enlace de acceso personal.',
    });
  }
  const token = firmarToken(usuario, { recordar: !!req.body.recordar });
  const estado = await estadoServicio(usuario);
  const fuera = resumenFueraDeTurno(estado);
  if (fuera) avisarIntentoFueraDeTurno(usuario).catch(() => {});
  // Patrullero cubriendo la garita: entra con las funciones de jefe de garita.
  const rol = rolEfectivo(usuario.rol, estado);
  res.json({
    token,
    usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol, ...(rol !== usuario.rol ? { rol_base: usuario.rol, cubre_garita: 1 } : {}), propietario_id: usuario.propietario_id ?? null, debe_cambiar: usuario.debe_cambiar ? 1 : 0, fuera_de_turno: fuera },
  });
}));

// Aviso al supervisor (y a la administración) cuando alguien entra con su
// usuario y contraseña fuera de su turno. Uno por persona y día.
async function avisarIntentoFueraDeTurno(u) {
  const ahora = new Date(Date.now() - 4 * 3600 * 1000);
  const fecha = ahora.toISOString().slice(0, 10);
  const h = ahora.getUTCHours(); const m = String(ahora.getUTCMinutes()).padStart(2, '0');
  const hora = `${h % 12 || 12}:${m} ${h < 12 ? 'a. m.' : 'p. m.'}`;
  const nombre = u.alias ? `${u.nombre} «${u.alias}»` : u.nombre;
  const jefes = await db.all("SELECT id FROM usuarios WHERE activo = 1 AND rol IN ('supervisor', 'admin')");
  for (const j of jefes) {
    await avisar(j.id, {
      tipo: 'seguridad', clave: `fuera_turno:${u.id}:${fecha}`, enlace: '/turnos',
      titulo: `Ingreso fuera de turno: ${nombre}`,
      mensaje: `Entró a la app a las ${hora} sin estar de servicio. Solo pudo ver su próximo turno.`,
    });
  }
}

// POST /api/auth/latido — la app lo manda cada minuto mientras está en
// pantalla: así se anota cada entrada y cuánto duró (ver ingresos.js).
router.post('/latido', requiereAuth, ah(async (req, res) => {
  await anotarLatido(req.usuario.id);
  res.json({ ok: true });
}));

// GET /api/auth/me
router.get('/me', requiereAuth, ah(async (req, res) => {
  const u = await db.get('SELECT debe_cambiar FROM usuarios WHERE id = ?', [req.usuario.id]);
  const fuera = resumenFueraDeTurno(await estadoServicio(req.usuario));
  res.json({ usuario: { ...req.usuario, debe_cambiar: u?.debe_cambiar ? 1 : 0, fuera_de_turno: fuera } });
}));

// POST /api/auth/cambiar-password  { actual, nueva } -> el usuario cambia su propia contraseña.
router.post('/cambiar-password', requiereAuth, ah(async (req, res) => {
  const { actual, nueva } = req.body || {};
  if (!nueva || String(nueva).length < 6) return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
  const usuario = await db.get('SELECT * FROM usuarios WHERE id = ? AND activo = 1', [req.usuario.id]);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });
  if (!actual || !bcrypt.compareSync(String(actual), usuario.password)) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta. Escribe la misma con la que entraste hoy (o la clave temporal, si es tu primera vez). Si no la recuerdas, cierra sesión y toca «¿Olvidaste tu contraseña?» para recibir un enlace en tu correo.' });
  }
  const hash = bcrypt.hashSync(String(nueva), 10);
  await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 0 WHERE id = ?', [hash, usuario.id]);
  res.json({ ok: true });
}));

// ===== Recuperación de contraseña =====

// POST /api/auth/recuperar  { email }
// Envía (si el correo existe) un enlace para restablecer la contraseña.
// Siempre responde igual, para no revelar qué correos están registrados.
router.post('/recuperar', ah(async (req, res) => {
  const email = String(req.body?.email || '').trim();
  if (email) {
    const usuario = await db.get('SELECT * FROM usuarios WHERE LOWER(email) = ? AND activo = 1', [normalizarUsuario(email)]);
    // Las cuentas de cargo no tienen buzón: se recuperan por Telegram (si el
    // titular lo vinculó) o con un enlace nuevo de la oficina.
    if (usuario && !esCorreoDeCargo(usuario.email)) {
      const token = firmarReset(usuario);
      const enlace = `${urlPublica(req)}/restablecer?token=${encodeURIComponent(token)}`;
      const texto = `Hola ${usuario.nombre}:\n\nRecibimos una solicitud para restablecer la contraseña de tu cuenta en el sistema del Centro de Retiro Lomas Lindas.\n\nAbre este enlace para crear una nueva contraseña (válido por 1 hora):\n${enlace}\n\nSi no solicitaste esto, ignora este correo; tu contraseña no cambiará.`;
      const html = `<div style="font-family:system-ui,Segoe UI,Roboto,sans-serif;max-width:480px;margin:auto;color:#1f2a24">
        <h2 style="color:#2f6e4f">Restablecer tu contraseña</h2>
        <p>Hola <strong>${usuario.nombre}</strong>:</p>
        <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta en el sistema del <strong>Centro de Retiro Lomas Lindas</strong>.</p>
        <p><a href="${enlace}" style="display:inline-block;background:#2f6e4f;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">Crear nueva contraseña</a></p>
        <p style="color:#5d6b63;font-size:13px">Este enlace es válido por 1 hora. Si no solicitaste esto, ignora este correo; tu contraseña no cambiará.</p>
      </div>`;
      await enviarEmail({ to: usuario.email, subject: 'Restablecer tu contraseña · Lomas Lindas', text: texto, html });
    }
  }
  res.json({ ok: true, mensaje: 'Listo. Si ese correo tiene cuenta en el sistema, te enviamos un enlace para crear una nueva contraseña.' });
}));

// Valida un enlace de restablecer o de primer acceso y devuelve la cuenta.
async function usuarioDelEnlace(token) {
  let datos;
  try { datos = verificarReset(token); } catch { return { error: 'El enlace no es válido o ya caducó. Pide uno nuevo a la oficina.' }; }
  const usuario = await db.get('SELECT * FROM usuarios WHERE id = ? AND activo = 1', [datos.id]);
  if (!usuario || datos.h !== huellaPassword(usuario.password)) {
    return { error: 'Este enlace ya fue utilizado o fue reemplazado por uno nuevo. Si ya creaste tu contraseña, inicia sesión con ella.' };
  }
  return { usuario, invitacion: datos.prop === 'invitacion' };
}

// GET /api/auth/enlace?token=...  (público)
// Dice para quién es el enlace, para saludarlo y mostrarle su usuario.
router.get('/enlace', ah(async (req, res) => {
  const r = await usuarioDelEnlace(String(req.query.token || ''));
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ nombre: r.usuario.nombre, email: r.usuario.email, invitacion: r.invitacion });
}));

// POST /api/auth/restablecer  { token, password }
// Guarda la contraseña nueva y deja la sesión iniciada (no hace falta volver a
// escribir el usuario y la clave en el celular).
router.post('/restablecer', ah(async (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) return res.status(400).json({ error: 'Faltan datos.' });
  if (String(password).length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });

  const r = await usuarioDelEnlace(String(token));
  if (r.error) return res.status(400).json({ error: r.error });
  const usuario = r.usuario;

  const hash = bcrypt.hashSync(String(password), 10);
  // La creó la propia persona con su enlace: ya no es temporal.
  await db.run('UPDATE usuarios SET password = ?, debe_cambiar = 0 WHERE id = ?', [hash, usuario.id]);
  olvidarUsuario(usuario.id);
  res.json({ ok: true, token: firmarToken({ ...usuario, password: hash, debe_cambiar: 0 }, { recordar: true }) });
}));

// ===== Gestión de usuarios (solo admin) =====

// GET /api/auth/usuarios
router.get('/usuarios', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const usuarios = await db.all(
    'SELECT id, nombre, alias, email, rol, activo, debe_cambiar, (telegram_chat_id IS NOT NULL) AS telegram, propietario_id, cargo_directiva, miembro_directiva, relacion_titular, creado_en FROM usuarios ORDER BY nombre'
  );
  res.json(usuarios);
}));

// GET /api/auth/usuarios/candidatos?tipo=todos|propietarios|empleados&q=texto
// Buscador del formulario «Nuevo usuario» (7-dic-2026, pedido de Carlos): las
// cuentas se crean para propietarios (fichas) y empleados (personal). Busca
// por nombre, carnet o cédula y dice si ya tienen cuenta, para no duplicarla.
router.get('/usuarios/candidatos', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 60);
  const tipo = ['propietarios', 'empleados'].includes(req.query.tipo) ? req.query.tipo : 'todos';
  if (q.length < 2) return res.json([]);
  const like = `%${q}%`;
  const out = [];
  if (tipo !== 'empleados') {
    const props = await db.all(
      `SELECT p.id, p.nombre, p.carnet, p.propiedad, p.email,
              (SELECT u.nombre FROM usuarios u WHERE u.propietario_id = p.id AND u.rol = 'propietario'
                  AND u.relacion_titular = 'titular' AND u.activo = 1 LIMIT 1) AS cuenta_titular,
              (SELECT COUNT(*) FROM usuarios u WHERE u.propietario_id = p.id
                  AND u.rol IN ('propietario', 'inquilino') AND u.activo = 1) AS cuentas
         FROM propietarios p
        WHERE p.activo = 1 AND (LOWER(p.nombre) LIKE ? OR LOWER(COALESCE(p.carnet, '')) = ? OR LOWER(COALESCE(p.documento, '')) LIKE ?)
        -- Al escribir «42», el carnet 42 (o la cédula exacta) sale primero; antes
        -- quedaba entre las cédulas que contienen «42», ordenadas por nombre.
        ORDER BY CASE WHEN LOWER(TRIM(COALESCE(p.carnet, ''))) = ? OR LOWER(TRIM(COALESCE(p.documento, ''))) = ? THEN 0 ELSE 1 END, p.nombre
        LIMIT 12`,
      [like, q, like, q, q],
    );
    for (const p of props) out.push({ tipo: 'propietario', ...p, cuentas: Number(p.cuentas) || 0 });
  }
  if (tipo !== 'propietarios') {
    const emps = await db.all(
      `SELECT e.id, e.nombre, e.puesto, e.departamento, e.email, u.nombre AS cuenta, u.email AS cuenta_email
         FROM empleados e LEFT JOIN usuarios u ON u.id = e.usuario_id AND u.activo = 1
        WHERE e.activo = 1 AND (LOWER(e.nombre) LIKE ? OR LOWER(COALESCE(e.documento, '')) LIKE ?)
        ORDER BY CASE WHEN LOWER(TRIM(COALESCE(e.documento, ''))) = ? THEN 0 ELSE 1 END, e.nombre
        LIMIT 12`,
      [like, like, q],
    );
    for (const e of emps) out.push({ tipo: 'empleado', ...e });
  }
  res.json(out);
}));

// Datos para la tarjeta de acceso de una cuenta: su rol, el carnet (si es
// propietario o inquilino) y un teléfono para abrir su chat de WhatsApp (el
// de su ficha de empleado o, si es propietario, el de su ficha).
async function datosTarjeta(id) {
  const r = await db.get(
    `SELECT u.rol, u.cargo_directiva, p.carnet,
            COALESCE(NULLIF(e.telefono, ''), CASE WHEN u.rol = 'propietario' THEN COALESCE(NULLIF(p.movil, ''), NULLIF(p.telefono, '')) END) AS telefono
       FROM usuarios u
       LEFT JOIN propietarios p ON p.id = u.propietario_id
       LEFT JOIN empleados e ON e.usuario_id = u.id
      WHERE u.id = ?
      LIMIT 1`,
    [id],
  );
  return { rol: r?.rol || null, carnet: r?.carnet || null, telefono: r?.telefono || null, cargo_directiva: r?.cargo_directiva || null };
}

// POST /api/auth/usuarios
// Crea el usuario con una contraseña temporal (si no se indica una), le envía
// por correo el enlace + usuario + contraseña, y lo obliga a cambiarla al entrar.
router.post('/usuarios', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const { nombre, email, password, rol, propietario_id } = req.body || {};
  const alias = String(req.body?.alias || '').trim().slice(0, 40) || null;
  if (!nombre || !email) {
    return res.status(400).json({ error: 'Nombre y email son obligatorios' });
  }
  const rolFinal = rol || 'administracion';
  if (!ROLES_VALIDOS.includes(rolFinal)) return res.status(400).json({ error: 'Rol no válido.' });
  // Propietario e inquilino deben estar vinculados a una propiedad.
  if ((rolFinal === 'propietario' || rolFinal === 'inquilino') && !propietario_id) {
    return res.status(400).json({ error: 'Para el rol propietario o inquilino, selecciona la propiedad vinculada.' });
  }
  if (esCorreoDeCargo(email)) {
    return res.status(400).json({ error: 'Ese usuario está reservado para las cuentas de cargo de la Directiva (ya existen; usa «Traspaso de cargo»).' });
  }
  // Cuenta de propietario: relación obligatoria con el titular de la propiedad.
  const relacion = rolFinal === 'propietario' ? String(req.body?.relacion_titular || '').trim() : '';
  if (rolFinal === 'propietario') {
    if (!esRelacionValida(relacion)) return res.status(400).json({ error: FALTA_RELACION });
    if (relacion === 'titular') {
      const repetido = await errorTitularRepetido({ propietario_id });
      if (repetido) return res.status(400).json({ error: repetido });
    }
  }
  const existe = await db.get('SELECT id FROM usuarios WHERE LOWER(email) = ?', [String(email).trim().toLowerCase()]);
  if (existe) return res.status(409).json({ error: 'Ya existe un usuario con ese correo. Búscalo en la lista (escribe el correo en el buscador) y usa «Editar» o «🔗 Enlace de acceso».' });

  const clave = password && String(password).trim() ? String(password).trim() : generarTempPassword();
  const hash = bcrypt.hashSync(clave, 10);
  const info = await db.run(
    'INSERT INTO usuarios (nombre, alias, email, password, rol, debe_cambiar, propietario_id, relacion_titular) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
    [nombre, alias, email, hash, rolFinal, propietario_id || null, relacion || null]
  );
  // Si se escogió del buscador a un empleado, su ficha queda ligada a la cuenta.
  const empleadoId = Number(req.body?.empleado_id) || null;
  if (empleadoId) {
    await db.run('UPDATE empleados SET usuario_id = ? WHERE id = ? AND usuario_id IS NULL', [info.lastID, empleadoId]);
  }
  // Marca «Miembro de la Directiva» (antes del 15-dic-2026 se perdía al crear:
  // solo se guardaba al editar). Queda en el historial y se avisa.
  if (Number(req.body?.miembro_directiva) === 1) {
    await db.run('UPDATE usuarios SET miembro_directiva = 1 WHERE id = ?', [info.lastID]);
    await registrarMarcaDirectiva({ usuario_id: info.lastID, nombre, marcado: true, req });
  }
  // Núcleo familiar + aviso al titular (si no es el titular).
  // Inquilino u ocupante: también se avisa al titular (sin núcleo familiar).
  const acceso = rolFinal === 'propietario'
    ? await alDarAcceso({ usuario_id: info.lastID, nombre, email, relacion, propietario_id })
    : rolFinal === 'inquilino'
      ? { aviso_titular: await avisarAlTitular({ usuario_id: info.lastID, nombre, email, relacion: 'inquilino', propietario_id }) }
      : null;

  const enlace = enlaceDeAcceso(req, firmarInvitacion({ id: info.lastID, password: hash }));
  const envio = await enviarBienvenida({ nombre, email, clave, enlace, base: urlPublica(req) });
  res.status(201).json({
    id: info.lastID,
    nombre,
    email,
    ...(await datosTarjeta(info.lastID)),
    // Enlace de primer acceso, para compartirlo por WhatsApp o con el QR.
    enlace,
    // Devolvemos la clave temporal al admin por si el enlace no le sirve.
    temporal: clave,
    correo: envio.estado, // 'enviada' | 'simulada' | 'error'
    ...(acceso || {}),
  });
}));

// POST /api/auth/usuarios/:id/enlace
// Nuevo enlace de primer acceso para una cuenta que ya existe (no entró
// nunca, olvidó la clave…). No cambia su contraseña actual: si la recuerda,
// puede seguir usándola; el enlace deja de servir en cuanto la cambie.
router.post('/usuarios/:id/enlace', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const usuario = await db.get('SELECT * FROM usuarios WHERE id = ?', [req.params.id]);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });
  if (!usuario.activo) return res.status(400).json({ error: 'La cuenta está desactivada. Actívala antes de enviar el enlace.' });
  res.json({ nombre: usuario.nombre, email: usuario.email, ...(await datosTarjeta(usuario.id)), enlace: enlaceDeAcceso(req, firmarInvitacion(usuario)) });
}));

// POST /api/auth/enlace/correo  { enlace }
// «📧 Enviar por correo» de la tarjeta de acceso: manda el enlace de primer
// acceso al correo de la MISMA cuenta del enlace (nunca a otro destinatario).
router.post('/enlace/correo', requiereAuth, requiereRol('admin', 'administracion'), ah(async (req, res) => {
  let token = '';
  try { token = new URL(String(req.body?.enlace || '')).searchParams.get('token') || ''; } catch { /* enlace mal formado */ }
  const r = await usuarioDelEnlace(token);
  if (r.error) return res.status(400).json({ error: 'Este enlace ya no sirve: venció, ya se usó o se generó otro después. Cierra esta ventana y vuelve a tocar «Acceso» (en Propietarios) o «🔗 Enlace de acceso» (en Usuarios) para generar uno nuevo.' });
  const u = r.usuario;
  if (!CORREO_VALIDO.test(String(u.email || ''))) {
    return res.status(400).json({ error: 'Esta cuenta no tiene un correo válido (su usuario no es un correo). Envíale el enlace por WhatsApp con el botón verde.' });
  }
  const envio = await enviarCorreoAcceso({ nombre: u.nombre, email: u.email, enlace: enlaceDeAcceso(req, token) });
  if (envio.estado === 'enviada') return res.json({ ok: true, email: u.email });
  if (envio.estado === 'simulada') return res.status(503).json({ error: 'El servidor no tiene el correo configurado, así que no salió. Envíale el enlace por WhatsApp con el botón verde.' });
  return res.status(502).json({ error: 'El servicio de correo no aceptó el envío. Prueba otra vez en unos minutos o envíale el enlace por WhatsApp con el botón verde.' });
}));

// ===== Cuentas de cargo de la Directiva =====

// GET /api/auth/traspasos  -> historial de traspasos de cargo (los últimos 200).
router.get('/traspasos', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  res.json(await db.all('SELECT * FROM traspasos_cargo ORDER BY hecho_en DESC, id DESC LIMIT 200'));
}));

// GET /api/auth/marcas-directiva -> quién puso o quitó la marca «Miembro de la
// Directiva» y cuándo (los últimos 200).
router.get('/marcas-directiva', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  res.json(await db.all('SELECT * FROM marcas_directiva ORDER BY hecho_en DESC, id DESC LIMIT 200'));
}));

// POST /api/auth/usuarios/:id/traspaso  { titular }
// Nueva Directiva (o cambio de un miembro): la cuenta del cargo pasa al nuevo
// titular. La clave anterior deja de servir, se cierran las sesiones abiertas,
// se desvincula el Telegram del titular anterior y se entrega una tarjeta
// nueva (enlace + clave temporal) para que el nuevo titular cree la suya.
router.post('/usuarios/:id/traspaso', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const usuario = await db.get('SELECT * FROM usuarios WHERE id = ?', [req.params.id]);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });
  const cargo = cargoPorClave(usuario.cargo_directiva);
  if (!cargo) return res.status(400).json({ error: 'Solo las cuentas de cargo de la Directiva se traspasan.' });
  const titular = String(req.body?.titular || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (titular.length < 3) return res.status(400).json({ error: 'Escribe el nombre completo del nuevo titular.' });

  const clave = generarTempPassword();
  const hash = bcrypt.hashSync(clave, 10);
  await db.run(
    `UPDATE usuarios SET nombre = ?, alias = NULL, password = ?, rol = ?, propietario_id = NULL, activo = 1, debe_cambiar = 1,
            telegram_chat_id = NULL, telegram_codigo = NULL, telegram_codigo_vence = NULL, sesiones_desde = ?
      WHERE id = ?`,
    [titular, hash, cargo.rol, new Date().toISOString(), usuario.id],
  );
  await db.run(
    'INSERT INTO traspasos_cargo (usuario_id, cargo, titular_anterior, titular_nuevo, hecho_por, hecho_por_nombre) VALUES (?, ?, ?, ?, ?, ?)',
    [usuario.id, cargo.titulo, usuario.nombre, titular, req.usuario.id, req.usuario.nombre || null],
  );
  olvidarUsuario(usuario.id);
  res.json({
    nombre: titular,
    email: usuario.email,
    ...(await datosTarjeta(usuario.id)),
    enlace: enlaceDeAcceso(req, firmarInvitacion({ id: usuario.id, password: hash })),
    temporal: clave,
  });
}));

// PUT /api/auth/usuarios/:id
router.put('/usuarios/:id', requiereAuth, requiereRol('admin'), ah(async (req, res) => {
  const { nombre, email, rol, activo, password, propietario_id } = req.body || {};
  const usuario = await db.get('SELECT * FROM usuarios WHERE id = ?', [req.params.id]);
  if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado' });

  // Cuenta institucional de un cargo de la Directiva: usuario y rol fijos.
  const cargo = cargoPorClave(usuario.cargo_directiva);
  if (cargo) {
    if (rol !== undefined && rol !== cargo.rol) {
      return res.status(400).json({ error: `El rol de la cuenta de ${cargo.titulo} es fijo. Para un nuevo titular usa «Traspaso de cargo».` });
    }
    if (email !== undefined && String(email).trim().toLowerCase() !== String(usuario.email).toLowerCase()) {
      return res.status(400).json({ error: `El usuario de la cuenta de ${cargo.titulo} es fijo (no lleva correo personal).` });
    }
    if (propietario_id) {
      return res.status(400).json({ error: 'La cuenta de un cargo no se liga a una propiedad: cada miembro usa su cuenta personal de propietario.' });
    }
    if (Number(req.body?.miembro_directiva) === 1) {
      return res.status(400).json({ error: `La cuenta de ${cargo.titulo} ya es de la Directiva. La marca «Miembro de la Directiva» va en la cuenta PERSONAL de propietario de esa persona: edita esa cuenta.` });
    }
  } else if (email !== undefined && esCorreoDeCargo(email) && String(email).trim().toLowerCase() !== String(usuario.email).toLowerCase()) {
    return res.status(400).json({ error: 'Ese usuario está reservado para las cuentas de cargo de la Directiva.' });
  }
  const rolFinal = rol ?? usuario.rol;
  if (!ROLES_VALIDOS.includes(rolFinal)) return res.status(400).json({ error: 'Rol no válido.' });
  const propFinal = propietario_id === undefined ? usuario.propietario_id : (propietario_id || null);
  if ((rolFinal === 'propietario' || rolFinal === 'inquilino') && !propFinal) {
    return res.status(400).json({ error: 'Para el rol propietario o inquilino, selecciona la propiedad vinculada.' });
  }
  // Cuenta de propietario: relación obligatoria con el titular de la propiedad.
  const relEnviada = req.body?.relacion_titular;
  const relFinal = rolFinal !== 'propietario'
    ? null
    : (relEnviada === undefined ? usuario.relacion_titular : (String(relEnviada || '').trim() || null));
  if (rolFinal === 'propietario') {
    if (!esRelacionValida(relFinal)) return res.status(400).json({ error: FALTA_RELACION });
    if (relFinal === 'titular') {
      const repetido = await errorTitularRepetido({ propietario_id: propFinal, excluirId: usuario.id });
      if (repetido) return res.status(400).json({ error: repetido });
    }
  }
  const hash = password ? bcrypt.hashSync(password, 10) : usuario.password;
  await db.run(
    'UPDATE usuarios SET nombre = ?, alias = ?, email = ?, rol = ?, activo = ?, password = ?, propietario_id = ? WHERE id = ?',
    [
      nombre ?? usuario.nombre,
      req.body?.alias === undefined ? usuario.alias : (String(req.body.alias || '').trim().slice(0, 40) || null),
      email ?? usuario.email,
      rolFinal,
      activo ?? usuario.activo,
      hash,
      propFinal,
      req.params.id,
    ]
  );
  // Si la oficina le puso una contraseña nueva a otra persona (la olvidó o
  // perdió su tarjeta), se la trata como temporal: al entrar deberá crear la
  // suya, para que nadie más la conozca.
  if (password && Number(req.params.id) !== Number(req.usuario.id)) {
    await db.run('UPDATE usuarios SET debe_cambiar = 1 WHERE id = ?', [req.params.id]);
  }
  // Marca «Miembro de la Directiva» (solo cuentas personales; ver db.js).
  // Si cambia, queda en el historial y se avisa (ver marcaDirectiva.js).
  if (req.body?.miembro_directiva !== undefined && !cargo) {
    const marcado = Number(req.body.miembro_directiva) === 1;
    if (marcado !== (Number(usuario.miembro_directiva) === 1)) {
      await db.run('UPDATE usuarios SET miembro_directiva = ? WHERE id = ?', [marcado ? 1 : 0, req.params.id]);
      await registrarMarcaDirectiva({ usuario_id: usuario.id, nombre: nombre ?? usuario.nombre, marcado, req });
    }
  }
  await db.run('UPDATE usuarios SET relacion_titular = ? WHERE id = ?', [relFinal, req.params.id]);
  // Si con este cambio la persona recibe acceso a una propiedad que no tenía,
  // se hace lo mismo que al crearla (núcleo familiar + aviso al titular). Si
  // solo se corrigió la relación, se agrega al núcleo si es familiar.
  let acceso = null;
  if (rolFinal === 'inquilino' && (usuario.rol !== 'inquilino' || Number(propFinal) !== Number(usuario.propietario_id))) {
    acceso = { aviso_titular: await avisarAlTitular({ usuario_id: usuario.id, nombre: nombre ?? usuario.nombre, email: email ?? usuario.email, relacion: 'inquilino', propietario_id: propFinal }) };
  }
  if (rolFinal === 'propietario') {
    const nuevoAcceso = usuario.rol !== 'propietario' || Number(propFinal) !== Number(usuario.propietario_id);
    const nombreFinal = nombre ?? usuario.nombre;
    if (nuevoAcceso) {
      acceso = await alDarAcceso({ usuario_id: usuario.id, nombre: nombreFinal, email: email ?? usuario.email, relacion: relFinal, propietario_id: propFinal });
    } else if (relFinal !== usuario.relacion_titular) {
      acceso = { agregado_al_nucleo: await agregarAlNucleo({ propietario_id: propFinal, nombre: nombreFinal, relacion: relFinal }) };
    }
  }
  olvidarUsuario(req.params.id); // el cambio (rol, activo) aplica de inmediato
  res.json({ ok: true, ...(acceso || {}) });
}));

export default router;
