// Invitación de grupo desde la OFICINA (13-dic-2026). Pedido de Carlos: una
// iglesia pidió un bautizo en el río para 41 personas y el pase quedaba a
// nombre de un propietario. Ahora la administración crea el enlace a nombre de
// la institución (p. ej., «Ministerio Trastornadores de Almas»), sin
// propietario. Funciona igual que la «Invitación para varios» del portal
// (invitacionGrupo.js): un solo enlace, cada persona escribe sus datos y
// recibe su propio QR; los cupos se descuentan (1 + sus acompañantes).
import db from './db.js';
import { revisarFechaVisita } from './reglasInvitacion.js';
import { nuevoToken, estadoGrupo } from './invitacionGrupo.js';
import { visitantesDentro } from './presencia.js';
import { ocultarDocumento } from './documento.js';

// Los eventos de la oficina pueden ser más grandes que una fiesta en una casa.
export const MAX_CUPOS_OFICINA = 300;

const limpio = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function revisarAnfitrion(valor) {
  const t = limpio(valor, 80);
  if (t.length < 3) return { error: 'Escribe el nombre de la institución o persona que pidió el permiso (ej.: «Ministerio Trastornadores de Almas»). Así la garita sabe de quién es el grupo.' };
  return { valor: t };
}

export function revisarCuposOficina(valor, usados = 0) {
  const n = Math.trunc(Number(valor));
  if (!Number.isFinite(n) || n < 1) return { error: `Escribe cuántas personas pueden registrarse con este enlace (de 1 a ${MAX_CUPOS_OFICINA}), contando a los acompañantes.` };
  if (n > MAX_CUPOS_OFICINA) return { error: `Máximo ${MAX_CUPOS_OFICINA} personas por enlace. ¿Son más? Deja ${MAX_CUPOS_OFICINA} aquí y crea otro enlace para el resto, con el mismo nombre de la institución.` };
  if (n < usados) return { error: `Ya se registraron ${usados} personas con este enlace. Pon ${usados} o más; si quieres cerrar el enlace, toca «Cerrar enlace».` };
  return { valor: n };
}

// Lista para la pantalla de Visitas: enlaces de la oficina (de hoy en adelante
// primero) con quiénes se registraron y si ya entraron.
export async function gruposOficina({ dias = 30 } = {}) {
  const desde = new Date(Date.now() - dias * 864e5).toISOString().slice(0, 10);
  const filas = await db.all(
    `SELECT g.id, g.token, g.titulo, g.anfitrion_texto, g.fecha_visita, g.cupos, g.activo, g.creado_en,
            u.nombre AS creado_por_nombre
       FROM invitaciones_grupo g LEFT JOIN usuarios u ON u.id = g.creado_por
      WHERE g.propietario_id IS NULL AND substr(g.fecha_visita, 1, 10) >= ?
      ORDER BY substr(g.fecha_visita, 1, 10) DESC, g.id DESC`,
    [desde]
  );
  if (!filas.length) return [];
  const ids = filas.map((g) => Number(g.id));
  const personas = await db.all(
    `SELECT id, nombre, documento, placa_vehiculo, acompanantes, grupo_id, codigo
       FROM visitantes WHERE grupo_id IN (${ids.map(() => '?').join(', ')}) ORDER BY nombre`,
    ids
  );
  const dentro = await visitantesDentro(personas.map((p) => Number(p.id)));
  const entraron = new Set(personas.length
    ? (await db.all(
      `SELECT DISTINCT sujeto_id AS id FROM accesos WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada'
          AND sujeto_id IN (${personas.map(() => '?').join(', ')})`,
      personas.map((p) => Number(p.id))
    )).map((r) => Number(r.id))
    : []);
  const salida = [];
  for (const g of filas) {
    const est = await estadoGrupo(g);
    const suyos = personas.filter((p) => Number(p.grupo_id) === Number(g.id)).map((p) => ({
      id: Number(p.id),
      nombre: p.nombre,
      cedula: ocultarDocumento(p.documento),
      placa: p.placa_vehiculo || null,
      acompanantes: Number(p.acompanantes) || 0,
      codigo: p.codigo,
      estado: dentro.has(Number(p.id)) ? 'dentro' : entraron.has(Number(p.id)) ? 'salio' : 'no_ha_llegado',
    }));
    salida.push({
      id: Number(g.id), token: g.token, titulo: g.titulo, anfitrion: g.anfitrion_texto,
      fecha_visita: est.dia, cupos: Number(g.cupos), activo: Number(g.activo) === 1,
      creado_por_nombre: g.creado_por_nombre || null,
      ...est, personas: suyos,
    });
  }
  return salida;
}

