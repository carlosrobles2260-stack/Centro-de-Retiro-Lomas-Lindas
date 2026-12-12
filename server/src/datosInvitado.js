// El invitado completa su cédula y la placa del vehículo desde su credencial
// (enlace público que recibe por WhatsApp), para entrar más rápido.
//
// Reglas (el enlace se puede reenviar):
// - La cédula se escribe UNA sola vez; después solo la cambia la oficina.
// - La placa se puede cambiar hasta que el invitado entre por primera vez.
// - Solo invitados y familiares (no empresas de servicio ni empleados).
// - Pocos intentos por enlace y por dirección (evita abusos).
// - Invitación enviada por WhatsApp (nombre_pendiente = 1): el invitado debe
//   escribir su nombre primero; hasta entonces no hay QR ni entrada.
import db from './db.js';
import { normalizarDocumento, esPasaporte } from './documento.js';
import { normalizarPlaca } from './acceso.js';
import { normalizarTelefono } from './telefono.js';

const TIPOS_PERMITIDOS = ['invitado', 'familiar'];
// Nombre provisional mientras el invitado no escribe el suyo.
export const NOMBRE_PENDIENTE = 'Invitado (esperando sus datos)';

// Nombre escrito por el invitado: espacios uniformes, con letras, largo razonable.
export function normalizarNombre(entrada) {
  const s = String(entrada ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return { error: 'Escribe tu nombre y apellido.' };
  if (s.length < 3 || !/\p{L}.*\p{L}/u.test(s)) return { error: 'Escribe tu nombre y apellido completos.' };
  if (s.length > 80) return { error: 'El nombre es demasiado largo (máximo 80 letras).' };
  if (/[<>{}\[\]\\/@#$%^*=_|~`]/.test(s) || /\d/.test(s)) return { error: 'Escribe solo tu nombre y apellido, sin números ni símbolos.' };
  return { valor: s };
}
// «¿A quién se la mandaste?»: nota libre del propietario (p. ej. «Tía Rosa»).
// Solo él la ve; vacía = no la anota.
export function normalizarParaQuien(entrada) {
  const s = String(entrada ?? '').replace(/\s+/g, ' ').trim();
  if (!s) return { valor: null };
  if (s.length > 60) return { error: 'Escribe solo un nombre corto para saber a quién se la mandaste (máximo 60 letras), por ejemplo «Tía Rosa».' };
  if (/[<>{}\\]/.test(s)) return { error: 'Escribe solo el nombre de la persona, sin símbolos como < > { }.' };
  return { valor: s };
}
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
    falta_nombre: Number(v.nombre_pendiente) === 1,
    puede_cedula: !v.documento,
    puede_placa: !entro,
    ya_entro: entro,
    listo: Number(v.nombre_pendiente) !== 1 && !!v.documento && (!!v.placa_vehiculo || !!v.datos_invitado_en),
  };
}

// POST /credencial/:codigo/datos  { nombre, documento, placa, a_pie }
export async function guardarDatosInvitado(codigo, body, ip) {
  if (!contar('ip:' + ip, MAX_POR_IP) || !contar('cod:' + codigo, MAX_POR_ENLACE)) {
    return { status: 429, error: 'Demasiados intentos. Espera unos minutos y vuelve a intentarlo.' };
  }
  const v = await db.get('SELECT id, tipo, documento, placa_vehiculo, datos_invitado_en, nombre_pendiente FROM visitantes WHERE codigo = ?', [codigo]);
  const estado = await estadoDatosInvitado(v);
  if (!estado) return { status: 404, error: 'Credencial no encontrada.' };

  const cambios = {};
  // Invitación por WhatsApp: el nombre es obligatorio y se escribe una sola vez.
  if (estado.falta_nombre) {
    const n = normalizarNombre(body?.nombre);
    if (n.error) return { status: 400, error: n.error };
    cambios.nombre = n.valor;
    cambios.nombre_pendiente = 0;
  }
  const doc = String(body?.documento ?? '').trim();
  if (doc) {
    if (!estado.puede_cedula) return { status: 409, error: 'Tu cédula ya está registrada. Si hay un error, avisa a quien te invitó.' };
    const d = normalizarDocumento(doc, { pasaporte: esPasaporte(body) });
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
  // WhatsApp (opcional): para que quien invitó o la garita puedan contactarlo.
  if (String(body?.telefono ?? '').trim()) {
    const t = normalizarTelefono(body.telefono);
    if (t.error) return { status: 400, error: t.error };
    cambios.telefono = t.valor;
  }
  if (!Object.keys(cambios).length) return { status: 400, error: 'No hay datos para guardar.' };
  // Invitado que aún no entra (v149): su código aparece solo con TODO listo,
  // así que no se guarda a medias (datos_invitado_en = «ya completó»).
  if (v.tipo === 'invitado' && !estado.ya_entro) {
    if (!cambios.documento && !v.documento) return { status: 400, error: 'Escribe también tu cédula (si eres extranjero, tu pasaporte) para recibir tu código de entrada.' };
    const placaDecidida = 'placa_vehiculo' in cambios || !!v.placa_vehiculo || !!v.datos_invitado_en;
    if (!placaDecidida) return { status: 400, error: 'Escribe también la placa del vehículo en que vienes, o marca «Vengo a pie», para recibir tu código de entrada.' };
  }
  cambios.datos_invitado_en = new Date().toISOString();
  const campos = Object.keys(cambios);
  // La cédula solo se escribe si sigue vacía, y el nombre solo si sigue
  // pendiente (por si dos personas guardan a la vez).
  const condicion = (cambios.documento ? " AND (documento IS NULL OR documento = '')" : '')
    + (cambios.nombre ? ' AND nombre_pendiente = 1' : '');
  const r = await db.run(
    `UPDATE visitantes SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?${condicion}`,
    [...campos.map((c) => cambios[c]), v.id]
  );
  if (!r.changes) return { status: 409, error: 'Tus datos ya estaban registrados. Actualiza la página para ver tu código.' };
  return { status: 200, ok: true };
}

// POST /credencial/:codigo/borrador  { nombre?, telefono? }
// Mientras el invitado escribe (aunque no termine), se guarda su nombre como
// borrador y su WhatsApp, para que quien lo invitó sepa quién es y pueda
// llamarle. No cambia nada más: sigue sin código hasta completar sus datos.
export async function guardarBorrador(codigo, body, ip) {
  if (!contar('borip:' + ip, MAX_POR_IP * 6) || !contar('bor:' + codigo, MAX_POR_ENLACE * 5)) {
    return { status: 429, error: 'Demasiados intentos. Espera unos minutos.' };
  }
  const v = await db.get("SELECT id, nombre_pendiente, telefono FROM visitantes WHERE codigo = ? AND tipo = 'invitado'", [codigo]);
  if (!v) return { status: 404, error: 'Credencial no encontrada.' };
  const cambios = {};
  if (Number(v.nombre_pendiente) === 1 && body?.nombre !== undefined) {
    const s = String(body.nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    // Solo letras y espacios (lo que va escribiendo); lo demás se ignora.
    if (s.length >= 2 && /\p{L}/u.test(s) && !/[<>{}\[\]\\/@#$%^*=_|~`\d]/.test(s)) cambios.nombre_borrador = s;
  }
  if (!v.telefono && String(body?.telefono ?? '').trim()) {
    const t = normalizarTelefono(body.telefono);
    if (!t.error && t.valor) cambios.telefono = t.valor;
  }
  const campos = Object.keys(cambios);
  if (!campos.length) return { status: 200, ok: true };
  await db.run(`UPDATE visitantes SET ${campos.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...campos.map((c) => cambios[c]), v.id]);
  return { status: 200, ok: true };
}

// POST /credencial/:codigo/abierto -> el invitado abrió su enlace. Lo envía el
// propio navegador (la vista previa de WhatsApp no lo hace, y «Ver» del
// portal tampoco, porque va dentro de un recuadro). Solo la primera vez.
export async function marcarAbierto(codigo) {
  await db.run(
    "UPDATE visitantes SET abierto_en = ? WHERE codigo = ? AND tipo = 'invitado' AND abierto_en IS NULL",
    [new Date().toISOString(), codigo]
  );
}
