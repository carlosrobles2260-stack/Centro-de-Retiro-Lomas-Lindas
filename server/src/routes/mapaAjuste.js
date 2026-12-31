// Ajuste de la foto satelital (pedido de Carlos, 14-dic-2026). La foto de Esri
// en esta zona está corrida unos metros respecto al GPS (las calles sacadas del
// recorrido de las motos quedan al lado de los caminos de la foto). En vez de
// correr los datos del GPS (calles, casas, motos, perímetro), se corre la FOTO:
// el supervisor o la oficina la mueven con flechas hasta que los caminos queden
// debajo de las líneas, y el ajuste sirve para todos los mapas con foto.
// Se guarda en metros: este_m (+ a la derecha) y norte_m (+ hacia arriba).
import { Router } from 'express';
import db from '../db.js';

const router = Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const CLAVE = 'satelite_ajuste';
export const MAX_M = 200;
const EDITAN = ['admin', 'administracion', 'supervisor'];

export async function leerAjuste() {
  const f = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [CLAVE]);
  try {
    const v = JSON.parse(f?.valor || '{}');
    return { este_m: Number(v.este_m) || 0, norte_m: Number(v.norte_m) || 0, por: v.por || null, en: v.en || null };
  } catch { return { este_m: 0, norte_m: 0, por: null, en: null }; }
}

// GET /api/mapa-ajuste — cualquier usuario con sesión (lo usan todos los mapas).
router.get('/', ah(async (_req, res) => { res.json(await leerAjuste()); }));

// PUT /api/mapa-ajuste  { este_m, norte_m }
router.put('/', ah(async (req, res) => {
  if (!EDITAN.includes(req.usuario?.rol)) {
    return res.status(403).json({ error: 'Solo el supervisor o la oficina pueden ajustar la foto satelital. Pídeselo a ellos.' });
  }
  const este = Number(req.body?.este_m); const norte = Number(req.body?.norte_m);
  if (!Number.isFinite(este) || !Number.isFinite(norte)) {
    return res.status(400).json({ error: 'Usa las flechas para mover la foto y después toca «✓ Guardar».' });
  }
  if (Math.abs(este) > MAX_M || Math.abs(norte) > MAX_M) {
    return res.status(400).json({ error: `La foto no se puede mover más de ${MAX_M} m: así ya no es un desvío de la foto sino otro sitio. Toca «↺ Volver a cero» y muévela de nuevo, poco a poco.` });
  }
  const v = { este_m: Math.round(este * 10) / 10, norte_m: Math.round(norte * 10) / 10, por: req.usuario?.nombre || null, en: new Date().toISOString() };
  const json = JSON.stringify(v);
  const r = await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [json, CLAVE]);
  if (!r.changes) await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [CLAVE, json]);
  res.json({ ok: true, ...v });
}));

export default router;
