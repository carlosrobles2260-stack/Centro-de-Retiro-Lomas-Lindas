// Perímetro del residencial: polígono dibujado en el mapa (Rondas → «Perímetro
// del residencial»). Las rondas del personal de seguridad solo se registran con
// la ubicación del celular dentro de este perímetro.
import db from './db.js';

const CLAVE = 'perimetro_residencial';
export const PRECISION_MAXIMA_M = 100; // con más error que esto se pide repetir
const TOLERANCIA_MAX_M = 30;           // margen en el borde por el error del GPS

export async function leerPerimetro() {
  const f = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [CLAVE]);
  try {
    const p = JSON.parse(f?.valor || '[]');
    return Array.isArray(p) && p.length >= 3 ? p : [];
  } catch { return []; }
}

export async function guardarPerimetro(puntos) {
  const valor = JSON.stringify(puntos);
  const existe = await db.get('SELECT clave FROM configuracion WHERE clave = ?', [CLAVE]);
  if (existe) await db.run('UPDATE configuracion SET valor = ? WHERE clave = ?', [valor, CLAVE]);
  else await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [CLAVE, valor]);
}

// Valida y limpia una lista de puntos [[lat, lng], ...].
export function limpiarPuntos(puntos) {
  if (!Array.isArray(puntos)) return null;
  const r = [];
  for (const p of puntos) {
    const lat = Number(p?.[0]); const lng = Number(p?.[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    r.push([Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6]);
  }
  return r;
}

// Proyección local en metros alrededor del punto (suficiente para un residencial).
function aMetros(lat0, lng0) {
  const kLat = 111320;
  const kLng = 111320 * Math.cos((lat0 * Math.PI) / 180);
  return ([lat, lng]) => [(lng - lng0) * kLng, (lat - lat0) * kLat];
}

function distanciaASegmento([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax; const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// → { dentro, distancia_m } (distancia al borde más cercano; 0 si está dentro)
export function ubicarEnPerimetro(perimetro, lat, lng) {
  const m = aMetros(lat, lng);
  const pol = perimetro.map(m);
  const p = [0, 0];
  let dentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i]; const [xj, yj] = pol[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  let borde = Infinity;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) borde = Math.min(borde, distanciaASegmento(p, pol[j], pol[i]));
  return { dentro, distancia_m: dentro ? 0 : Math.round(borde) };
}

// Denuncias e incidentes: lo que pasa tiene que estar dentro de Lomas Lindas.
// Margen en el borde por el error del GPS: entre 30 y 100 m según la precisión.
export const toleranciaIncidente = (precision) => Math.min(100, Math.max(TOLERANCIA_MAX_M, precision ?? TOLERANCIA_MAX_M));
export const textoDistancia = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km` : `${m} m`);

// → null si está dentro (o aún no hay perímetro dibujado); si está fuera, los
// metros que hay hasta el límite del residencial.
export function distanciaFuera(perimetro, gps) {
  if (!gps || perimetro.length < 3) return null;
  const r = ubicarEnPerimetro(perimetro, gps.lat, gps.lng);
  return !r.dentro && r.distancia_m > toleranciaIncidente(gps.precision) ? r.distancia_m : null;
}

// Revisa la ubicación de una ronda. → { ok, error?, ubicacion? }
export async function revisarUbicacionRonda(u) {
  const lat = Number(u?.lat); const lng = Number(u?.lng);
  const precision = u?.precision == null ? null : Number(u.precision);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: 'Falta su ubicación. Toque «📍 Adjuntar mi ubicación» y permita el acceso a la ubicación.' };
  }
  if (precision != null && precision > PRECISION_MAXIMA_M) {
    return { ok: false, error: `La ubicación es poco precisa (±${Math.round(precision)} m). Salga al aire libre, active el GPS y toque «Actualizar».` };
  }
  const ubicacion = { lat, lng, precision_m: precision };
  const perimetro = await leerPerimetro();
  if (!perimetro.length) return { ok: true, ubicacion }; // aún no se ha dibujado: se guarda sin validar
  const r = ubicarEnPerimetro(perimetro, lat, lng);
  const tolerancia = Math.min(TOLERANCIA_MAX_M, precision ?? TOLERANCIA_MAX_M);
  if (!r.dentro && r.distancia_m > tolerancia) {
    return { ok: false, error: `Está fuera del residencial (a unos ${r.distancia_m} m del límite). La ronda solo se registra dentro del residencial.` };
  }
  return { ok: true, ubicacion };
}
