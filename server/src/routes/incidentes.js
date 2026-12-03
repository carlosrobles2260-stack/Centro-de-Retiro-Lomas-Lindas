import { Router } from 'express';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { guardarImagenBase64, guardarVideo, leerGps } from '../fotos.js';
import { avisar } from '../alertas.js';
import express from 'express';
import { enviarEmail } from '../notificaciones.js';
import { responderLista } from '../paginar.js';
import { ocultarDenunciante } from '../denunciante.js';

const router = Router();

// Fotos adicionales: arreglo JSON en fotos_extra (la principal sigue en 'foto').
function leerExtras(txt) { try { const a = JSON.parse(txt || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function guardarVarias(lista) { return (Array.isArray(lista) ? lista : []).map((b) => guardarImagenBase64(b)).filter(Boolean); }

const SELECT_INCIDENTE = `
  SELECT i.*,
         ${SQL.conAlias('u')} AS reportado_por_nombre,
         ${SQL.conAlias('e')} AS responsable_nombre,
         p.nombre AS propietario_nombre, p.propiedad
  FROM incidentes i
  LEFT JOIN usuarios u      ON u.id = i.reportado_por
  LEFT JOIN empleados e     ON e.id = i.responsable_id
  LEFT JOIN propietarios p  ON p.id = i.propietario_id
`;

// Avisa a la Directiva cuando un incidente es de gravedad alta o crítica.
async function avisarDirectiva(incidente) {
  if (!['alta', 'critica'].includes(incidente.gravedad)) return;
  const correos = (process.env.DIRECTIVA_EMAILS || '')
    .split(',').map((c) => c.trim()).filter(Boolean);
  const mensaje =
    `Se registró un incidente de gravedad ${incidente.gravedad.toUpperCase()} en el Centro de Retiro Lomas Lindas.\n\n` +
    `Tipo: ${incidente.tipo || '—'}\n` +
    `Ubicación: ${incidente.ubicacion || '—'}\n` +
    `Descripción: ${incidente.descripcion}\n` +
    `Fecha: ${new Date().toLocaleString('es-ES')}`;
  const asunto = `⚠️ Incidente ${incidente.gravedad} · Lomas Lindas`;

  for (const destino of correos) {
    const r = await enviarEmail({ to: destino, subject: asunto, text: mensaje }).catch(() => ({ estado: 'error', detalle: 'fallo' }));
    await db.run(
      `INSERT INTO notificaciones (canal, destino, asunto, mensaje, estado, detalle, enviado_en)
       VALUES ('email', ?, ?, ?, ?, ?, ${SQL.AHORA})`,
      [destino, asunto, mensaje, r.estado, r.detalle]
    ).catch(() => {});
  }
  // Si no hay correos configurados, deja constancia de que hay un incidente grave pendiente de avisar.
  if (correos.length === 0) {
    await db.run(
      `INSERT INTO notificaciones (canal, destino, asunto, mensaje, estado, detalle)
       VALUES ('email', NULL, ?, ?, 'pendiente', 'No hay correos de la Directiva configurados (DIRECTIVA_EMAILS)')`,
      [asunto, mensaje]
    ).catch(() => {});
  }
}

// GET /api/incidentes  (filtros: estado, gravedad)
router.get('/', ah(async (req, res) => {
  const cond = [];
  const params = [];
  if (req.query.estado) { cond.push('i.estado = ?'); params.push(req.query.estado); }
  if (req.query.gravedad) { cond.push('i.gravedad = ?'); params.push(req.query.gravedad); }
  if (req.query.origen === 'residente') cond.push("i.origen = 'residente'");
  const where = cond.length ? ' WHERE ' + cond.join(' AND ') : '';
  await responderLista(req, res, SELECT_INCIDENTE + where + ' ORDER BY i.fecha DESC', params,
    (filas) => ocultarDenunciante(req.usuario?.rol, filas));
}));

// GET /api/incidentes/en-mapa -> incidentes y denuncias abiertos con ubicación GPS (últimos 7 días).
router.get('/en-mapa', ah(async (req, res) => {
  const desde = new Date(Date.now() - 7 * 86400000).toISOString();
  res.json(await db.all(
    `SELECT i.id, i.tipo, i.descripcion, i.ubicacion, i.gravedad, i.estado, i.origen, i.fecha, i.lat, i.lng, i.precision_m
       FROM incidentes i WHERE i.lat IS NOT NULL AND i.estado <> 'cerrado' AND i.fecha >= ? ORDER BY i.fecha DESC LIMIT 100`, [desde]));
}));

// GET /api/incidentes/:id
router.get('/:id', ah(async (req, res) => {
  const fila = await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [req.params.id]);
  if (!fila) return res.status(404).json({ error: 'No encontrado' });
  res.json(ocultarDenunciante(req.usuario?.rol, fila));
}));

// POST /api/incidentes
router.post('/', ah(async (req, res) => {
  const { tipo, descripcion, ubicacion, gravedad, estado, responsable_id, propietario_id, involucrado, foto_base64, fotos_base64 } = req.body || {};
  if (!descripcion) return res.status(400).json({ error: 'La descripción es obligatoria' });

  let foto = foto_base64 ? guardarImagenBase64(foto_base64) : null;
  const extras = guardarVarias(fotos_base64);
  if (!foto && extras.length) foto = extras.shift();
  const info = await db.run(
    `INSERT INTO incidentes (tipo, descripcion, ubicacion, gravedad, estado, reportado_por, responsable_id, propietario_id, involucrado, foto, fotos_extra, lat, lng, precision_m)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      tipo ?? 'otro', descripcion, ubicacion ?? null,
      gravedad ?? 'baja', estado ?? 'abierto',
      req.usuario?.id ?? null, responsable_id || null, propietario_id || null, involucrado || null, foto,
      extras.length ? JSON.stringify(extras) : null,
      leerGps(req.body?.gps)?.lat ?? null, leerGps(req.body?.gps)?.lng ?? null, leerGps(req.body?.gps)?.precision ?? null,
    ]
  );
  const creado = await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [info.lastID]);
  avisarDirectiva(creado); // no bloquea la respuesta
  res.status(201).json(creado);
}));

// PUT /api/incidentes/:id
router.put('/:id', ah(async (req, res) => {
  const actual = await db.get('SELECT * FROM incidentes WHERE id = ?', [req.params.id]);
  if (!actual) return res.status(404).json({ error: 'No encontrado' });

  const { tipo, descripcion, ubicacion, gravedad, estado, responsable_id, propietario_id, involucrado, foto_base64, fotos_base64 } = req.body || {};
  // La respuesta oficial al residente la escriben el supervisor, la garita y la oficina (no la patrulla).
  const RESPONDEN = ['admin', 'administracion', 'supervisor', 'jefe_garita'];
  const respuesta = req.body?.respuesta === undefined || !RESPONDEN.includes(req.usuario?.rol)
    ? actual.respuesta : (String(req.body.respuesta || '').trim().slice(0, 1500) || null);
  const notaInterna = req.body?.nota_interna === undefined ? actual.nota_interna : (String(req.body.nota_interna || '').trim().slice(0, 1500) || null);
  let foto = foto_base64 ? guardarImagenBase64(foto_base64) : actual.foto;
  // Las fotos nuevas se agregan a las existentes (no las reemplazan).
  const nuevas = guardarVarias(fotos_base64);
  if (!foto && nuevas.length) foto = nuevas.shift();
  const extras = [...leerExtras(actual.fotos_extra), ...nuevas];

  await db.run(
    `UPDATE incidentes SET tipo = ?, descripcion = ?, ubicacion = ?, gravedad = ?, estado = ?, responsable_id = ?, propietario_id = ?, involucrado = ?, foto = ?, fotos_extra = ?
     WHERE id = ?`,
    [
      tipo ?? actual.tipo, descripcion ?? actual.descripcion, ubicacion ?? actual.ubicacion,
      gravedad ?? actual.gravedad, estado ?? actual.estado,
      responsable_id === undefined ? actual.responsable_id : (responsable_id || null),
      propietario_id === undefined ? actual.propietario_id : (propietario_id || null),
      involucrado === undefined ? actual.involucrado : (involucrado || null),
      foto, extras.length ? JSON.stringify(extras) : null, req.params.id,
    ]
  );
  if (notaInterna !== actual.nota_interna) await db.run('UPDATE incidentes SET nota_interna = ? WHERE id = ?', [notaInterna, req.params.id]);
  if (req.body?.gps !== undefined) {
    const g = leerGps(req.body.gps);
    await db.run('UPDATE incidentes SET lat = ?, lng = ?, precision_m = ? WHERE id = ?', [g?.lat ?? null, g?.lng ?? null, g?.precision ?? null, req.params.id]);
  }
  // Denuncia de un residente: guardar la respuesta y avisarle si cambió el estado o la respuesta.
  if (actual.origen === 'residente') {
    const nuevoEstado = estado ?? actual.estado;
    if (respuesta !== actual.respuesta || nuevoEstado !== actual.estado) {
      await db.run('UPDATE incidentes SET respuesta = ?, respondido_en = ?, respondido_por = ? WHERE id = ?',
        [respuesta, new Date().toISOString(), req.usuario?.id ?? null, req.params.id]);
      if (actual.reportado_por) {
        const ESTADO = { abierto: 'Recibida', en_proceso: 'En proceso', cerrado: 'Resuelta' };
        avisar(actual.reportado_por, {
          tipo: 'denuncia', clave: `den:${actual.id}:${Date.now()}`, enlace: '/?vista=denuncias',
          titulo: `Tu denuncia: ${ESTADO[nuevoEstado] || nuevoEstado}`,
          mensaje: respuesta ? `«${respuesta.slice(0, 140)}»` : (actual.tipo || 'Denuncia'),
        }).catch(() => {});
      }
    }
  }
  res.json(ocultarDenunciante(req.usuario?.rol, await db.get(SELECT_INCIDENTE + ' WHERE i.id = ?', [req.params.id])));
}));

// DELETE /api/incidentes/:id
// Borrar un incidente es solo para la oficina: seguridad reporta y edita,
// pero no puede eliminar lo reportado (queda la bitácora completa).
router.delete('/:id', requiereRol('admin', 'administracion'), ah(async (req, res) => {
  const info = await db.run('DELETE FROM incidentes WHERE id = ?', [req.params.id]);
  if (info.changes === 0) return res.status(404).json({ error: 'No encontrado' });
  res.json({ ok: true });
}));

// POST /api/incidentes/:id/video  (cuerpo = el archivo de video, no JSON)
// Video con voz grabado en el celular como evidencia. Máximo 80 MB y 3 por incidente.
router.post('/:id/video', express.raw({ type: () => true, limit: '80mb' }), ah(async (req, res) => {
  const inc = await db.get('SELECT id, videos FROM incidentes WHERE id = ?', [req.params.id]);
  if (!inc) return res.status(404).json({ error: 'Incidente no encontrado.' });
  let lista = []; try { lista = JSON.parse(inc.videos || '[]'); } catch { lista = []; }
  if (lista.length >= 3) return res.status(400).json({ error: 'Este incidente ya tiene 3 videos.' });
  try { lista.push(guardarVideo(req.body, req.headers['content-type'], `inc-${inc.id}`)); } catch (e) { return res.status(400).json({ error: e.message }); }
  await db.run('UPDATE incidentes SET videos = ? WHERE id = ?', [JSON.stringify(lista), inc.id]);
  res.status(201).json({ ok: true, videos: lista });
}));

export default router;
