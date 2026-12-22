// Proveedores de servicios para los propietarios (plomería, electricidad, gas…)
// y calificación del servicio por el propietario, para monitorear la calidad.
//  - Residentes: ven los proveedores aprobados (con promedio de estrellas) y califican.
//  - Oficina: administra el directorio.
//  - Oficina, Directiva y Presidencia: ven el monitoreo con todos los comentarios.
import { Router } from 'express';
import db from '../db.js';
import { ah } from '../async.js';
import { avisar } from '../alertas.js';
import { novedadesVigentes, quitarNovedad, nuevoToken } from '../novedadesProveedor.js';

const router = Router();
export const CATEGORIAS = ['plomeria', 'aire', 'electricidad', 'gas', 'jardineria', 'piscina', 'limpieza', 'cocina',
  'pintura', 'construccion', 'herreria', 'carpinteria', 'cerrajeria', 'fumigacion', 'tecnologia', 'mudanza', 'colmado',
  // Servicios para la familia y los visitantes (6-dic-2026).
  'comida', 'agua', 'hospedaje', 'taxi', 'motoconcho', 'medico', 'farmacia', 'veterinario', 'mecanico', 'lavanderia',
  'belleza', 'masajes', 'otro'];
const ESTADOS = ['aprobado', 'en_evaluacion', 'suspendido'];
const rol = (req) => req.usuario?.rol;
const esOficina = (req) => ['admin', 'administracion'].includes(rol(req));
const veMonitoreo = (req) => ['admin', 'administracion', 'presidente', 'directiva'].includes(rol(req));
const esResidente = (req) => ['propietario', 'inquilino'].includes(rol(req));
const num = (v) => (v == null ? null : Number(v));
const estrella = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };

function datos(b) {
  const cats = String(Array.isArray(b?.categorias) ? b.categorias.join(',') : b?.categorias || '')
    .split(',').map((c) => c.trim()).filter((c) => CATEGORIAS.includes(c));
  const d = {
    nombre: String(b?.nombre || '').trim().slice(0, 100),
    contacto: String(b?.contacto || '').trim().slice(0, 80) || null,
    telefono: String(b?.telefono || '').trim().slice(0, 30) || null,
    whatsapp: String(b?.whatsapp || '').trim().slice(0, 30) || null,
    categorias: [...new Set(cats)].join(','),
    descripcion: String(b?.descripcion || '').trim().slice(0, 600) || null,
    horario: String(b?.horario || '').trim().slice(0, 120) || null,
    estado: ESTADOS.includes(b?.estado) ? b.estado : 'aprobado',
    recomendado_por: String(b?.recomendado_por || '').trim().slice(0, 80) || null,
    notas_internas: String(b?.notas_internas || '').trim().slice(0, 1000) || null,
  };
  if (!d.nombre) return { error: 'El nombre de la empresa o del técnico es obligatorio.' };
  if (!d.categorias) return { error: 'Elige al menos un servicio.' };
  // Sin número solo puede quedar «En evaluación» (p. ej. La Jabalera, 6-dic-2026):
  // los vecinos únicamente ven los aprobados y necesitan cómo contactarlos.
  if (!d.telefono && !d.whatsapp && d.estado === 'aprobado') {
    return { error: 'Para aprobarlo pon al menos un teléfono o WhatsApp: sin eso los vecinos no pueden contactarlo. Si todavía no lo tienes, déjalo «En evaluación» y apruébalo cuando lo consigas.' };
  }
  return { d };
}

// Estadísticas por proveedor (promedios de 1 a 5).
async function estadisticas() {
  const filas = await db.all(`
    SELECT proveedor_id, COUNT(*) AS total, AVG(general) AS general, AVG(puntualidad) AS puntualidad,
           AVG(calidad) AS calidad, AVG(precio) AS precio, AVG(limpieza) AS limpieza,
           SUM(CASE WHEN recomendaria = 1 THEN 1 ELSE 0 END) AS recomiendan,
           SUM(CASE WHEN recomendaria IS NOT NULL THEN 1 ELSE 0 END) AS respondieron,
           SUM(CASE WHEN general <= 2 THEN 1 ELSE 0 END) AS bajas,
           MAX(creado_en) AS ultima
      FROM calificaciones_servicio GROUP BY proveedor_id`);
  const mapa = {};
  for (const f of filas) {
    const r1 = (v) => (v == null ? null : Math.round(Number(v) * 10) / 10);
    mapa[f.proveedor_id] = {
      total: Number(f.total), promedio: r1(f.general), puntualidad: r1(f.puntualidad), calidad: r1(f.calidad),
      precio: r1(f.precio), limpieza: r1(f.limpieza), bajas: Number(f.bajas || 0), ultima: f.ultima,
      recomiendan_pct: Number(f.respondieron) ? Math.round((Number(f.recomiendan) / Number(f.respondieron)) * 100) : null,
    };
  }
  return mapa;
}

