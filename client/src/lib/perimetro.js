// ¿Está un punto dentro del perímetro del residencial? (misma cuenta que el
// servidor en server/src/perimetro.js; el servidor es quien decide).
export function ubicarEnPerimetro(perimetro, lat, lng) {
  const kLat = 111320; const kLng = 111320 * Math.cos((lat * Math.PI) / 180);
  const pol = perimetro.map(([a, b]) => [(b - lng) * kLng, (a - lat) * kLat]);
  let dentro = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [xi, yi] = pol[i]; const [xj, yj] = pol[j];
    if ((yi > 0) !== (yj > 0) && 0 < ((xj - xi) * (0 - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  let borde = Infinity;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [ax, ay] = pol[j]; const [bx, by] = pol[i]; const dx = bx - ax; const dy = by - ay;
    const t = dx || dy ? Math.max(0, Math.min(1, (-ax * dx - ay * dy) / (dx * dx + dy * dy))) : 0;
    borde = Math.min(borde, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return { dentro, distancia_m: dentro ? 0 : Math.round(borde) };
}

// Denuncias e incidentes: margen en el borde entre 30 y 100 m según la
// precisión del GPS (igual que el servidor).
export const textoDistancia = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m < 10000 ? 1 : 0).replace('.', ',')} km` : `${m} m`);
export function revisarResidencial(perimetro, v) {
  if (!v || !perimetro || perimetro.length < 3) return null;
  const r = ubicarEnPerimetro(perimetro, v.lat, v.lng);
  const tolerancia = Math.min(100, Math.max(30, v.precision ?? 30));
  return r.dentro || r.distancia_m <= tolerancia
    ? { ok: true, texto: '✅ Dentro de Lomas Lindas.' }
    : { ok: false, distancia_m: r.distancia_m, texto: `⚠️ Esta ubicación está a unos ${textoDistancia(r.distancia_m)} de Lomas Lindas.` };
}
