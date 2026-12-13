// Borrador de las calles del residencial: 76 tramos (unos 11,3 km) sacados del
// recorrido GPS de la moto patrulla Yamaha 1 (Systrack, 1 al 30 de noviembre
// de 2026: 54 976 posiciones), recortados al perímetro del residencial. Los
// recorridos de la Yamaha 2 y de la Honda del supervisor no agregaban calles.
// Salen sin nombre: se los ponen el supervisor o la oficina en «🛣️ Calles».
// Una sola vez (marca): no vuelve a cargar los tramos que se borren ni toca
// los nombres ya puestos.
// Uso: docker compose exec -T server node src/seed-calles-borrador.js
import { readFileSync } from 'node:fs';
import db from './db.js';

const MARCA = 'calles_borrador_gps_2026_11';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• borrador de calles ya cargado antes. No se hace nada.');
  process.exit(0);
}
const TRAMOS = JSON.parse(readFileSync(new URL('./seed-calles-borrador.json', import.meta.url), 'utf8'));

const hay = await db.get('SELECT COUNT(*) AS n FROM calles_tramos');
if (Number(hay?.n) > 0) {
  console.log('• ya hay calles cargadas. No se cambia nada.');
} else {
  for (const t of TRAMOS) {
    await db.run("INSERT INTO calles_tramos (nombre, puntos, largo_m, origen) VALUES (NULL, ?, ?, 'gps')", [JSON.stringify(t.puntos), t.largo_m]);
  }
  console.log(`✓ borrador de calles cargado (${TRAMOS.length} tramos, sin nombre)`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
