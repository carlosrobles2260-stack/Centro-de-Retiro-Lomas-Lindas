import { Router } from 'express';
import db, { generarCodigo, SQL } from '../db.js';
import { ah } from '../async.js';
import { crearCrud } from '../crud.js';
import { enviarEmail } from '../notificaciones.js';
import { emailCredencialHTML, logoBuffer } from '../credencial.js';
import { SOLO_DEL_PROPIETARIO, SOLO_PROPIETARIO_CREA } from '../reglasInvitacion.js';
import { bloqueoBorrarDentro } from '../presencia.js';

const router = Router();

const SELECT_VISITANTE = `
  SELECT v.*, p.nombre AS propietario_nombre, p.propiedad, ui.nombre AS inquilino_nombre
  FROM visitantes v
  LEFT JOIN propietarios p ON p.id = v.propietario_id
  LEFT JOIN usuarios ui ON ui.id = v.inquilino_id
`;

// Buscar un visitante por su código de credencial / QR.
// (Debe ir antes del CRUD para no chocar con GET /:id.)
router.get('/codigo/:codigo', ah(async (req, res) => {
  const v = await db.get(SELECT_VISITANTE + ' WHERE v.codigo = ?', [req.params.codigo]);
  if (!v) return res.status(404).json({ error: 'Credencial no encontrada' });
  res.json(v);
}));

// Enviar la credencial (QR) por correo al visitante.
router.post('/:id/enviar-credencial', ah(async (req, res) => {
  const v = await db.get(SELECT_VISITANTE + ' WHERE v.id = ?', [req.params.id]);
  if (!v) return res.status(404).json({ error: 'Visitante no encontrado' });
  // Permite indicar un correo puntual en el cuerpo; si no, usa el del visitante.
  const destino = (req.body?.email || v.email || '').trim();
  if (!destino) {
    return res.status(400).json({ error: 'El visitante no tiene correo registrado. Agrega uno o indícalo.' });
  }

  const urlPublica = `${process.env.PUBLIC_URL || 'http://localhost:4000'}/credencial/${v.codigo}`;
  // Sin QR fijo en el correo: la garita solo acepta el pase «en vivo» de la
  // credencial en línea (un QR fijo siempre sale «No autorizado»).
  const logo = logoBuffer();

  const attachments = [];
  if (logo) attachments.push({ filename: 'logo.png', content: logo, cid: 'logo' });

  const resultado = await enviarEmail({
    to: destino,
    subject: `Tu credencial de visitante · Centro de Retiro Lomas Lindas`,
    text: `Hola ${v.nombre}, abre tu pase aquí: ${urlPublica} . En la entrada muestra el código que dice «en vivo» (se renueva solo; una foto o captura no sirve). Necesitas internet en el celular al llegar.`,
    html: emailCredencialHTML(v, urlPublica),
    attachments,
  });

  // Registra el envío en la bandeja de notificaciones.
  await db.run(
    `INSERT INTO notificaciones (propietario_id, nombre_destino, canal, destino, asunto, mensaje, estado, detalle, enviado_en)
     VALUES (?, ?, 'email', ?, ?, ?, ?, ?, ${SQL.AHORA})`,
    [
      v.propietario_id ?? null,
      v.propietario_nombre || null,
      destino,
      'Credencial enviada',
      `Credencial QR enviada al visitante ${v.nombre}`,
      resultado.estado,
      resultado.detalle,
    ]
  ).catch(() => {});

  res.json({ ...resultado, destino, urlPublica });
}));

// Desde esta sección (garita y oficina) solo se crean proveedores y
// contratistas: los invitados y familiares los agrega el propietario.
router.post('/', (req, res, next) => {
  const tipo = String(req.body?.tipo || 'invitado');
  if (SOLO_DEL_PROPIETARIO.includes(tipo)) return res.status(403).json({ error: SOLO_PROPIETARIO_CREA });
  next();
});
// Al corregir datos no se puede convertir a alguien en invitado o familiar,
// ni pasar un invitado o familiar a otro propietario.
router.put('/:id', ah(async (req, res, next) => {
  const v = await db.get('SELECT tipo, propietario_id FROM visitantes WHERE id = ?', [req.params.id]);
  if (!v) return next();
  const tipoNuevo = req.body?.tipo != null && req.body.tipo !== '' ? String(req.body.tipo) : v.tipo;
  if (tipoNuevo !== v.tipo && SOLO_DEL_PROPIETARIO.includes(tipoNuevo)) {
    return res.status(403).json({ error: SOLO_PROPIETARIO_CREA });
  }
  if (SOLO_DEL_PROPIETARIO.includes(v.tipo) && req.body && 'propietario_id' in req.body
      && String(req.body.propietario_id ?? '') !== String(v.propietario_id ?? '')) {
    return res.status(403).json({ error: 'El propietario de un invitado o familiar no se cambia desde aquí: lo invitó ese propietario. Si lo invita otra persona, que esa persona le envíe su propia invitación desde su cuenta.' });
  }
  next();
}));

// No se borra a quien sigue dentro: desaparecería del control de la garita.
router.delete('/:id', ah(async (req, res, next) => {
  const bloqueo = await bloqueoBorrarDentro(req.params.id, 'oficina');
  if (bloqueo) return res.status(409).json({ error: bloqueo });
  next();
}));

crearCrud(router, {
  tabla: 'visitantes',
  campos: ['nombre', 'documento', 'telefono', 'email', 'tipo', 'parentesco', 'propietario_id', 'placa_vehiculo', 'notas'],
  orden: 'nombre',
  alCrear: (datos) => { datos.codigo = generarCodigo(); },
  listSql: (req) => {
    const base = `
      SELECT v.*, p.nombre AS propietario_nombre, p.propiedad, ui.nombre AS inquilino_nombre
      FROM visitantes v
      LEFT JOIN propietarios p ON p.id = v.propietario_id
  LEFT JOIN usuarios ui ON ui.id = v.inquilino_id
    `;
    // Agrupados por propietario (los «sin propietario» al final) y por nombre.
    // ?buscar lo filtra crud.js en todos los datos de la fila (nombre, cédula,
    // placa, propietario, casa…), sin tildes.
    return { sql: base + ' ORDER BY CASE WHEN p.nombre IS NULL THEN 1 ELSE 0 END, p.nombre, v.nombre', params: [] };
  },
});

export default router;
