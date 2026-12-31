// Fija el circuito de Edesur de Lomas Lindas en CSAT101D (rama del CSAT101
// que alimenta Lomas Lindas y Los Cocos de Pedro Brand). Una sola vez (marca),
// para no pisar un cambio posterior de la oficina.
// Uso: docker compose exec -T server node src/seed-energia-circuito.js
import db from './db.js';

const MARCA = 'energia_circuito_csat101d';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• circuito ya fijado antes. No se hace nada.');
  process.exit(0);
}
const existe = await db.get("SELECT clave FROM configuracion WHERE clave = 'energia_circuito'");
if (existe) await db.run("UPDATE configuracion SET valor = 'CSAT101D' WHERE clave = 'energia_circuito'");
else await db.run("INSERT INTO configuracion (clave, valor) VALUES ('energia_circuito', 'CSAT101D')");
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
console.log('✓ circuito de energía: CSAT101D');
process.exit(0);
