// Rotaciones de los tres jefes de garita, según lo que el supervisor (Wilson)
// le explicó a Carlos el 4-dic-2026, y que Carlos pidió crear el 4-dic-2026:
//  - Ciclo de 6 días: 2 días de día (7 a. m. – 6 p. m.), 2 de noche
//    (6 p. m. – 7 a. m.) y 2 libres (D,D,N,N,L,L).
//  - Sábado 5-dic: de día Frandivel (lo cubre Jhon, por vacaciones) y de noche
//    Teodoro; el domingo 6 a las 7 a. m. Bruno releva a Teodoro.
//  De ahí salen los inicios del ciclo (primer día de «día»):
//    Frandivel Silva Victorino   → vie 4-dic-2026
//    Bruno Mejía de los Santos   → dom 6-dic-2026
//    Teodoro de los Santos       → mié 2-dic-2026 (de noche el 4 y el 5; de
//                                  día otra vez el 8 y el 9)
// Con rotación, la app de cada jefe se abre solo en su turno (30 min antes y
// hasta 1 hora después). El supervisor ajusta cualquier día en «Turnos».
// - No crea una rotación si la persona ya tiene una activa.
// - Crea también los turnos desde el viernes 4-dic aunque se ejecute pasada la
//   medianoche: Teodoro está de noche el viernes y no debe quedar sin acceso.
// - El sábado 5-dic de día Frandivel queda cancelado (vacaciones; cubre Jhon).
// No envía notificaciones. Una sola vez (marca).
// Uso: docker compose exec -T server node src/seed-rotaciones-jefes-garita-2026-12.js
import db, { hoyRD } from './db.js';
import { generarTurnos, codigoEn, HORARIO } from './turnosAuto.js';
import { isoFecha } from './fechaIso.js';

const MARCA = 'rotaciones_jefes_garita_2026_12';
if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• rotaciones de los jefes de garita ya cargadas antes. No se hace nada.');
  process.exit(0);
}

const PATRON = 'D,D,N,N,L,L';
const DESDE = '2026-12-04';
const MOTIVO = 'Rotación indicada por el supervisor Wilson a Carlos el 4-dic-2026.';
const JEFES = [
  { email: 'frandivel.silva@personal.lomaslindas', inicio: '2026-12-04' },
  { email: 'bruno.mejia@personal.lomaslindas', inicio: '2026-12-06' },
  { email: 'teodoro.delossantos@personal.lomaslindas', inicio: '2026-12-02' },
];
const masDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

const nuevas = [];
for (const j of JEFES) {
  const emp = await db.get(
    'SELECT e.id, e.nombre FROM empleados e JOIN usuarios u ON u.id = e.usuario_id WHERE LOWER(u.email) = ? AND e.activo = 1', [j.email]
  );
  if (!emp) { console.log('⚠ no se encontró la ficha de empleado de', j.email); continue; }
  if (await db.get('SELECT id FROM rotaciones_turno WHERE empleado_id = ? AND activo = 1', [emp.id])) {
    console.log('• ya tenía rotación activa (no se toca):', emp.nombre);
    continue;
  }
  const info = await db.run(
    "INSERT INTO rotaciones_turno (empleado_id, puesto, patron, inicio, notas) VALUES (?, 'jefe_garita', ?, ?, ?)",
    [emp.id, PATRON, j.inicio, 'Según el supervisor Wilson (4-dic-2026)']
  );
  await db.run('INSERT INTO turnos_cambios (rotacion_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
    [info.lastID, 'rotacion_nueva', `${emp.nombre} · Jefe de garita · 2 días, 2 noches, 2 libres desde el ${j.inicio}`, MOTIVO]);
  nuevas.push({ id: info.lastID, empleado_id: emp.id, nombre: emp.nombre, patron: PATRON, inicio: j.inicio });
  console.log('✓ rotación:', emp.nombre, 'desde el', j.inicio);
}

// Turnos de las próximas 4 semanas (el generador empieza «hoy»).
for (const r of nuevas) await generarTurnos({ rotacionId: r.id });

// Días entre el 4-dic y ayer que el generador no cubre (si corre pasada la medianoche).
const hoy = hoyRD();
for (const r of nuevas) {
  const ya = new Set((await db.all('SELECT fecha FROM turnos WHERE rotacion_id = ?', [r.id])).map((t) => isoFecha(t.fecha)));
  for (let f = DESDE; f < hoy; f = masDias(f, 1)) {
    const cod = codigoEn(r, f);
    if (cod === 'L' || ya.has(f)) continue;
    const [ini, fin, tipo] = HORARIO[cod];
    await db.run(
      "INSERT INTO turnos (empleado_id, fecha, puesto, hora_inicio, hora_fin, tipo, origen, rotacion_id, estado) VALUES (?, ?, 'jefe_garita', ?, ?, ?, 'auto', ?, 'programado')",
      [r.empleado_id, f, ini, fin, tipo, r.id]
    );
    console.log('✓ turno anterior a hoy:', r.nombre, f, cod === 'D' ? 'día' : 'noche');
  }
}

// Sábado 5-dic de día: Frandivel está de vacaciones y lo cubre Jhon.
const fr = nuevas.find((r) => r.inicio === '2026-12-04');
if (fr) {
  const t = await db.get(
    "SELECT id FROM turnos WHERE empleado_id = ? AND fecha = '2026-12-05' AND hora_inicio = '07:00' AND COALESCE(estado, 'programado') <> 'cancelado'", [fr.empleado_id]
  );
  if (t) {
    const motivo = 'Frandivel está de vacaciones; Jhon cubre la garita (indicado por el supervisor Wilson a Carlos el 4-dic-2026).';
    await db.run("UPDATE turnos SET estado = 'cancelado', motivo = ? WHERE id = ?", [motivo, t.id]);
    await db.run('INSERT INTO turnos_cambios (turno_id, accion, detalle, motivo) VALUES (?, ?, ?, ?)',
      [t.id, 'cancelado', `${fr.nombre} · sáb 5-dic · turno de día (vacaciones; cubre Jhon)`, motivo]);
    console.log('↻ cancelado el turno de día de Frandivel del 2026-12-05 (cubre Jhon)');
  }
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
