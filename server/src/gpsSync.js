// Sincronización por consulta (pull) con la plataforma del proveedor de GPS
// (por ejemplo Systrack+). Consulta periódicamente la API del proveedor, toma la
// última posición de cada unidad y la pasa por la misma lógica de geocercas.
import db from './db.js';
import { procesarPosicion } from './gps.js';

// Lee la configuración de sincronización desde la tabla configuracion.
async function leerConfig() {
  const filas = await db.all(
    "SELECT clave, valor FROM configuracion WHERE clave LIKE 'gps_sync_%'"
  );
  const c = {};
  for (const f of filas) c[f.clave] = f.valor;
  return {
    activo: c.gps_sync_activo === '1',
    url: c.gps_sync_url || '',
    token: c.gps_sync_token || '',
    intervalo: Math.max(15, Number(c.gps_sync_intervalo) || 60),
  };
}

// Toma el primer valor definido entre varios nombres de campo posibles.
function campo(obj, ...nombres) {
  for (const n of nombres) {
    if (obj && obj[n] !== undefined && obj[n] !== null && obj[n] !== '') return obj[n];
  }
  return undefined;
}

// Normaliza la respuesta del proveedor a un arreglo de unidades.
function extraerUnidades(data) {
  if (Array.isArray(data)) return data;
  for (const clave of ['data', 'positions', 'posiciones', 'units', 'unidades', 'items', 'result', 'results', 'devices', 'dispositivos']) {
    if (Array.isArray(data?.[clave])) return data[clave];
  }
  return [];
}

// Encabezado de acceso: «usuario:clave» va como Basic (Traccar, el sistema que
// usa Systrack+); cualquier otro texto va como token (Bearer).
function encabezados(token) {
  const h = { Accept: 'application/json' };
  const t = String(token || '').trim();
  if (t.includes(':')) h.Authorization = 'Basic ' + Buffer.from(t).toString('base64');
  else if (t) h.Authorization = `Bearer ${t}`;
  return h;
}

// Si escriben solo la dirección del servidor (http://IP:8082), se asume
// Traccar y se consulta /api/positions.
export function urlDePosiciones(url) {
  const u = new URL(url);
  if (u.pathname === '' || u.pathname === '/') u.pathname = '/api/positions';
  return u.toString();
}

const esTraccar = (unidades) => unidades.length > 0 && unidades.every((u) => u && u.deviceId !== undefined && u.latitude !== undefined && (u.fixTime || u.deviceTime));

function errorDeRed(e, url) {
  const host = (() => { try { return new URL(url).host; } catch { return url; } })();
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return `Systrack+ (${host}) no respondió a tiempo. Revisa que la dirección sea la correcta y que el servidor esté encendido; el ERP vuelve a intentar solo.`;
  return `No se pudo conectar con ${host}. Revisa la dirección (por ejemplo http://IP-del-servidor:8082) y que el servidor de Systrack+ esté encendido.`;
}

function errorDeRespuesta(status) {
  if (status === 401 || status === 403) return 'Systrack+ rechazó el acceso. Revisa el usuario y la clave: se escriben juntos como usuario:clave (con dos puntos), o pega el token que te dieron.';
  if (status === 404) return 'Esa dirección no tiene la lista de posiciones. Escribe solo la dirección del servidor, por ejemplo http://IP-del-servidor:8082, sin nada al final.';
  return `Systrack+ respondió con un error (${status}). Prueba otra vez en unos minutos; si sigue, avisa a Systrack+.`;
}

async function pedirJson(url, token) {
  const resp = await fetch(url, { headers: encabezados(token), signal: AbortSignal.timeout(15000) });
  if (!resp.ok) { const e = new Error(errorDeRespuesta(resp.status)); e.respuesta = true; throw e; }
  return resp.json();
}

// Vehículo del ERP para una unidad de Traccar: por su IMEI (gps_id) o, si no
// lo tiene escrito, por el mismo nombre (y entonces se le guarda el IMEI).
async function vehiculoDeTraccar(disp) {
  if (!disp) return null;
  if (disp.uniqueId) {
    const v = await db.get('SELECT * FROM vehiculos WHERE gps_id = ?', [String(disp.uniqueId)]);
    if (v) return v;
  }
  const nombre = String(disp.name || '').trim();
  if (!nombre) return null;
  const v = await db.get("SELECT * FROM vehiculos WHERE LOWER(TRIM(nombre)) = LOWER(?) AND (gps_id IS NULL OR gps_id = '')", [nombre]);
  if (v && disp.uniqueId) {
    await db.run('UPDATE vehiculos SET gps_id = ? WHERE id = ?', [String(disp.uniqueId), v.id]);
    v.gps_id = String(disp.uniqueId);
  }
  return v || null;
}

/**
 * Ejecuta una sincronización: consulta la API del proveedor y registra las
 * posiciones de los vehículos conocidos.
 * @returns {object} resumen { ok, consultadas, registradas, repetidas, eventos, sin_vehiculo, error? }
 */