export async function crearGrupoOficina(body, usuarioId) {
  const anf = revisarAnfitrion(body?.anfitrion);
  if (anf.error) return { status: 400, error: anf.error };
  const fecha = revisarFechaVisita(body?.fecha_visita);
  if (fecha.error) return { status: 400, error: fecha.error };
  const cupos = revisarCuposOficina(body?.cupos ?? 20);
  if (cupos.error) return { status: 400, error: cupos.error };
  const titulo = limpio(body?.titulo, 60) || null;
  const token = nuevoToken();
  const info = await db.run(
    'INSERT INTO invitaciones_grupo (propietario_id, inquilino_id, creado_por, token, titulo, fecha_visita, cupos, anfitrion_texto) VALUES (NULL, NULL, ?, ?, ?, ?, ?, ?)',
    [usuarioId ?? null, token, titulo, fecha.valor, cupos.valor, anf.valor]
  );
  return { status: 201, ok: true, id: info.lastID, token, titulo, anfitrion: anf.valor, fecha_visita: fecha.valor, cupos: cupos.valor };
}

// { cupos?, activo?, fecha_visita?, anfitrion?, titulo? }
export async function cambiarGrupoOficina(id, body) {
  const g = await db.get('SELECT * FROM invitaciones_grupo WHERE id = ? AND propietario_id IS NULL', [id]);
  if (!g) return { status: 404, error: 'Ese enlace ya no existe. La lista se pone al día sola; si hace falta, crea uno nuevo.' };
  const { cuposUsados } = await import('./invitacionGrupo.js');
  let cupos = Number(g.cupos);
  if (body?.cupos !== undefined) {
    const r = revisarCuposOficina(body.cupos, await cuposUsados(g.id));
    if (r.error) return { status: 400, error: r.error };
    cupos = r.valor;
  }
  let fecha = String(g.fecha_visita).slice(0, 10);
  if (body?.fecha_visita !== undefined) {
    const r = revisarFechaVisita(body.fecha_visita);
    if (r.error) return { status: 400, error: r.error };
    fecha = r.valor;
  }
  // Corregir el nombre de la institución o de la actividad (p. ej., un error al escribir).
  let anfitrion = g.anfitrion_texto;
  if (body?.anfitrion !== undefined) {
    const r = revisarAnfitrion(body.anfitrion);
    if (r.error) return { status: 400, error: r.error };
    anfitrion = r.valor;
  }
  const titulo = body?.titulo !== undefined ? (limpio(body.titulo, 60) || null) : g.titulo;
  const activo = body?.activo === undefined ? Number(g.activo) : (body.activo ? 1 : 0);
  await db.run('UPDATE invitaciones_grupo SET cupos = ?, activo = ?, fecha_visita = ?, anfitrion_texto = ?, titulo = ? WHERE id = ?',
    [cupos, activo, fecha, anfitrion, titulo, g.id]);
  // Los que ya se registraron siguen al día con el enlace (su QR es de ese día).
  if (fecha !== String(g.fecha_visita).slice(0, 10)) {
    await db.run('UPDATE visitantes SET fecha_visita = ? WHERE grupo_id = ?', [fecha, g.id]);
  }
  return { status: 200, ok: true, cupos, activo, fecha_visita: fecha, anfitrion, titulo };
}
