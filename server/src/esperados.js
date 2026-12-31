// Invitados esperados HOY que todavía no han entrado (panel y garita).
// - Invitaciones de los propietarios para hoy (también las de «Invitar a
//   varios»): fecha_visita = hoy, o sin fecha y creadas hoy.
// - Visitas de hoy de la garita que siguen «pendientes» (sin repetir a nadie).
// Quien ya entró hoy (por el Portón con QR o por la garita) deja de contarse,
// y también el invitado que la garita o la oficina marcaron «🚫 Ya no viene».
// Al terminar el día de la invitación, quien no vino deja de salir solo.
// Cada persona cuenta con sus acompañantes.
import db, { SQL, hoyRD } from './db.js';
import { ocultarDocumento } from './documento.js';

const enLista = (ids) => ids.map(() => '?').join(', ');

// Ids de visitantes que entraron hoy por cualquiera de las dos vías.
export async function entraronHoy(hoy = hoyRD()) {
  const filas = await db.all(
    `SELECT visitante_id AS id FROM visitas WHERE ${SQL.diaRD('creado_en')} = ? AND estado <> 'pendiente'
     UNION
     SELECT sujeto_id AS id FROM accesos
      WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND ${SQL.diaRD('fecha')} = ?`,
    [hoy, hoy]
  );
  return new Set(filas.map((r) => Number(r.id)));
}

// Personas que entraron hoy: cada visitante una vez, más los acompañantes que
// la garita confirmó en cada entrada por el Portón. Al volver a entrar, la
// garita solo anota a los acompañantes NUEVOS (los que seguían dentro no se
// repiten), así que se suman todas las entradas. El registro manual de la
// garita no lleva acompañantes.
export async function personasEntraronHoy(hoy = hoyRD()) {
  const ids = await entraronHoy(hoy);
  const acomp = await db.get(
    `SELECT COALESCE(SUM(COALESCE(acompanantes, 0)), 0) AS n FROM accesos
      WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND ${SQL.diaRD('fecha')} = ?`,
    [hoy]
  );
  return ids.size + (Number(acomp?.n) || 0);
}

/**
 * Devuelve { total, personas } donde total suma acompañantes y cada persona
 * trae nombre, anfitrión, propiedad, placa (o a pie), acompañantes, cédula
 * oculta, teléfono, si sus datos están completos y el nombre del enlace para varios.
 */
