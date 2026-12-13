// Números en vivo del Inicio y del «Resumen en números». Cada consulta está
// una sola vez aquí; el Inicio pide solo las de sus recuadros visibles.
import db, { SQL, hoyRD } from './db.js';
import { puede } from './permisos.js';
import { personasDentro } from './presencia.js';
import { invitadosEsperadosHoy } from './esperados.js';
import { porClaveDe, puedeVerModulo, esResidente } from './modulosInicio.js';
import { datosCuenta } from './cuenta.js';
import { temasOcultos, sqlSinTemas } from './temas.js';

const num = (x) => Number(x) || 0;
const cuenta = async (sql, params = []) => num((await db.get(sql, params))?.n);
const suma = async (sql, params = []) => num((await db.get(sql, params))?.total);

export const consultas = {
  visitasDentro: async () => num((await personasDentro()).total),
  visitasPendientes: async (hoy) => num((await invitadosEsperadosHoy({ hoy, detalle: false })).total),
  incidentesAbiertos: () => cuenta("SELECT COUNT(*) AS n FROM incidentes WHERE estado != 'cerrado'"),
  denunciasPorResponder: () => cuenta("SELECT COUNT(*) AS n FROM incidentes WHERE origen = 'residente' AND (respuesta IS NULL OR respuesta = '') AND estado <> 'cerrado'"),
  rondasHoy: (hoy) => cuenta(`SELECT COUNT(*) AS n FROM rondas WHERE ${SQL.diaRD('fecha_hora')} = ?`, [hoy]),
  propietarios: () => cuenta('SELECT COUNT(*) AS n FROM propietarios WHERE activo = 1'),
  empleados: () => cuenta('SELECT COUNT(*) AS n FROM empleados WHERE activo = 1'),
  porCobrar: () => suma("SELECT COALESCE(SUM(monto), 0) AS total FROM facturas WHERE estado IN ('pendiente','vencida')"),
  ingresosMes: (mes) => suma(`SELECT COALESCE(SUM(monto), 0) AS total FROM pagos WHERE ${SQL.anioMes('fecha')} = ?`, [mes]),
  gastosMes: (mes) => suma(`SELECT COALESCE(SUM(monto), 0) AS total FROM gastos WHERE ${SQL.anioMes('fecha')} = ?`, [mes]),
};

// Quién responde las denuncias de los residentes (ve el círculo rojo).
export const RESPONDEN_DENUNCIAS = ['admin', 'administracion', 'supervisor', 'jefe_garita'];

const dinero = (n) => new Intl.NumberFormat('es-DO', { style: 'currency', currency: 'DOP' }).format(num(n));
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Texto de cada recuadro: { sub, num?, numTxt?, alerta? }
const CALCULOS = {
  async visitas(rol, hoy) {
    if (!puede(rol, 'visitas', 'leer')) return null;
    const [dentro, pend] = await Promise.all([consultas.visitasDentro(), consultas.visitasPendientes(hoy)]);
    return { sub: `${dentro} dentro · ${pend} sin llegar` };
  },
  control_acceso(rol, hoy) { return CALCULOS.visitas(rol, hoy); },
  async incidentes(rol) {
    const abiertos = await consultas.incidentesAbiertos();
    const r = { sub: plural(abiertos, 'abierto', 'abiertos') };
    if (RESPONDEN_DENUNCIAS.includes(rol)) {
      const d = await consultas.denunciasPorResponder();
      if (d > 0) Object.assign(r, { num: d, numTxt: plural(d, 'denuncia por responder', 'denuncias por responder') });
    }
    return r;
  },
  async rondas(rol, hoy) { return { sub: `${await consultas.rondasHoy(hoy)} hoy` }; },
  async propietarios() { return { sub: plural(await consultas.propietarios(), 'activo', 'activos') }; },
  async empleados() { return { sub: plural(await consultas.empleados(), 'activo', 'activos') }; },
  async cuentas_por_cobrar() {
    const p = await consultas.porCobrar();
    return { sub: `Por cobrar: ${dinero(p)}`, alerta: p > 0 };
  },
  async panel_financiero(rol, hoy) {
    const mes = hoy.slice(0, 7);
    const [i, g] = await Promise.all([consultas.ingresosMes(mes), consultas.gastosMes(mes)]);
    return { sub: `Balance del mes: ${dinero(i - g)}`, alerta: i - g < 0 };
  },
};

// Portal de residentes: su saldo, los avisos vigentes y la próxima actividad
// (sin los temas de religión o política que haya desactivado en su perfil).
const diaCorto = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-DO', { day: 'numeric', month: 'short' }).replace('.', '');
const CALCULOS_RESIDENTE = {
  async cuenta(usuario) {
    if (!usuario.propietario_id) return null;
    const saldo = num((await datosCuenta(usuario.propietario_id)).saldo);
    return saldo > 0 ? { sub: `Pendiente: ${dinero(saldo)}`, alerta: true } : { sub: 'Al día ✓' };
  },
  async 'avisos-seguridad'(usuario, hoy) {
    const f = sqlSinTemas('a', await temasOcultos(usuario));
    const n = await cuenta(`SELECT COUNT(*) AS n FROM avisos_seguridad a WHERE a.activo = 1 AND (a.vigente_hasta IS NULL OR a.vigente_hasta >= ?)${f.sql}`, [hoy, ...f.params]);
    return n ? { sub: 'Toca para leerlos', num: n, numTxt: plural(n, 'aviso vigente', 'avisos vigentes') } : { sub: 'Sin avisos nuevos' };
  },
  async agenda(usuario, hoy) {
    const f = sqlSinTemas('a', await temasOcultos(usuario));
    const p = await db.get(`SELECT a.fecha FROM actividades_programadas a WHERE a.fecha >= ? AND a.cancelada = 0${f.sql} ORDER BY a.fecha, a.hora LIMIT 1`, [hoy, ...f.params]);
    return p?.fecha ? { sub: `Próxima: ${diaCorto(String(p.fecha).slice(0, 10))}` } : null;
  },
};

// Contadores de las claves pedidas: solo las que la persona puede ver y que
// tienen número. Lo que falle se omite (el recuadro sale sin número, no se rompe).
export async function contadoresDe(usuario, claves) {
  const hoy = hoyRD();
  const rol = usuario?.rol;
  const POR_CLAVE = porClaveDe(rol);
  const calculos = esResidente(rol) ? CALCULOS_RESIDENTE : CALCULOS;
  const pedidas = [...new Set(claves)].filter((c) => POR_CLAVE.get(c)?.contador && calculos[c] && puedeVerModulo(rol, POR_CLAVE.get(c)));
  const pares = await Promise.all(pedidas.map(async (c) => {
    try {
      return [c, esResidente(rol) ? await calculos[c](usuario, hoy) : await calculos[c](rol, hoy)];
    } catch { return [c, null]; }
  }));
  return Object.fromEntries(pares.filter(([, v]) => v));
}