// GET /api/proveedores -> residentes: solo aprobados; oficina/Directiva: todos (con notas internas).
// Miembro de la Directiva en su cuenta PERSONAL de propietario (Carlos,
// 6-dic-2026): ve también los «en evaluación» (con sus notas) para ayudar a
// confirmarlos. Los suspendidos siguen solo para la oficina.
router.get('/', ah(async (req, res) => {
  const todos = veMonitoreo(req);
  const directivaPortal = !todos && !!req.usuario?.miembro_directiva;
  const donde = todos ? '' : directivaPortal ? "WHERE estado IN ('aprobado', 'en_evaluacion')" : "WHERE estado = 'aprobado'";
  const lista = await db.all(`SELECT * FROM proveedores_servicio ${donde} ORDER BY nombre`);
  const est = await estadisticas();
  let mias = {};
  const avisa = new Set();
  if (esResidente(req)) {
    for (const f of await db.all('SELECT proveedor_id, MAX(creado_en) AS ultima FROM calificaciones_servicio WHERE usuario_id = ? GROUP BY proveedor_id', [req.usuario.id])) mias[f.proveedor_id] = f.ultima;
    for (const f of await db.all('SELECT proveedor_id FROM suscripciones_proveedor WHERE usuario_id = ?', [req.usuario.id])) avisa.add(f.proveedor_id);
  }
  const subs = {};
  if (todos) for (const f of await db.all('SELECT proveedor_id, COUNT(*) AS n FROM suscripciones_proveedor GROUP BY proveedor_id')) subs[f.proveedor_id] = Number(f.n);
  res.json(lista.map((p) => {
    const o = { ...p, categorias: String(p.categorias || '').split(',').filter(Boolean), stats: est[p.id] || { total: 0, promedio: null } };
    delete o.token_publicar; // el enlace solo lo entrega «/:id/enlace» a la oficina
    if (todos) { o.tiene_enlace = !!p.token_publicar; o.suscriptores = subs[p.id] || 0; }
    if (!todos) { if (!directivaPortal) delete o.notas_internas; o.stats ={ total: o.stats.total, promedio: o.stats.promedio, recomiendan_pct: o.stats.recomiendan_pct }; }
    if (esResidente(req)) { o.mi_ultima = mias[p.id] || null; o.me_avisa = avisa.has(p.id); }
    return o;
  }));
}));

// ===== Novedades de los proveedores («Llegó el hielo») =====
// GET /api/proveedores/novedades -> las vigentes (todos los usuarios con sesión).
router.get('/novedades', ah(async (req, res) => {
  res.json((await novedadesVigentes()).map((n) => ({ ...n, categorias: String(n.categorias || '').split(',').filter(Boolean) })));
}));

// DELETE /api/proveedores/novedades/:id -> la oficina, la Directiva o la Presidencia quitan un aviso.
router.delete('/novedades/:id', ah(async (req, res) => {
  if (!veMonitoreo(req)) return res.status(403).json({ error: 'Solo la oficina, la Directiva o la Presidencia pueden quitar avisos de proveedores.' });
  const ok = await quitarNovedad(Number(req.params.id), { quien: req.usuario?.nombre || 'oficina' });
  if (!ok) return res.status(404).json({ error: 'Ese aviso ya no está publicado. Actualiza la página para ver la lista al día.' });
  res.json({ ok: true });
}));

