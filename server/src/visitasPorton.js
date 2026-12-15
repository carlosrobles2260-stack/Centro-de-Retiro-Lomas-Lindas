// Visitas por el Portón (QR) en la lista de «Visitas» del ERP (13-dic-2026).
//
// Problema que cierra: quien entra o sale con el QR del Portón queda solo en
// la bitácora (tabla accesos) y nunca creaba una fila en «Visitas». Así, el
// filtro «Dentro» del ERP mostraba 2 personas mientras el portal del
// propietario (que suma las dos vías) mostraba 10.
//
// Aquí cada ENTRADA del Portón se empareja con su SALIDA siguiente y se
// convierte en una «visita» con la misma forma que las de la garita. Una
// salida del Portón sin entrada previa por el Portón es de alguien que entró
// por la garita: esa visita ya la cierra acceso.js, así que no se repite.
import db from './db.js';
import { ms, diaRDde } from './acompanantes.js';
import { visitantesDentro } from './presencia.js';
import { nombresDe } from './entroCon.js';

const enLista = (ids) => ids.map(() => '?').join(', ');
// Fecha con su zona (ISO con «Z»): SQLite la guarda sin zona y la pantalla la
// tomaría como hora local.
const iso = (f) => (f ? new Date(ms(f)).toISOString() : null);

