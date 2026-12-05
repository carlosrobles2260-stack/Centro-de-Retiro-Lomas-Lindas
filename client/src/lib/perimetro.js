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
