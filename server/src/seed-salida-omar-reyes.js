// Salida de Omar Reyes, invitado de Carlos (carnet 265), que seguía «dentro»
// desde su visita del 5-dic-2026: se fue sin escanear la salida. Carlos pidió
// corregirlo (12-dic-2026).
//   - Busca invitados de la ficha del carnet 265 cuyo nombre empiece por
//     «Omar Reyes» y que sigan dentro (Portón o garita) por una entrada de
//     antes de hoy.
//   - Solo actúa si hay exactamente uno: registra su salida (y la de sus
//     acompañantes) sin abrir la barrera, igual que el botón «Marcar salida».
// Sin notificaciones. Una sola vez (marca; solo se guarda si lo corrigió o si
// ya no estaba dentro).
// Uso: docker compose exec -T server node src/seed-salida-omar-reyes.js
import db, { hoyRD } from './db.js';
import { estaDentro, registrarSalidaManual } from './acceso.js';
import { diaRDde } from './acompanantes.js';

const MARCA = 'salida_omar_reyes_2026_12_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• La salida de Omar Reyes ya se corrigió antes. No se hace nada.');
  process.exit(0);
}
const marcar = (detalle) => db.run(
  'INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, JSON.stringify({ fecha: new Date().toISOString(), ...detalle }), MARCA]);

const ficha = await db.get("SELECT id FROM propietarios WHERE carnet = '265'");
if (!ficha) { console.log('⚠ No se encontró la ficha del carnet 265. No se hace nada.'); process.exit(0); }

const candidatos = await db.all(
  "SELECT id, nombre FROM visitantes WHERE propietario_id = ? AND LOWER(nombre) LIKE 'omar reyes%'",
  [ficha.id]
);
const hoy = hoyRD();
const dentro = [];
for (const v of candidatos) {
  const porton = await estaDentro('visitante', v.id);
  const ultima = porton
    ? await db.get("SELECT fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' ORDER BY id DESC LIMIT 1", [v.id])
    : null;
  const garita = await db.get("SELECT COALESCE(fecha_entrada, creado_en) AS fecha FROM visitas WHERE visitante_id = ? AND estado = 'dentro' ORDER BY id DESC LIMIT 1", [v.id]);
  const fecha = ultima?.fecha || garita?.fecha;
  if (fecha && diaRDde(fecha) < hoy) dentro.push({ ...v, desde: diaRDde(fecha) });
}

if (!candidatos.length) {
  console.log('⚠ No hay invitados «Omar Reyes» en la ficha del carnet 265. No se hace nada.');
} else if (!dentro.length) {
  console.log('• Omar Reyes ya no figura dentro. Nada que corregir.');
  await marcar({ resultado: 'ya_no_estaba_dentro' });
} else if (dentro.length > 1) {
  console.log(`⚠ Hay ${dentro.length} invitados «Omar Reyes» dentro; no se toca ninguno (que la oficina use «Marcar salida»).`);
} else {
  const r = await registrarSalidaManual(dentro[0].id, null);
  console.log(`✓ Salida registrada: ${dentro[0].nombre} (dentro desde el ${dentro[0].desde})${r?.acompanantes ? ` con ${r.acompanantes} acompañante(s)` : ''}.`);
  await marcar({ visitante_id: dentro[0].id, desde: dentro[0].desde, ...r });
}
process.exit(0);
