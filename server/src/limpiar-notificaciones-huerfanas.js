// Limpia notificaciones "huérfanas" de propietario: aquellas cuyo propietario
// fue eliminado (propietario_id quedó en NULL) y por eso mostraban la columna
// PROPIETARIO vacía. NO toca las notificaciones de incidentes (asunto con
// "Incidente"), que legítimamente no tienen propietario.
//
// Una sola vez (marca). A futuro ya no hará falta: las notificaciones nuevas
// guardan el nombre del destinatario (nombre_destino) y no quedan vacías.
//
// Uso: docker compose exec -T server node src/limpiar-notificaciones-huerfanas.js
import db from './db.js';

const MARCA = 'limpiar_notif_huerfanas_2026';

const ya = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA]);
if (ya) { console.log('• limpieza de notificaciones ya aplicada antes. No se hace nada.'); process.exit(0); }

const r = await db.run(
  "DELETE FROM notificaciones WHERE propietario_id IS NULL AND (asunto IS NULL OR asunto NOT LIKE '%Incidente%')"
);
console.log('Notificaciones huérfanas eliminadas:', r.changes || 0);

await db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]
);
console.log('Listo.');
process.exit(0);
