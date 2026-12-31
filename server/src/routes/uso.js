// Informe «Uso de la plataforma»: quién entró, cuántas veces y cuánto tiempo.
// Solo lo ve el administrador (decidido por Carlos el 13-dic-2026).
import { Router } from 'express';
import db from '../db.js';

const router = Router();
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const DIRECTIVA = ['presidente', 'directiva'];
const RESIDENTES = ['propietario', 'inquilino'];

// Las fechas del filtro son días de República Dominicana (UTC-4).
const inicioDia = (f) => `${f}T04:00:00.000Z`;
const masUnDia = (f) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
function rango(q) {
  const desde = FECHA.test(q.desde || '') ? q.desde : null;
  const hasta = FECHA.test(q.hasta || '') ? q.hasta : null;
  return {
    desde, hasta,
    a: desde ? inicioDia(desde) : '0000',
    b: hasta ? inicioDia(masUnDia(hasta)) : '9999',
  };
}
export const grupoDe = (u) => (Number(u.miembro_directiva) === 1 || DIRECTIVA.includes(u.rol) ? 'directiva'
  : RESIDENTES.includes(u.rol) ? 'propietario' : 'personal');

// GET /api/uso?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
router.get('/', ah(async (req, res) => {
  const r = rango(req.query);
  const usuarios = await db.all('SELECT id, nombre, alias, rol, miembro_directiva, cargo_directiva FROM usuarios WHERE activo = 1');
  const totales = await db.all(
    'SELECT usuario_id, COUNT(*) AS entradas, SUM(segundos) AS segundos, MAX(inicio) AS ultima FROM ingresos_usuario WHERE inicio >= ? AND inicio < ? GROUP BY usuario_id',
    [r.a, r.b]
  );
  const porUsuario = new Map(totales.map((t) => [Number(t.usuario_id), t]));
  const registroDesde = (await db.get('SELECT MIN(inicio) AS primero FROM ingresos_usuario'))?.primero || null;
  res.json({
    desde: r.desde, hasta: r.hasta, registro_desde: registroDesde,
    personas: usuarios.map((u) => {
      const t = porUsuario.get(Number(u.id));
      return {
        id: u.id, nombre: u.alias ? `${u.nombre} (${u.alias})` : u.nombre, rol: u.rol, cargo: u.cargo_directiva || null, grupo: grupoDe(u),
        entradas: Number(t?.entradas || 0), segundos: Number(t?.segundos || 0), ultima: t?.ultima || null,
      };
    }),
  });
}));

// GET /api/uso/:id?desde&hasta — cada entrada de una persona.
router.get('/:id', ah(async (req, res) => {
  const u = await db.get('SELECT id, nombre, alias, rol, miembro_directiva, cargo_directiva FROM usuarios WHERE id = ?', [req.params.id]);
  if (!u) return res.status(404).json({ error: 'No se encontró a esa persona. Vuelve a la lista y tócala otra vez.' });
  const r = rango(req.query);
  const entradas = await db.all(
    'SELECT inicio, fin, segundos FROM ingresos_usuario WHERE usuario_id = ? AND inicio >= ? AND inicio < ? ORDER BY id DESC LIMIT 300',
    [u.id, r.a, r.b]
  );
  res.json({ id: u.id, nombre: u.alias ? `${u.nombre} (${u.alias})` : u.nombre, grupo: grupoDe(u), cargo: u.cargo_directiva || null, entradas });
}));

export default router;
