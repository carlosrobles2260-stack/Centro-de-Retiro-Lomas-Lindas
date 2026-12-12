import { Router } from 'express';
import db, { SQL, hoyRD } from '../db.js';
import { ah } from '../async.js';
import { veFinanzas, puede } from '../permisos.js';
import { calcularNomina } from './nomina.js';
import { personasDentro } from '../presencia.js';

const router = Router();

// GET /api/dashboard  (métricas generales para la pantalla principal)
router.get('/', ah(async (req, res) => {
  const hoy = hoyRD();
  const mes = hoy.slice(0, 7); // YYYY-MM

  const unico = async (sql, params = []) => (await db.get(sql, params)) || {};

  // Visitas de hoy: personas distintas que entraron hoy, por las dos vías
  // (registro de la garita y Portón con QR); nadie se cuenta dos veces.
  const idsSet = (filas) => new Set(filas.map((r) => Number(r.id)));
  const entraronGarita = idsSet(await db.all(
    `SELECT DISTINCT visitante_id AS id FROM visitas WHERE ${SQL.diaRD('creado_en')} = ?`, [hoy]));
  const entraronPorton = idsSet(await db.all(
    `SELECT DISTINCT sujeto_id AS id FROM accesos
      WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND ${SQL.diaRD('fecha')} = ?`, [hoy]));
  const entraronHoy = new Set([...entraronGarita, ...entraronPorton]);
  const visitasHoy = entraronHoy.size;
  // Personas dentro ahora (Portón + garita, con acompañantes y empleados).
  const visitasDentro = puede(req.usuario?.rol, 'visitas', 'leer') ? (await personasDentro()).total : 0;
  // Invitados esperados hoy: invitaciones de los propietarios para hoy (también
  // las de «Invitar a varios») que todavía no han entrado, contando a sus
  // acompañantes; más las visitas viejas de la garita que siguen «pendientes».
  const invitadosHoy = await db.all(
    `SELECT id, acompanantes FROM visitantes
      WHERE tipo = 'invitado'
        AND (substr(fecha_visita, 1, 10) = ? OR (fecha_visita IS NULL AND ${SQL.diaRD('creado_en')} = ?))`,
    [hoy, hoy]
  );
  const visitasPendientes = invitadosHoy
    .filter((v) => !entraronHoy.has(Number(v.id)))
    .reduce((n, v) => n + 1 + (Number(v.acompanantes) || 0), 0)
    + Number((await unico("SELECT COUNT(*) AS n FROM visitas WHERE estado = 'pendiente'")).n || 0);

  const incidentesAbiertos = (await unico("SELECT COUNT(*) AS n FROM incidentes WHERE estado != 'cerrado'")).n;
  const denunciasPorResponder = (await unico("SELECT COUNT(*) AS n FROM incidentes WHERE origen = 'residente' AND (respuesta IS NULL OR respuesta = '') AND estado <> 'cerrado'")).n;
  const rondasHoy = (await unico(`SELECT COUNT(*) AS n FROM rondas WHERE ${SQL.diaRD('fecha_hora')} = ?`, [hoy])).n;

  const propietarios = (await unico('SELECT COUNT(*) AS n FROM propietarios WHERE activo = 1')).n;
  const empleados = (await unico('SELECT COUNT(*) AS n FROM empleados WHERE activo = 1')).n;

  const porCobrar = (await unico(
    "SELECT COALESCE(SUM(monto), 0) AS total FROM facturas WHERE estado IN ('pendiente','vencida')"
  )).total;
  const ingresosMes = (await unico(
    `SELECT COALESCE(SUM(monto), 0) AS total FROM pagos WHERE ${SQL.anioMes('fecha')} = ?`, [mes]
  )).total;
  const gastosMes = (await unico(
    `SELECT COALESCE(SUM(monto), 0) AS total FROM gastos WHERE ${SQL.anioMes('fecha')} = ?`, [mes]
  )).total;

  const visitasRecientes = await db.all(
    `SELECT vi.id, vi.estado, vi.creado_en, v.nombre AS visitante_nombre, p.nombre AS propietario_nombre
     FROM visitas vi
     LEFT JOIN visitantes v ON v.id = vi.visitante_id
     LEFT JOIN propietarios p ON p.id = vi.propietario_id
     ORDER BY vi.creado_en DESC LIMIT 8`
  );

  const incidentesRecientes = await db.all(
    `SELECT id, tipo, descripcion, gravedad, estado, fecha
    , origen FROM incidentes ORDER BY fecha DESC LIMIT 5`
  );

  // Normaliza números (Postgres puede devolver NUMERIC como texto).
  const num = (x) => Number(x) || 0;

  res.json({
    seguridad: {
      // Los contadores de visitas solo para quien puede ver Visitas (null = no se muestran).
      ...(puede(req.usuario?.rol, 'visitas', 'leer')
        ? { visitasHoy: num(visitasHoy), visitasDentro: num(visitasDentro), visitasPendientes: num(visitasPendientes) }
        : { visitasHoy: null, visitasDentro: null, visitasPendientes: null }),
      incidentesAbiertos: num(incidentesAbiertos),
      // Solo para quien responde a los residentes.
      denunciasPorResponder: ['admin', 'administracion', 'supervisor', 'jefe_garita'].includes(req.usuario?.rol) ? num(denunciasPorResponder) : null,
      rondasHoy: num(rondasHoy),
    },
    general: { propietarios: num(propietarios), empleados: num(empleados) },
    // Las finanzas solo para quien puede verlas (no para seguridad).
    finanzas: veFinanzas(req.usuario?.rol) ? {
      porCobrar: num(porCobrar), ingresosMes: num(ingresosMes),
      gastosMes: num(gastosMes), balanceMes: num(ingresosMes) - num(gastosMes),
    } : null,
    // Cada lista solo para quien puede ver ese módulo (null = no se muestra).
    visitasRecientes: puede(req.usuario?.rol, 'visitas', 'leer') ? visitasRecientes : null,
    incidentesRecientes: puede(req.usuario?.rol, 'incidentes', 'leer') ? incidentesRecientes : null,
  });
}));

// GET /api/dashboard/costo-nomina?periodicidad=mensual
// Solo los TOTALES de la nómina (para el Panel financiero): cantidad de
// empleados, bruto, aportes patronales y costo total. Sin nombres ni salarios,
// para roles que ven finanzas pero no la nómina detallada (p. ej. la Directiva).
router.get('/costo-nomina', ah(async (req, res) => {
  if (!veFinanzas(req.usuario?.rol)) return res.status(403).json({ error: 'No tienes permiso para ver las finanzas' });
  const n = await calcularNomina(req.query.periodicidad || 'mensual');
  res.json({
    periodicidad: n.periodicidad,
    empleados: n.empleados.length,
    bruto: n.totales.bruto,
    aporte_patronal: n.totales.aporte_patronal,
    costo_total: n.totales.costo_total,
  });
}));

export default router;
