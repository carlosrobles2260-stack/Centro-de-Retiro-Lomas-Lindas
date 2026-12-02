import { Router } from 'express';
import { crearCrud } from '../crud.js';
import { SQL } from '../db.js';

const router = Router();

crearCrud(router, {
  tabla: 'rondas',
  campos: ['empleado_id', 'fecha_hora', 'punto_control', 'estado', 'observaciones'],
  orden: 'fecha_hora DESC',
  // Quién la anotó: siempre el usuario de la sesión (no se toma del formulario).
  alCrear: (datos, req) => { datos.registrado_por = req.usuario?.id ?? null; },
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
