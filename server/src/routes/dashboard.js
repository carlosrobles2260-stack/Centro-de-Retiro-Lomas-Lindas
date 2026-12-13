import { Router } from 'express';
import db, { hoyRD } from '../db.js';
import { ah } from '../async.js';
import { veFinanzas, puede } from '../permisos.js';
import { calcularNomina } from './nomina.js';
import { personasEntraronHoy } from '../esperados.js';
import { consultas, RESPONDEN_DENUNCIAS } from '../contadores.js';

const router = Router();

// GET /api/dashboard  (métricas generales para la pantalla principal)
router.get('/', ah(async (req, res) => {
  const hoy = hoyRD();
  const mes = hoy.slice(0, 7); // YYYY-MM

  // Las mismas consultas que usan los recuadros del Inicio (contadores.js).
  const [visitasHoy, visitasDentro, visitasPendientes, incidentesAbiertos, denunciasPorResponder, rondasHoy,
    propietarios, empleados, porCobrar, ingresosMes, gastosMes] = await Promise.all([
    // Visitas de hoy: personas que entraron hoy, por las dos vías (registro de
    // la garita y Portón con QR), con sus acompañantes; nadie se cuenta dos veces.
    personasEntraronHoy(hoy),
    // Personas dentro ahora (Portón + garita, con acompañantes y empleados).
    puede(req.usuario?.rol, 'visitas', 'leer') ? consultas.visitasDentro() : 0,
    // Invitados esperados hoy que aún no han entrado, con acompañantes (ver esperados.js).
    consultas.visitasPendientes(hoy),
    consultas.incidentesAbiertos(),
    consultas.denunciasPorResponder(),
    consultas.rondasHoy(hoy),
    consultas.propietarios(),
    consultas.empleados(),
    consultas.porCobrar(),
    consultas.ingresosMes(mes),
    consultas.gastosMes(mes),
  ]);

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
      denunciasPorResponder: RESPONDEN_DENUNCIAS.includes(req.usuario?.rol) ? num(denunciasPorResponder) : null,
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
