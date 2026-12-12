// Invitados esperados HOY que todavía no han entrado (panel y garita).
// - Invitaciones de los propietarios para hoy (también las de «Invitar a
//   varios»): fecha_visita = hoy, o sin fecha y creadas hoy.
// - Visitas viejas de la garita que siguen «pendientes».
// Quien ya entró hoy (por el Portón con QR o por la garita) deja de contarse.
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
 * oculta, si sus datos están completos y el nombre del enlace para varios.
 */
export async function invitadosEsperadosHoy({ hoy = hoyRD(), detalle = true } = {}) {
  const entraron = await entraronHoy(hoy);
  const invitados = (await db.all(
    `SELECT v.id, v.nombre, v.documento, v.placa_vehiculo, v.acompanantes, v.datos_invitado_en,
            v.nombre_pendiente, v.propietario_id, v.grupo_id
       FROM visitantes v
      WHERE v.tipo = 'invitado'
        AND (substr(v.fecha_visita, 1, 10) = ? OR (v.fecha_visita IS NULL AND ${SQL.diaRD('v.creado_en')} = ?))`,
    [hoy, hoy]
  )).filter((v) => !entraron.has(Number(v.id)));

  // Visitas viejas de la garita aún pendientes (registro manual).
  const pendientes = await db.all(
    `SELECT vi.id AS visita_id, v.id, v.nombre, v.documento, v.placa_vehiculo, vi.propietario_id
       FROM visitas vi JOIN visitantes v ON v.id = vi.visitante_id
      WHERE vi.estado = 'pendiente'`
  );

  const total = invitados.reduce((n, v) => n + 1 + (Number(v.acompanantes) || 0), 0) + pendientes.length;
  if (!detalle) return { total };

  const idsProp = [...new Set([...invitados, ...pendientes].map((v) => v.propietario_id).filter((x) => x != null))];
  const props = idsProp.length
    ? await db.all(`SELECT id, nombre, propiedad FROM propietarios WHERE id IN (${enLista(idsProp)})`, idsProp)
    : [];
  const prop = new Map(props.map((p) => [Number(p.id), p]));
  const idsGrupo = [...new Set(invitados.map((v) => v.grupo_id).filter((x) => x != null))];
  const grupos = idsGrupo.length
    ? await db.all(`SELECT id, titulo FROM invitaciones_grupo WHERE id IN (${enLista(idsGrupo)})`, idsGrupo)
    : [];
  const grupo = new Map(grupos.map((g) => [Number(g.id), g.titulo]));

  const base = (v) => {
    const p = prop.get(Number(v.propietario_id));
    return {
      id: Number(v.id),
      propietario_id: v.propietario_id == null ? null : Number(v.propietario_id),
      nombre: v.nombre,
      cedula: ocultarDocumento(v.documento),
      propietario_nombre: p?.nombre || null,
      propiedad: p?.propiedad || null,
      placa: v.placa_vehiculo || null,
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
    ...pendientes.map((v) => ({ ...base(v), via: 'garita', acompanantes: 0, a_pie: false, datos_completos: true, grupo: null })),
  ];
  // Por anfitrión (los «sin propietario» al final) y luego por nombre.
  personas.sort((a, b) =>
    (a.propietario_nombre == null) - (b.propietario_nombre == null)
    || String(a.propietario_nombre || '').localeCompare(String(b.propietario_nombre || ''), 'es')
    || String(a.nombre || '').localeCompare(String(b.nombre || ''), 'es'));
  return { total, personas };
}
