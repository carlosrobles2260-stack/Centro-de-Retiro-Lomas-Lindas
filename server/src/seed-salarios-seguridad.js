// Salario mensual bruto del personal de seguridad, según la nómina de la
// quincena 30-nov-2026 (neto 7,997.65 = 8,500 brutos menos AFP y SFS) y lo
// confirmado por Carlos el 2-dic-2026: RD$17,000 la patrulla y los jefes de
// garita; RD$21,000 el supervisor (Wilson). Una sola vez (marca): luego la
// oficina los ajusta en Personal → Empleados.
// Uso: docker compose exec -T server node src/seed-salarios-seguridad.js
import db from './db.js';

const MARCA = 'salarios_seguridad_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• salarios del personal de seguridad ya cargados antes. No se hace nada.');
  process.exit(0);
}
const SALARIOS = [
  ['Francisco Victorino Marte', 21000],
  ['Teodoro de los Santos', 17000], ['Bruno Mejía de los Santos', 17000], ['Frandivel Silva Victorino', 17000],
  ['Fernando Lorenzo Jiménez', 17000], ['Elisandro Reynoso de Jesús', 17000], ['Jhoseth Acevedo Saviñón', 17000],
  ['Jhon Manuel Toledo Florentino', 17000], ['Fernando Reynoso Santos', 17000], ['Porfirio de Jesús Reynoso', 17000],
];
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const empleados = await db.all('SELECT id, nombre FROM empleados');
for (const [nombre, salario] of SALARIOS) {
  const e = empleados.find((x) => norm(x.nombre) === norm(nombre));
  if (!e) { console.log(`⚠ no se encontró la ficha de ${nombre}`); continue; }
  await db.run('UPDATE empleados SET salario = ? WHERE id = ?', [salario, e.id]);
  console.log(`✓ ${nombre}: RD$${salario.toLocaleString('es-DO')}`);
}
await db.run('INSERT INTO configuracion (clave, valor) VALUES (?, ?)', [MARCA, new Date().toISOString()]);
process.exit(0);
