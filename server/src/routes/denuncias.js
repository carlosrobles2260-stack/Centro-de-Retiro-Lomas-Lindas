// Denuncias de los residentes (propietarios e inquilinos): faltas al
// reglamento de convivencia, ruidos, basura, sucesos… Se guardan como
// incidentes con origen «residente». La identidad del denunciante la ven solo
// la oficina y el personal de seguridad; el residente sigue el estado y lee la
// respuesta en su portal.
import { Router } from 'express';
import express from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { requiereRol } from '../auth.js';
import { guardarImagenBase64, guardarVideo, leerGps } from '../fotos.js';
import { avisar } from '../alertas.js';
import { leerPerimetro, distanciaFuera, textoDistancia } from '../perimetro.js';

const router = Router();
const RESIDENTE = requiereRol('propietario', 'inquilino');
const fotosDe = (i) => { const l = i.foto ? [i.foto] : []; try { l.push(...JSON.parse(i.fotos_extra || '[]')); } catch { /* */ } return l; };
const videosDe = (i) => { try { return JSON.parse(i.videos || '[]'); } catch { return []; } };

// GET /api/denuncias -> mis denuncias + los tipos para el formulario.
router.get('/', RESIDENTE, ah(async (req, res) => {
  const lista = await db.all(
    "SELECT id, tipo, descripcion, ubicacion, norma, gravedad, estado, respuesta, respondido_en, fecha, foto, fotos_extra, videos, lat, lng FROM incidentes WHERE origen = 'residente' AND reportado_por = ? ORDER BY id DESC",
    [req.usuario.id]
  );
  const tipos = (await db.all('SELECT nombre FROM tipos_incidencia WHERE activo = 1 ORDER BY nombre')).map((t) => t.nombre);
  res.json({ denuncias: lista.map((i) => ({ ...i, fotos: fotosDe(i), videos: videosDe(i), foto: undefined, fotos_extra: undefined })), tipos });
}));

// GET /api/denuncias/perimetro -> contorno del residencial, para avisar en el
// formulario si la ubicación queda fuera (el servidor es quien decide).
router.get('/perimetro', RESIDENTE, ah(async (req, res) => res.json({ puntos: await leerPerimetro() })));

router.post('/', RESIDENTE, ah(async (req, res) => {
  const b = req.body || {};
  const descripcion = String(b.descripcion || '').trim().slice(0, 3000);
  if (descripcion.length < 10) return res.status(400).json({ error: 'Cuéntanos con un poco más de detalle qué pasó.' });
  const tipo = String(b.tipo || 'Otro').trim().slice(0, 80);
  const urgente = !!b.urgente;
  const fotos = (Array.isArray(b.fotos_base64) ? b.fotos_base64 : []).slice(0, 6).map((f) => guardarImagenBase64(f)).filter(Boolean);
  const gps = leerGps(b.gps);
  // Solo se denuncia lo que pasa dentro de Lomas Lindas.
  const fuera = distanciaFuera(await leerPerimetro(), gps);
  if (fuera != null) {
    return res.status(400).json({
      error: `La ubicación que adjuntaste está a unos ${textoDistancia(fuera)} de Lomas Lindas. Solo se reciben denuncias de lo que pasa dentro del residencial. ` +
        'Si estás en Lomas Lindas, toca «Actualizar» con el GPS encendido. Si no estás allí, toca «Quitar» y escribe en qué solar o calle está pasando. ' +
        'Si es fuera del residencial, llama al 911.',
    });
  }
  const prop = req.usuario.propietario_id ? await db.get('SELECT propiedad FROM propietarios WHERE id = ?', [req.usuario.propietario_id]) : null;
  const info = await db.run(
    `INSERT INTO incidentes (tipo, descripcion, ubicacion, norma, gravedad, estado, reportado_por, involucrado, origen, foto, fotos_extra, lat, lng, precision_m)
     VALUES (?, ?, ?, ?, ?, 'abierto', ?, NULL, 'residente', ?, ?, ?, ?, ?)`,
    [tipo, descripcion, String(b.ubicacion || '').trim().slice(0, 150) || null, String(b.norma || '').trim().slice(0, 200) || null,
      urgente ? 'alta' : 'media', req.usuario.id, fotos[0] || null, fotos.length > 1 ? JSON.stringify(fotos.slice(1)) : null,
      gps?.lat ?? null, gps?.lng ?? null, gps?.precision ?? null]
  );
  // Aviso al supervisor, a la garita y a la oficina (campanita y celular). Si es
  // urgente o trae ubicación, también a la patrulla, para que llegue al lugar.
  const roles = ['admin', 'administracion', 'supervisor', 'jefe_garita', ...(urgente || gps ? ['patrullero'] : [])];
  const destinos = await db.all(`SELECT id FROM usuarios WHERE activo = 1 AND rol IN (${roles.map(() => '?').join(', ')})`, roles);
  for (const u of destinos) {
    avisar(u.id, {
      tipo: 'denuncia', clave: `den-nueva:${info.lastID}`, enlace: '/incidentes',
      titulo: `${urgente ? '🚨 Denuncia urgente' : '📣 Nueva denuncia'}: ${tipo}`,
      mensaje: `${gps ? '📍 Con ubicación GPS. ' : ''}${prop?.propiedad ? `Desde ${prop.propiedad}. ` : ''}${descripcion.slice(0, 120)}`,
    }).catch(() => {});
  }
  // Confirmación al residente, también en su celular (v150): sabe que llegó y
  // a quién. Si nadie la toma en 10 min se vuelve a avisar (denunciasEscala.js).
  avisar(req.usuario.id, {
    tipo: 'denuncia', clave: `den-recibida:${info.lastID}`, enlace: '/?vista=denuncias',
    titulo: '✓ Recibimos tu denuncia',
    mensaje: `Ya avisamos a la garita, al supervisor${urgente || gps ? ' y a la patrulla' : ''}. Te avisaremos cuando la tomen y cuando la resuelvan.`,
  }).catch(() => {});
  res.status(201).json({ id: info.lastID });
}));

// Video de la denuncia (solo el residente que la hizo, máx. 3).
router.post('/:id/video', RESIDENTE, express.raw({ type: () => true, limit: '80mb' }), ah(async (req, res) => {
  const inc = await db.get("SELECT id, videos FROM incidentes WHERE id = ? AND origen = 'residente' AND reportado_por = ?", [req.params.id, req.usuario.id]);
  if (!inc) return res.status(404).json({ error: 'Denuncia no encontrada.' });
  const lista = videosDe(inc);
  if (lista.length >= 3) return res.status(400).json({ error: 'Esta denuncia ya tiene 3 videos.' });
  try { lista.push(guardarVideo(req.body, req.headers['content-type'], `den-${inc.id}`)); } catch (e) { return res.status(400).json({ error: e.message }); }
  await db.run('UPDATE incidentes SET videos = ? WHERE id = ?', [JSON.stringify(lista), inc.id]);
  res.status(201).json({ ok: true, videos: lista });
}));

export default router;
