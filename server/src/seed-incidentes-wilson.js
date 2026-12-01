// Novedades reportadas por Wilson (Supervisor de Seguridad) por WhatsApp,
// cargadas como incidentes con la ortografía corregida. Una sola vez (marca).
// Las fotos se agregan aparte cuando estén disponibles.
// Uso: docker compose exec -T server node src/seed-incidentes-wilson.js
import db from './db.js';

const MARCA = 'incidentes_wilson_2026_12';
const PIE = '\n\nReportado por Wilson, supervisor de seguridad, por WhatsApp.';

const INCIDENTES = [
  {
    fecha: '2026-09-25T16:29:00-04:00', tipo: 'Otro', gravedad: 'baja', involucrado: 'empleado',
    ubicacion: null,
    descripcion: 'Se me había pasado informarle que hoy, viernes 25/09/2026, una vez más, Radamés, quien pertenece al personal de limpieza, se volvió a quedar en su casa sin dar ni mandar ninguna justificación; al parecer, se quedó porque le dio la gana.',
  },
  {
    fecha: '2026-09-25T16:35:00-04:00', tipo: 'Otro', gravedad: 'media', involucrado: 'seguridad',
    ubicacion: null,
    descripcion: 'Falla de GPS: los GPS instalados en los motores están marcando mal. La mayoría de las veces marcan que están en un lugar cuando en realidad están en otro, y a veces la unidad está en movimiento y marca que está parada. Si no son los GPS, entonces hay un problema con la aplicación.',
  },
  {
    fecha: '2026-09-26T13:10:00-04:00', tipo: 'Accidente', gravedad: 'critica', involucrado: 'visitante',
    ubicacion: 'El río (grupo hospedado en la propiedad del Sr. Benito Nival)',
    descripcion: 'Muy lamentable y muy penoso lo que acaba de suceder: se ahogó en el río un niño de 16 años que formaba parte de un grupo de personas que se encontraba hospedado en la propiedad del señor Benito Nival.',
  },
  {
    fecha: '2026-11-10T11:37:00-04:00', tipo: 'Verter residuos sólidos', gravedad: 'media', involucrado: 'empleado',
    ubicacion: 'Propiedad del Sr. Maximiliano Malte (antes del Sr. Elvin Alba)',
    descripcion: 'Le informo que los sacos de color azul que se ven dentro de esa basura los tiraron Juan, Radamés y Santos; están llenos de escombros y pedazos de cerámica. Hablé sobre eso con ellos, y Juan me contestó que él va a dejar este trabajo porque aquí hay demasiado chismoteo. Por otro lado, las fundas negras y blancas, la tierra y los escombros de cemento los tiraron desde la propiedad del señor Maximiliano Malte, la que pertenecía al señor Elvin Alba. Estoy esperando a que llegue a su propiedad para abordarlo con el tema y decirle que esa zona es solo para tirar basura de poda y nada más, y que se deben retirar todos los escombros y las fundas plásticas.',
  },
];

if (await db.get('SELECT valor FROM configuracion WHERE clave = ?', [MARCA])) {
  console.log('• novedades de Wilson ya cargadas antes. No se hace nada.');
  process.exit(0);
}

for (const i of INCIDENTES) {
  await db.run(
    `INSERT INTO incidentes (fecha, tipo, descripcion, ubicacion, gravedad, estado, involucrado)
     VALUES (?, ?, ?, ?, ?, 'abierto', ?)`,
    [i.fecha, i.tipo, i.descripcion + PIE, i.ubicacion, i.gravedad, i.involucrado]
  );
  console.log('✓ incidente:', i.fecha.slice(0, 16), '-', i.tipo);
}

await db.run('INSERT INTO configuracion (clave, valor) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM configuracion WHERE clave = ?)',
  [MARCA, new Date().toISOString(), MARCA]);
process.exit(0);
