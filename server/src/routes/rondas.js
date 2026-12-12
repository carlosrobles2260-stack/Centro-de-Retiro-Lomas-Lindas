import { Router } from 'express';
import { crearCrud } from '../crud.js';
import db, { SQL } from '../db.js';
import { ah } from '../async.js';
import { leerPerimetro, guardarPerimetro, limpiarPuntos, revisarUbicacionRonda } from '../perimetro.js';

const router = Router();

// El personal de seguridad registra la ronda con la ubicación de su celular, y
// solo dentro del perímetro del residencial. La oficina (que puede pasar rondas
// en papel) no necesita ubicación; si la envía, también se valida y se guarda.
const CON_UBICACION = ['seguridad', 'supervisor', 'jefe_garita', 'patrullero'];
const DIBUJAN = ['admin', 'administracion', 'supervisor'];

// GET /api/rondas/perimetro -> { puntos: [[lat, lng], ...] }
router.get('/perimetro', ah(async (req, res) => res.json({ puntos: await leerPerimetro() })));

// PUT /api/rondas/perimetro { puntos } (al menos 3 puntos; [] lo borra)
router.put('/perimetro', ah(async (req, res) => {
  if (!DIBUJAN.includes(req.usuario?.rol)) return res.status(403).json({ error: 'Solo la oficina o el supervisor pueden cambiar el perímetro.' });
  const puntos = limpiarPuntos(req.body?.puntos);
  if (!puntos || (puntos.length > 0 && puntos.length < 3)) return res.status(400).json({ error: 'Marque al menos 3 puntos en el mapa.' });
  if (puntos.length > 300) return res.status(400).json({ error: 'Demasiados puntos.' });
  await guardarPerimetro(puntos);
  res.json({ puntos });
}));

// GET /api/rondas/recorridos -> puntos GPS de los vehículos de patrulla de los
// últimos 30 días (muestreados), para trazar el perímetro sobre las calles que
// de verdad se patrullan.
router.get('/recorridos', ah(async (req, res) => {
  if (!DIBUJAN.includes(req.usuario?.rol)) return res.status(403).json({ error: 'No tiene permiso.' });
  const desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 19).replace('T', ' ');
  const filas = await db.all(
    `SELECT p.vehiculo_id, p.lat, p.lng FROM posiciones_gps p JOIN vehiculos v ON v.id = p.vehiculo_id
     WHERE p.fecha_hora >= ? ORDER BY p.vehiculo_id, p.fecha_hora`, [desde]);
  // Una posición cada ~15 m basta para dibujar las calles (y aligera el mapa).
  const vistos = new Set(); const puntos = [];
  for (const f of filas) {
    const k = `${Math.round(f.lat * 7000)}:${Math.round(f.lng * 7000)}`;
    if (vistos.has(k)) continue;
    vistos.add(k); puntos.push([Number(f.lat), Number(f.lng)]);
    if (puntos.length >= 5000) break;
  }
  res.json({ puntos, total: filas.length });
}));

router.post('/', ah(async (req, res, next) => {
  const u = req.body?.ubicacion;
  const hay = u && u.lat != null && u.lng != null;
  if (!hay && !CON_UBICACION.includes(req.usuario?.rol)) return next();
  const r = await revisarUbicacionRonda(u);
  if (!r.ok) return res.status(400).json({ error: r.error, codigo: 'ubicacion_ronda' });
  req.ubicacionRonda = r.ubicacion;
  next();
}));

crearCrud(router, {
  tabla: 'rondas',
  campos: ['empleado_id', 'fecha_hora', 'punto_control', 'estado', 'observaciones'],
  orden: 'fecha_hora DESC',
  // Quién la anotó: siempre el usuario de la sesión (no se toma del formulario).
  alCrear: (datos, req) => {
    datos.registrado_por = req.usuario?.id ?? null;
    if (req.ubicacionRonda) {
      datos.lat = req.ubicacionRonda.lat;
      datos.lng = req.ubicacionRonda.lng;
      datos.precision_m = req.ubicacionRonda.precision_m;
    }
  },
  listSql: (req) => {
    const base = `
      SELECT r.*, ${SQL.conAlias('e')} AS empleado_nombre, ${SQL.conAlias('u')} AS registrado_por_nombre
      FROM rondas r
      LEFT JOIN empleados e ON e.id = r.empleado_id
      LEFT JOIN usuarios u  ON u.id = r.registrado_por
    `;
    if (req.query.fecha) {
      return {
        sql: base + ` WHERE ${SQL.diaRD('r.fecha_hora')} = ? ORDER BY r.fecha_hora DESC`,
        params: [req.query.fecha],
      };
    }
    return { sql: base + ' ORDER BY r.fecha_hora DESC', params: [] };
  },
});

export default router;
