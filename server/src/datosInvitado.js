// El invitado completa su cédula y la placa del carro desde su credencial
// (enlace público que recibe por WhatsApp), para entrar más rápido.
//
// Reglas (el enlace se puede reenviar):
// - La cédula se escribe UNA sola vez; después solo la cambia la oficina.
// - La placa se puede cambiar hasta que el invitado entre por primera vez.
// - Solo invitados y familiares (no empresas de servicio ni empleados).
// - Pocos intentos por enlace y por dirección (evita abusos).
import db from './db.js';
import { normalizarDocumento } from './documento.js';
import { normalizarPlaca } from './acceso.js';

const TIPOS_PERMITIDOS = ['invitado', 'familiar'];
const VENTANA_MS = 15 * 60 * 1000;
const MAX_POR_ENLACE = 8;
const MAX_POR_IP = 30;
const intentos = new Map(); // clave -> [marcas de tiempo]

function contar(clave, max) {
  const ahora = Date.now();
  const lista = (intentos.get(clave) || []).filter((t) => ahora - t < VENTANA_MS);
  lista.push(ahora);
  intentos.set(clave, lista);
  return lista.length <= max;
}
// Limpieza periódica para que el mapa no crezca sin fin.
setInterval(() => {
  const ahora = Date.now();
  for (const [k, l] of intentos) if (!l.some((t) => ahora - t < VENTANA_MS)) intentos.delete(k);
}, VENTANA_MS).unref();

async function yaEntro(visitanteId) {
  const a = await db.get("SELECT id FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' LIMIT 1", [visitanteId]);
  if (a) return true;
  const v = await db.get("SELECT id FROM visitas WHERE visitante_id = ? AND estado IN ('dentro', 'finalizada') LIMIT 1", [visitanteId]);
  return !!v;
}

// ¿Qué puede completar el invitado desde su credencial? null = nada (no aplica).
export async function estadoDatosInvitado(v) {
  if (!v || v.es_empleado || !TIPOS_PERMITIDOS.includes(v.tipo)) return null;
  const entro = await yaEntro(v.id);
  return {
    puede_cedula: !v.documento,
    puede_placa: !entro,
    ya_entro: entro,
    listo: !!v.documento && (!!v.placa_vehiculo || !!v.datos_invitado_en),
  };
}

// POST /credencial/:codigo/datos  { documento, placa, a_pie }
export async function guardarDatosInvitado(codigo, body, ip) {
  if (!contar('ip:' + ip, MAX_POR_IP) || !contar('cod:' + codigo, MAX_POR_ENLACE)) {
    return { status: 429, error: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.' };
  }
  const v = await db.get('SELECT id, tipo, documento, placa_vehiculo, datos_invitado_en FROM visitantes WHERE codigo = ?', [codigo]);
  const estado = await estadoDatosInvitado(v);
  if (!estado) return { status: 404, error: 'Credencial no encontrada.' };

  const cambios = {};
  const doc = String(body?.documento ?? '').trim();
  if (doc) {
    if (!estado.puede_cedula) return { status: 409, error: 'Tu cédula ya está registrada. Si hay un error, avisa a quien te invitó.' };
    const d = normalizarDocumento(doc);
    if (d.error) return { status: 400, error: d.error };
    cambios.documento = d.valor;
  }
  if (body?.a_pie || body?.placa !== undefined) {
    if (!estado.puede_placa) return { status: 409, error: 'Ya entraste con esta credencial: la placa solo la puede cambiar la garita.' };
    if (body?.a_pie) cambios.placa_vehiculo = null;
    else {
      const p = normalizarPlaca(body.placa);
      if (!p || p.length < 4) return { status: 400, error: 'Escribe la placa completa o marca «Vengo a pie».' };
      cambios.placa_vehiculo = p;
    }
  }
  if (!Object.keys(cambios).length) return { status: 400, error: 'No hay datos para guardar.' };
  cambios.datos_invitado_en = new Date().toISOString();
  const campos = Object.keys(cambios);
  // La cédula solo se escribe si sigue vacía (por si dos personas guardan a la vez).
  const condicion = cambios.documento ? " AND (documento IS NULL OR documento = '')" : '';
  const r = await db.run(
    `UPDATE visitantes SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?${condicion}`,
    [...campos.map((c) => cambios[c]), v.id]
  );
  if (!r.changes) return { status: 409, error: 'Tu cédula ya está registrada.' };
  return { status: 200, ok: true };
}
