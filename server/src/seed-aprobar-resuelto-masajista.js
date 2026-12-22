// Directorio de servicios: Carlos autorizó (11-dic-2026) a RESUELTO RT
// (Roberto Tineo) y a la masajista Elizabeth Shepard de Sepúlveda. Si siguen
// «en evaluación», pasan a «aprobado» y los ven todos los propietarios.
// No toca a un proveedor que la oficina haya suspendido. Sin avisos.
// Una sola vez (marca): después la oficina decide.
// Uso: docker compose exec -T server node src/seed-aprobar-resuelto-masajista.js
import db from './db.js';

const MARCA = 'aprobar_resuelto_masajista_2026_12_11';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• RESUELTO RT y la masajista ya se aprobaron antes. No se hace nada.');
  process.exit(0);
}

const NOTA = 'Aprobado por Carlos Robles el 11-dic-2026.';
let faltan = 0;
for (const nombre of ['RESUELTO RT', 'Elizabeth Shepard de Sepúlveda']) {
  const p = await db.get('SELECT id, estado, notas_internas FROM proveedores_servicio WHERE nombre = ?', [nombre]);
  if (!p) { console.log(`• ${nombre} no está en el directorio todavía. Se intentará en el próximo despliegue.`); faltan++; continue; }
  if (p.estado === 'aprobado') { console.log(`• ${nombre} ya estaba aprobado.`); continue; }
  if (p.estado === 'suspendido') { console.log(`• ${nombre} está suspendido por la oficina (no se toca).`); continue; }
  await db.run("UPDATE proveedores_servicio SET estado = 'aprobado', notas_internas = ? WHERE id = ?",
    [p.notas_internas ? `${NOTA} ${p.notas_internas}` : NOTA, p.id]);
  console.log(`✓ aprobado en el directorio: ${nombre}`);
}

if (!faltan) {
  await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
    [MARCA, new Date().toISOString(), MARCA]);
}
process.exit(0);
