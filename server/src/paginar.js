import db from './db.js';
import { filtrarFilas, paginarEnMemoria, palabrasDe } from './buscar.js';

/**
 * Responde una lista con paginación opcional.
 * - Sin ?pagina: devuelve el arreglo completo (compatibilidad con selects, exportaciones, etc.).
 * - Con ?pagina: devuelve { datos, total, pagina, limite, paginas }.
 *
 * baseSql debe ser un SELECT sin punto y coma final; se envuelve en subconsulta
 * para contar y aplicar LIMIT/OFFSET (sirve con joins y ORDER BY internos).
 */
// `transformar` (opcional): ajusta las filas antes de responder (p. ej. para
// ocultar datos según el rol).
export async function responderLista(req, res, baseSql, params = [], transformar = (f) => f) {
  // Con ?buscar: se filtra después de `transformar` (así no se busca en datos
  // que ese rol no puede ver) y antes de dividir en páginas (ver buscar.js).
  if (palabrasDe(req.query.buscar).length) {
    const filas = filtrarFilas(transformar(await db.all(baseSql, params)), req.query.buscar);
    return res.json(req.query.pagina === undefined ? filas : paginarEnMemoria(req, filas));
  }
  if (req.query.pagina === undefined) {
    return res.json(transformar(await db.all(baseSql, params)));
  }
  const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
  const limite = Math.min(100, Math.max(1, parseInt(req.query.limite, 10) || 20));
  const offset = (pagina - 1) * limite;
  const totalRow = await db.get(`SELECT COUNT(*) AS n FROM (${baseSql}) AS sub`, params);
  const total = Number(totalRow?.n || 0);
  const datos = await db.all(`SELECT * FROM (${baseSql}) AS sub LIMIT ? OFFSET ?`, [...params, limite, offset]);
  res.json({ datos: transformar(datos), total, pagina, limite, paginas: Math.max(1, Math.ceil(total / limite)) });
}