// → filas con la forma de SELECT_VISITA + origen: 'porton'.
export async function filasPorton({ dias = 120 } = {}) {
  const desde = new Date(Date.now() - dias * 24 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  const movs = await db.all(
    `SELECT id, sujeto_id, direccion, fecha, acompanantes, placa, documento, entro_con, barrera
       FROM accesos
      WHERE tipo_sujeto = 'visitante' AND fecha >= ?
      ORDER BY sujeto_id, fecha, id`,
    [desde]
  );
  const pares = [];
  const abiertas = new Map();
  for (const m of movs) {
    const id = Number(m.sujeto_id);
    if (m.direccion === 'entrada') {
      // Volvió a entrar sin salida anotada: la anterior queda sin hora de salida.
      if (abiertas.has(id)) pares.push(abiertas.get(id));
      abiertas.set(id, { entrada: m, salida: null });
    } else if (abiertas.has(id)) {
      pares.push({ ...abiertas.get(id), salida: m });
      abiertas.delete(id);
    }
  }
  const sinSalida = [...abiertas.values()];
  pares.push(...sinSalida);
  if (!pares.length) return [];

  // ¿Sigue dentro? La misma regla que el portal y «Personas dentro».
  const ids = [...new Set(pares.map((p) => Number(p.entrada.sujeto_id)))];
  const dentro = await visitantesDentro(ids);
  const conQuien = await nombresDe(pares.map((p) => p.entrada.entro_con));
  const info = new Map((await db.all(
    `SELECT v.id, v.nombre, v.documento, v.tipo, v.placa_vehiculo, v.propietario_id, p.nombre AS propietario_nombre, p.propiedad,
            CASE WHEN v.propietario_id IS NULL THEN ig.anfitrion_texto END AS institucion
       FROM visitantes v LEFT JOIN propietarios p ON p.id = v.propietario_id
       LEFT JOIN invitaciones_grupo ig ON ig.id = v.grupo_id AND ig.propietario_id IS NULL
      WHERE v.id IN (${enLista(ids)})`,
    ids
  )).map((v) => [Number(v.id), v]));

  // Invitación borrada (el propietario la quitó, o era de prueba): no sale en la
  // lista ni en el resumen, igual que en «Personas dentro». Su paso por el
  // Portón sigue guardado en la bitácora (Control de acceso).
  return pares.filter(({ entrada: e }) => info.has(Number(e.sujeto_id))).map(({ entrada: e, salida: s }) => {
    const id = Number(e.sujeto_id);
    const v = info.get(id);
    const d = dentro.get(id);
    // Solo la última entrada abierta puede estar «dentro» (y solo si el
    // Portón es su último movimiento: si después pasó por la garita, manda ella).
    const estaDentro = !s && d?.via === 'porton' && ms(d.desde) === ms(e.fecha);
    return {
      id: `porton-${e.id}`,
      origen: 'porton',
      visitante_id: id,
      propietario_id: v.propietario_id ?? null,
      estado: estaDentro ? 'dentro' : 'finalizada',
      motivo: null,
      fecha_entrada: iso(e.fecha),
      fecha_salida: s ? iso(s.fecha) : null,
      creado_en: iso(e.fecha),
      placa: e.placa || null,
      visitante_nombre: v.nombre || 'Visitante',
      visitante_documento: e.documento || v.documento || null,
      visitante_tipo: v.tipo || 'invitado',
      placa_vehiculo: e.placa || v.placa_vehiculo || null,
      propietario_nombre: v.propietario_nombre || null,
      propiedad: v.propiedad || null,
      institucion: v.institucion || null,
      acompanantes: Number(e.acompanantes) || 0,
      acompanantes_dentro: estaDentro ? Number(d.acompanantes) || 0 : 0,
      registrado_por_nombre: null,
      entro_con: e.entro_con ? Number(e.entro_con) : null,
      entro_con_nombre: e.entro_con ? conQuien.get(Number(e.entro_con)) || null : null,
      // Entrada anotada a mano (no escaneó): «Ya está dentro» o sin sistema.
      entrada_manual: e.barrera === 'manual',
    };
  });
}

// Orden de la lista: día más reciente primero; dentro de cada día, por
// propietario (los «sin propietario» al final) y la hora más reciente primero.
// Anfitrión: el propietario o, en un grupo de la oficina, la institución.
const anfitrionDe = (f) => f.propietario_nombre || f.institucion || null;
export function ordenarVisitas(filas) {
  return filas.sort((a, b) =>
    String(diaRDde(b.creado_en) || '').localeCompare(String(diaRDde(a.creado_en) || ''))
    || (anfitrionDe(a) ? 0 : 1) - (anfitrionDe(b) ? 0 : 1)
    || String(anfitrionDe(a) || '').localeCompare(String(anfitrionDe(b) || ''), 'es')
    || ms(b.creado_en) - ms(a.creado_en));
}

// Resumen de un día (hora de RD), por PERSONA (no por movimiento): de los
// visitantes que entraron ese día, cuántos ya salieron y quiénes, y cuántos
// siguen dentro. Quien entró, salió y volvió a entrar cuenta como «dentro».
// Aparte: los que siguen dentro desde días anteriores (salida sin anotar).
export function resumenDia(filas, dia) {
  const delDia = (f) => f.fecha_entrada && diaRDde(f.fecha_entrada) === dia;
  const porPersona = new Map();
  for (const f of filas) {
    if (!delDia(f) || f.estado === 'rechazada') continue;
    const id = Number(f.visitante_id);
    const p = porPersona.get(id) || { filas: [] };
    p.filas.push(f);
    porPersona.set(id, p);
  }
  const persona = (f, extra = {}) => ({
    visitante_id: Number(f.visitante_id), nombre: f.visitante_nombre, tipo: f.visitante_tipo,
    propietario: f.propietario_nombre, propiedad: f.propiedad, institucion: f.institucion || null, origen: f.origen, entro_con: f.entro_con_nombre || null, ...extra,
  });
  const salieron = [];
  const siguen = [];
  for (const { filas: fs } of porPersona.values()) {
    const dentro = fs.find((f) => f.estado === 'dentro');
    const primera = fs.reduce((a, b) => (ms(b.fecha_entrada) < ms(a.fecha_entrada) ? b : a));
    if (dentro) {
      siguen.push(persona(dentro, { entrada: dentro.fecha_entrada, primera_entrada: primera.fecha_entrada, acompanantes_dentro: Number(dentro.acompanantes_dentro) || 0 }));
    } else {
      const ultima = fs.reduce((a, b) => (ms(b.fecha_salida || b.fecha_entrada) > ms(a.fecha_salida || a.fecha_entrada) ? b : a));
      salieron.push(persona(ultima, { entrada: primera.fecha_entrada, salida: ultima.fecha_salida }));
    }
  }
  // Dentro desde otro día (no entraron hoy de nuevo): una por persona.
  const antesMap = new Map();
  for (const f of filas) {
    if (f.estado !== 'dentro' || delDia(f) || porPersona.has(Number(f.visitante_id))) continue;
    antesMap.set(Number(f.visitante_id), persona(f, { entrada: f.fecha_entrada || f.creado_en, acompanantes_dentro: Number(f.acompanantes_dentro) || 0 }));
  }
  const antes = [...antesMap.values()];
  return {
    dia,
    entraron: porPersona.size,
    salieron: salieron.length,
    siguen_dentro: siguen.length,
    acompanantes_dentro: siguen.reduce((t, p) => t + p.acompanantes_dentro, 0),
    dentro_de_antes: antes.length,
    salieron_lista: salieron.sort((a, b) => ms(b.salida || b.entrada) - ms(a.salida || a.entrada)),
    siguen_lista: siguen.sort((a, b) => ms(b.entrada) - ms(a.entrada)),
    antes_lista: antes.sort((a, b) => ms(a.entrada) - ms(b.entrada)),
  };
}
