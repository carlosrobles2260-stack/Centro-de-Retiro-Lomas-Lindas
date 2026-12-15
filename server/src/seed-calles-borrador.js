// Borrador de las calles del residencial: 76 tramos (unos 11,3 km) sacados del
// recorrido GPS de la moto patrulla Yamaha 1 (Systrack, 1 al 30 de noviembre
// de 2026: 54 976 posiciones), recortados al perímetro del residencial. Los
// recorridos de la Yamaha 2 y de la Honda del supervisor no agregaban calles.
// Salen sin nombre: se los ponen el supervisor o la oficina en «🛣️ Calles».
// Una sola vez (marca): no vuelve a cargar los tramos que se borren ni toca
// los nombres ya puestos. Si la pantalla se abre antes de que corra este
// seed, la propia pantalla carga el borrador (cargarBorrador en routes/calles.js).
// Uso: docker compose exec -T server node src/seed-calles-borrador.js
import { cargarBorrador } from './routes/calles.js';

const r = await cargarBorrador();
console.log(r.cargados ? `✓ borrador de calles cargado (${r.cargados} tramos, sin nombre)` : `• borrador de calles: no se hace nada (${r.motivo}).`);
process.exit(0);
