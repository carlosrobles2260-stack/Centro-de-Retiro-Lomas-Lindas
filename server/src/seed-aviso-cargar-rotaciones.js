// Aviso (campanita y celular) al supervisor de seguridad para que cargue en
// Turnos → Rotaciones el patrón de cada persona de su equipo. Carlos decidió
// el 2-dic-2026 que las cargue Wilson desde la app. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-aviso-cargar-rotaciones.js
import db from './db.js';
import { avisar } from './alertas.js';

const MARCA = 'aviso_cargar_rotaciones_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• aviso de cargar rotaciones ya enviado antes. No se hace nada.');
  process.exit(0);
}
const faltan = (await db.get(
  `SELECT COUNT(*) AS n FROM empleados e WHERE e.activo = 1 AND e.departamento = 'seguridad'
     AND NOT EXISTS (SELECT 1 FROM rotaciones_turno r WHERE r.empleado_id = e.id AND r.activo = 1)`
)).n;
const sups = await db.all("SELECT id, nombre FROM usuarios WHERE rol = 'supervisor' AND activo = 1");
for (const u of sups) {
  const ok = await avisar(u.id, {
    tipo: 'turnos', clave: MARCA, enlace: '/turnos?vista=rotaciones',
    titulo: '🔁 Carga las rotaciones de tu equipo',
    mensaje: `Faltan ${faltan} personas por cargar. En Turnos → Rotaciones toca a cada una, marca sus días de día, noche y libre, y guarda: sus turnos se crean solos.`,
  });
  console.log(`${ok ? '✓' : '•'} aviso a ${u.nombre}`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