export async function sincronizar() {
  const cfg = await leerConfig();
  if (!cfg.url) return { ok: false, error: 'Falta la dirección de Systrack+. Escríbela arriba (por ejemplo http://IP-del-servidor:8082) y toca «Guardar».' };

  let url;
  try { url = urlDePosiciones(cfg.url); } catch {
    return { ok: false, error: 'La dirección no es válida. Escríbela completa, con http:// al inicio, por ejemplo http://IP-del-servidor:8082.' };
  }

  let data;
  try { data = await pedirJson(url, cfg.token); } catch (e) {
    return { ok: false, error: e.respuesta ? e.message : errorDeRed(e, url) };
  }

  const unidades = extraerUnidades(data);
  let registradas = 0;
  let repetidas = 0;
  const eventos = [];
  const sinVehiculo = [];

  if (esTraccar(unidades)) {
    // Traccar: la posición trae el número interno del aparato; el nombre y el
    // IMEI están en /api/devices.
    let dispositivos = [];
    try { dispositivos = extraerUnidades(await pedirJson(new URL('/api/devices', url).toString(), cfg.token)); } catch (e) {
      return { ok: false, error: e.respuesta ? e.message : errorDeRed(e, url) };
    }
    const porId = new Map(dispositivos.map((d) => [String(d.id), d]));
    for (const u of unidades) {
      const disp = porId.get(String(u.deviceId));
      if (u.valid === false) continue; // el GPS no tenía señal: posición dudosa
      const lat = Number(u.latitude);
      const lng = Number(u.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const vehiculo = await vehiculoDeTraccar(disp);
      if (!vehiculo) { sinVehiculo.push(disp?.name || `aparato ${u.deviceId}`); continue; }
      if (Number(vehiculo.activo) === 0) continue;
      const fecha = Date.parse(u.fixTime || u.deviceTime);
      const info = await procesarPosicion(vehiculo, {
        lat, lng,
        velocidad: Number.isFinite(Number(u.speed)) ? Math.round(Number(u.speed) * 1.852 * 10) / 10 : null, // nudos → km/h
        rumbo: Number.isFinite(Number(u.course)) ? Number(u.course) : null,
        fecha: Number.isFinite(fecha) ? fecha : undefined,
      });
      if (info.repetida) { repetidas += 1; continue; }
      registradas += 1;
      if (info.eventos.length) eventos.push(...info.eventos);
    }
    return { ok: true, formato: 'traccar', consultadas: unidades.length, registradas, repetidas, eventos, sin_vehiculo: sinVehiculo };
  }

  for (const u of unidades) {
    const gpsId = campo(u, 'gps_id', 'imei', 'id', 'device', 'deviceId', 'unit', 'unitId', 'uniqueId', 'placa', 'plate');
    const lat = Number(campo(u, 'lat', 'latitude', 'latitud', 'y'));
    const lng = Number(campo(u, 'lng', 'lon', 'long', 'longitude', 'longitud', 'x'));
    if (gpsId === undefined || Number.isNaN(lat) || Number.isNaN(lng)) continue;
    const vehiculo = await db.get('SELECT * FROM vehiculos WHERE gps_id = ?', [String(gpsId)]);
    if (!vehiculo) { sinVehiculo.push(String(gpsId)); continue; }
    const velocidad = Number(campo(u, 'velocidad', 'speed', 'spd')) || null;
    const rumbo = Number(campo(u, 'rumbo', 'heading', 'course', 'bearing')) || null;
    const info = await procesarPosicion(vehiculo, { lat, lng, velocidad, rumbo });
    registradas += 1;
    if (info.eventos.length) eventos.push(...info.eventos);
  }
  return { ok: true, consultadas: unidades.length, registradas, repetidas, eventos, sin_vehiculo: sinVehiculo };
}

// Resultado de la última consulta (para mostrarlo en el Mapa).
let ultimo = null;
export const ultimaSincronizacion = () => ultimo;
export async function sincronizarYAnotar() {
  let r;
  try { r = await sincronizar(); } catch (e) { r = { ok: false, error: 'Falló la sincronización: ' + e.message }; }
  ultimo = { ...r, en: new Date().toISOString() };
  return r;
}

// ----- Bucle automático según el intervalo configurado -----
let temporizador = null;

export async function iniciarSincronizacionAutomatica() {
  if (temporizador) clearTimeout(temporizador);
  const cfg = await leerConfig();
  const proximo = cfg.intervalo * 1000;
  if (cfg.activo && cfg.url) {
    const r = await sincronizarYAnotar();
    if (!r.ok) console.warn('⚠️  Sincronización GPS:', r.error);
  }
  // Reprograma siempre, releyendo la config en cada ciclo (permite activar/desactivar en caliente).
  temporizador = setTimeout(iniciarSincronizacionAutomatica, proximo);
  if (temporizador.unref) temporizador.unref();
}