// POST /api/proveedores/:id/avisarme { activo } -> el residente pide (o deja de pedir) avisos al celular.
router.post('/:id/avisarme', ah(async (req, res) => {
  if (!esResidente(req)) return res.status(403).json({ error: 'Solo los propietarios e inquilinos se suscriben a los avisos de los proveedores.' });
  const p = await db.get("SELECT id FROM proveedores_servicio WHERE id = ? AND estado = 'aprobado'", [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Este proveedor ya no está en el directorio. Actualiza la página para ver la lista al día.' });
  if (req.body?.activo === false) {
    await db.run('DELETE FROM suscripciones_proveedor WHERE proveedor_id = ? AND usuario_id = ?', [p.id, req.usuario.id]);
  } else if (!(await db.get('SELECT id FROM suscripciones_proveedor WHERE proveedor_id = ? AND usuario_id = ?', [p.id, req.usuario.id]))) {
    try { await db.run('INSERT INTO suscripciones_proveedor (proveedor_id, usuario_id) VALUES (?, ?)', [p.id, req.usuario.id]); } catch { /* doble toque */ }
  }
  res.json({ ok: true, me_avisa: req.body?.activo !== false });
}));

// Enlace privado del proveedor para publicar (solo la oficina).
// GET: el actual (lo crea si no tiene). POST: uno nuevo (el anterior deja de servir).
async function enlace(req, res, nuevo) {
  if (!esOficina(req)) return res.status(403).json({ error: 'Solo la oficina entrega los enlaces de los proveedores.' });
  const p = await db.get('SELECT id, estado, token_publicar FROM proveedores_servicio WHERE id = ?', [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Proveedor no encontrado.' });
  if (p.estado !== 'aprobado') return res.status(400).json({ error: 'Solo los proveedores «Aprobados» pueden publicar avisos. Cambia su estado a «Aprobado» y vuelve a intentarlo.' });
  let token = p.token_publicar;
  if (nuevo || !token) {
    token = nuevoToken();
    await db.run('UPDATE proveedores_servicio SET token_publicar = ? WHERE id = ?', [token, p.id]);
  }
  // Solo la ruta: la pantalla le pone la dirección de la web (como la credencial).
  res.json({ ruta: `/suplidor/${token}` });
}
router.get('/:id/enlace', ah((req, res) => enlace(req, res, false)));
router.post('/:id/enlace', ah((req, res) => enlace(req, res, true)));

// GET /api/proveedores/:id/calificaciones -> comentarios (solo oficina, Directiva y Presidencia).
router.get('/:id/calificaciones', ah(async (req, res) => {
  if (!veMonitoreo(req)) return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  res.json(await db.all(
    `SELECT c.*, u.nombre AS usuario_nombre, u.rol AS usuario_rol, pr.propiedad
       FROM calificaciones_servicio c
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       LEFT JOIN propietarios pr ON pr.id = c.propietario_id
      WHERE c.proveedor_id = ? ORDER BY c.id DESC`, [req.params.id]));
}));

// POST /api/proveedores/:id/calificar -> el residente califica un servicio recibido.
router.post('/:id/calificar', ah(async (req, res) => {
  if (!esResidente(req)) return res.status(403).json({ error: 'Solo los propietarios e inquilinos califican los servicios.' });
  const p = await db.get("SELECT * FROM proveedores_servicio WHERE id = ? AND estado <> 'suspendido'", [req.params.id]);
  if (!p) return res.status(404).json({ error: 'Proveedor no encontrado.' });
  const b = req.body || {};
  const c = {
    general: estrella(b.general), puntualidad: estrella(b.puntualidad), calidad: estrella(b.calidad),
    precio: estrella(b.precio), limpieza: estrella(b.limpieza),
    recomendaria: b.recomendaria === true || b.recomendaria === 1 ? 1 : b.recomendaria === false || b.recomendaria === 0 ? 0 : null,
    comentario: String(b.comentario || '').trim().slice(0, 1000) || null,
    servicio: CATEGORIAS.includes(b.servicio) ? b.servicio : null,
    fecha_servicio: /^\d{4}-\d{2}-\d{2}$/.test(b.fecha_servicio || '') ? b.fecha_servicio : null,
  };
  if (!c.general) return res.status(400).json({ error: 'Elige la calificación general (de 1 a 5 estrellas).' });
  if (c.general <= 2 && !c.comentario) return res.status(400).json({ error: 'Cuéntanos brevemente qué pasó: nos ayuda a mejorar el servicio.' });
  // Una calificación por proveedor cada 12 horas (evita duplicados por doble toque).
  const reciente = await db.get('SELECT creado_en FROM calificaciones_servicio WHERE proveedor_id = ? AND usuario_id = ? ORDER BY id DESC LIMIT 1', [p.id, req.usuario.id]);
  if (reciente) {
    const t = reciente.creado_en instanceof Date ? reciente.creado_en.getTime() : Date.parse(String(reciente.creado_en).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(reciente.creado_en)) ? '' : 'Z'));
    if (Number.isFinite(t) && Date.now() - t < 12 * 3600 * 1000) return res.status(400).json({ error: 'Ya calificaste a este proveedor hoy. ¡Gracias!' });
  }
  const info = await db.run(
    `INSERT INTO calificaciones_servicio (proveedor_id, usuario_id, propietario_id, fecha_servicio, servicio, puntualidad, calidad, precio, limpieza, general, recomendaria, comentario)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [p.id, req.usuario.id, req.usuario.propietario_id || null, c.fecha_servicio, c.servicio, c.puntualidad, c.calidad, c.precio, c.limpieza, c.general, c.recomendaria, c.comentario]
  );
  // Alertas de calidad para la oficina, la Directiva y la Presidencia.
  const est = (await estadisticas())[p.id];
  const destinos = await db.all("SELECT id FROM usuarios WHERE activo = 1 AND rol IN ('admin', 'administracion', 'presidente', 'directiva')");
  if (c.general <= 2) {
    for (const u of destinos) {
      avisar(u.id, {
        tipo: 'calidad', clave: `calif:${info.lastID}`, enlace: '/proveedores',
        titulo: `Calificación baja: ${p.nombre} (${c.general}★)`,
        mensaje: c.comentario ? `«${c.comentario.slice(0, 140)}»` : 'Un residente calificó mal el servicio.',
      }).catch(() => {});
    }
  }
  if (est && est.total >= 3 && est.promedio < 3) {
    for (const u of destinos) {
      avisar(u.id, {
        tipo: 'calidad', clave: `prom-bajo:${p.id}:${est.total}`, enlace: '/proveedores',
        titulo: `Promedio bajo: ${p.nombre} (${est.promedio}★ en ${est.total} calificaciones)`,
        mensaje: 'Conviene revisar la calidad de este proveedor.',
      }).catch(() => {});
    }
  }
  res.status(201).json({ ok: true, stats: est });
}));

// ===== Administración del directorio (oficina) =====
router.post('/', ah(async (req, res) => {
  if (!esOficina(req)) return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const info = await db.run(
    `INSERT INTO proveedores_servicio (nombre, contacto, telefono, whatsapp, categorias, descripcion, horario, estado, recomendado_por, notas_internas)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [d.nombre, d.contacto, d.telefono, d.whatsapp, d.categorias, d.descripcion, d.horario, d.estado, d.recomendado_por, d.notas_internas]
  );
  res.status(201).json(await db.get('SELECT * FROM proveedores_servicio WHERE id = ?', [info.lastID]));
}));

router.put('/:id', ah(async (req, res) => {
  if (!esOficina(req)) return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  const { d, error } = datos(req.body);
  if (error) return res.status(400).json({ error });
  const info = await db.run(
    `UPDATE proveedores_servicio SET nombre = ?, contacto = ?, telefono = ?, whatsapp = ?, categorias = ?, descripcion = ?, horario = ?,
       estado = ?, recomendado_por = ?, notas_internas = ? WHERE id = ?`,
    [d.nombre, d.contacto, d.telefono, d.whatsapp, d.categorias, d.descripcion, d.horario, d.estado, d.recomendado_por, d.notas_internas, req.params.id]
  );
  if (!info.changes) return res.status(404).json({ error: 'Proveedor no encontrado.' });
  res.json(await db.get('SELECT * FROM proveedores_servicio WHERE id = ?', [req.params.id]));
}));

router.delete('/:id', ah(async (req, res) => {
  if (!esOficina(req)) return res.status(403).json({ error: 'No tienes permiso para esta acción' });
  const n = await db.get('SELECT COUNT(*) AS n FROM calificaciones_servicio WHERE proveedor_id = ?', [req.params.id]);
  if (Number(n?.n) > 0) return res.status(400).json({ error: 'Este proveedor ya tiene calificaciones: mejor márcalo como «Suspendido» para conservar el historial.' });
  await db.run('DELETE FROM proveedores_servicio WHERE id = ?', [req.params.id]);
  res.json({ ok: true });
}));

export default router;
