// Desactiva la cuenta compartida de la garita (seguridad@lomaslindas.com):
// desde el 2-dic-2026 cada vigilante tiene su propia cuenta, para que cada
// visita, ronda e incidente quede a nombre de quien lo hizo. Con la
// verificación de cuenta activa en cada consulta, las sesiones abiertas con
// esa cuenta se cierran solas. Una sola vez (marca): si la oficina la
// reactiva luego desde «Usuarios», no se vuelve a desactivar.
// Uso: docker compose exec -T server node src/seed-desactivar-garita-compartida.js
import db from './db.js';

const MARCA = 'garita_compartida_desactivada_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• la cuenta compartida de la garita ya se desactivó antes. No se hace nada.');
  process.exit(0);
}
const info = await db.run("UPDATE usuarios SET activo = 0 WHERE LOWER(email) = 'seguridad@lomaslindas.com'");
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log(info.changes ? '✓ cuenta compartida de la garita desactivada' : '• no existía la cuenta compartida de la garita');
process.exit(0);