export async function invitadosEsperadosHoy({ hoy = hoyRD(), detalle = true } = {}) {
  const entraron = await entraronHoy(hoy);
  const invitadosHoy = (await db.all(
    `SELECT v.id, v.nombre, v.documento, v.telefono, v.placa_vehiculo, v.acompanantes, v.datos_invitado_en,
            v.nombre_pendiente, v.propietario_id, v.grupo_id, v.fecha_visita
       FROM visitantes v
      WHERE v.tipo = 'invitado' AND v.no_viene_en IS NULL
        AND (substr(v.fecha_visita, 1, 10) = ? OR (v.fecha_visita IS NULL AND ${SQL.diaRD('v.creado_en')} = ?)
             OR (substr(v.fecha_visita, 1, 10) < ? AND substr(v.fecha_hasta, 1, 10) >= ?))`,
    [hoy, hoy, hoy, hoy]
  )).filter((v) => !entraron.has(Number(v.id)));
  // Invitados de varios días (fin de semana) en su 2.º día o después: si ya
  // entraron con esta invitación, no se les espera otra vez.
  const seguidos = invitadosHoy.filter((v) => v.fecha_visita && String(v.fecha_visita).slice(0, 10) < hoy).map((v) => Number(v.id));
  if (seguidos.length) {
    const yaEntraron = new Set((await db.all(
      `SELECT sujeto_id AS id FROM accesos WHERE tipo_sujeto = 'visitante' AND direccion = 'entrada' AND sujeto_id IN (${enLista(seguidos)})
       UNION SELECT visitante_id AS id FROM visitas WHERE estado <> 'pendiente' AND visitante_id IN (${enLista(seguidos)})`,
      [...seguidos, ...seguidos],
    )).map((r) => Number(r.id)));
    for (let i = invitadosHoy.length - 1; i >= 0; i--) if (yaEntraron.has(Number(invitadosHoy[i].id))) invitadosHoy.splice(i, 1);
  }
  // Si entró con otra ficha (misma cédula), tampoco se espera.
  const idsEntraron = [...entraron];
  const cedulasDentro = new Set(idsEntraron.length
    ? (await db.all(`SELECT documento FROM visitantes WHERE id IN (${enLista(idsEntraron)}) AND documento IS NOT NULL`, idsEntraron))
      .map((f) => String(f.documento).trim()).filter(Boolean)
    : []);
  // Misma persona con dos invitaciones (misma cédula): se cuenta una sola vez.
  const cedulasVistas = new Set();
  const invitados = invitadosHoy.filter((v) => {
    const doc = String(v.documento || '').trim();
    if (!doc) return true;
    if (cedulasDentro.has(doc) || cedulasVistas.has(doc)) return false;
    cedulasVistas.add(doc);
    return true;
  });

  // Visitas de hoy de la garita aún pendientes (registro manual). La misma
  // persona no sale dos veces: si ya está por su invitación (misma ficha o
  // misma cédula), si ya entró, o si tiene dos visitas pendientes.
  const yaListados = new Set(invitados.map((v) => Number(v.id)));
  const cedulas = new Set(invitados.map((v) => String(v.documento || '').trim()).filter(Boolean));
  const pendientes = (await db.all(
    `SELECT vi.id AS visita_id, v.id, v.nombre, v.documento, v.telefono, v.placa_vehiculo, vi.propietario_id
       FROM visitas vi JOIN visitantes v ON v.id = vi.visitante_id
      WHERE vi.estado = 'pendiente' AND ${SQL.diaRD('vi.creado_en')} = ?
      ORDER BY vi.id`,
    [hoy]
  )).filter((v) => {
    const id = Number(v.id);
    const doc = String(v.documento || '').trim();
    if (yaListados.has(id) || entraron.has(id) || (doc && cedulas.has(doc))) return false;
    yaListados.add(id);
    if (doc) cedulas.add(doc);
    return true;
  });

  const total = invitados.reduce((n, v) => n + 1 + (Number(v.acompanantes) || 0), 0) + pendientes.length;
  if (!detalle) return { total, dia: hoy };

  const idsProp = [...new Set([...invitados, ...pendientes].map((v) => v.propietario_id).filter((x) => x != null))];
  const props = idsProp.length
    ? await db.all(`SELECT id, nombre, propiedad FROM propietarios WHERE id IN (${enLista(idsProp)})`, idsProp)
    : [];
  const prop = new Map(props.map((p) => [Number(p.id), p]));
  const idsGrupo = [...new Set(invitados.map((v) => v.grupo_id).filter((x) => x != null))];
  const grupos = idsGrupo.length
    ? await db.all(`SELECT id, titulo, anfitrion_texto, propietario_id FROM invitaciones_grupo WHERE id IN (${enLista(idsGrupo)})`, idsGrupo)
    : [];
  const grupo = new Map(grupos.map((g) => [Number(g.id), g.titulo]));
  // Grupo de la oficina (sin propietario): el anfitrión es la institución.
  const institucion = new Map(grupos.filter((g) => g.propietario_id == null && g.anfitrion_texto).map((g) => [Number(g.id), g.anfitrion_texto]));

  const base = (v) => {
    const p = prop.get(Number(v.propietario_id));
    return {
      id: Number(v.id),
      propietario_id: v.propietario_id == null ? null : Number(v.propietario_id),
      nombre: v.nombre,
      cedula: ocultarDocumento(v.documento),
      propietario_nombre: p?.nombre || (v.grupo_id != null ? institucion.get(Number(v.grupo_id)) : null) || null,
      institucion: !p && v.grupo_id != null ? institucion.get(Number(v.grupo_id)) || null : null,
      propiedad: p?.propiedad || null,
      placa: v.placa_vehiculo || null,
      // Para que la garita lo llame o le escriba si se retrasa o no encuentra la entrada.
      telefono: v.telefono || null,
    };
  };
  const personas = [
    ...invitados.map((v) => {
      const sinNombre = Number(v.nombre_pendiente) === 1;
      return {
        ...base(v),
        nombre: sinNombre ? null : v.nombre,
        via: 'invitacion',
        acompanantes: Number(v.acompanantes) || 0,
        a_pie: !v.placa_vehiculo && !!v.datos_invitado_en,
        datos_completos: !sinNombre && !!v.documento && (!!v.placa_vehiculo || !!v.datos_invitado_en),
        grupo: v.grupo_id ? grupo.get(Number(v.grupo_id)) || null : null,
      };
    }),
    ...pendientes.map((v) => ({ ...base(v), visita_id: Number(v.visita_id), via: 'garita', acompanantes: 0, a_pie: false, datos_completos: true, grupo: null })),
  ];
  // Por anfitrión (los «sin propietario» al final) y luego por nombre.
  personas.sort((a, b) =>
    (a.propietario_nombre == null) - (b.propietario_nombre == null)
    || String(a.propietario_nombre || '').localeCompare(String(b.propietario_nombre || ''), 'es')
    || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  return { total, personas, dia: hoy };
}

// Visitas planificadas para los PRÓXIMOS días (desde mañana), día por día.
// Solo invitaciones con fecha (las que no tienen fecha valen para el día en
// que se crearon, que ya pasó). Hasta `dias` días hacia adelante.
export async function invitadosProximos({ hoy = hoyRD(), dias = 60 } = {}) {
  const hasta = new Date(Date.parse(`${hoy}T12:00:00Z`) + dias * 864e5).toISOString().slice(0, 10);
  const fechas = (await db.all(
    `SELECT DISTINCT substr(fecha_visita, 1, 10) AS dia FROM visitantes
      WHERE tipo = 'invitado' AND fecha_visita IS NOT NULL
        AND substr(fecha_visita, 1, 10) > ? AND substr(fecha_visita, 1, 10) <= ?
      ORDER BY dia`,
    [hoy, hasta]
  )).map((f) => f.dia).filter(Boolean);
  const res = [];
  for (const dia of fechas) {
    const r = await invitadosEsperadosHoy({ hoy: dia });
    if (r.personas.length) res.push({ fecha: dia, ...r });
  }
  return { desde: hoy, hasta, dias: res };
}
