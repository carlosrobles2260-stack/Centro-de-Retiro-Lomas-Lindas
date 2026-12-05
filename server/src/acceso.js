// Control de acceso por QR dinámico con antipassback (dentro/fuera) y señal a
// la barrera del portón. El pase (QR) es un token firmado y de corta vida: la
// app lo renueva cada pocos segundos, de modo que una captura de pantalla
// caduca y no se puede reutilizar. El reingreso se bloquea si el titular ya
// figura dentro.
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import db from './db.js';
import { generarQrDataUrl } from './credencial.js';
import { ocultarDocumento } from './documento.js';

// Secreto propio del subsistema de acceso (independiente del login).
const SECRET = process.env.ACCESO_SECRET || 'acceso-' + (process.env.JWT_SECRET || 'cambia-este-secreto-en-produccion');

const TIPOS = {
  propietario: { tabla: 'propietarios', nombre: 'nombre' },
  visitante: { tabla: 'visitantes', nombre: 'nombre' },
  empleado: { tabla: 'empleados_propietario', nombre: 'nombre' },
  // El inquilino tiene su propia credencial (código en su usuario): entra y
  // sale por su cuenta, sin compartir el antipassback ni la bitácora del
  // propietario. Solo existe el pase dinámico de su portal (no hay página
  // pública por código).
  inquilino: {
    tabla: 'usuarios', nombre: 'nombre', publico: false,
    consulta: `SELECT u.id, u.nombre, u.activo, u.propietario_id, p.propiedad
                 FROM usuarios u LEFT JOIN propietarios p ON p.id = u.propietario_id
                WHERE u.codigo = ? AND u.rol = 'inquilino'`,
  },
};

// Código de acceso del inquilino (se crea la primera vez que pide su pase).
export async function codigoInquilino(usuarioId) {
  const u = await db.get("SELECT codigo FROM usuarios WHERE id = ? AND rol = 'inquilino'", [usuarioId]);
  if (!u) return null;
  if (u.codigo) return u.codigo;
  const codigo = 'LI-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  await db.run('UPDATE usuarios SET codigo = ? WHERE id = ?', [codigo, usuarioId]);
  return codigo;
}

async function config(clave, defecto) {
  const r = await db.get('SELECT valor FROM configuracion WHERE clave = ?', [clave]);
  return r?.valor ?? defecto;
}

async function ttlSegundos() {
  const n = Number(await config('acceso_token_ttl', '45'));
  return Number.isFinite(n) && n >= 10 && n <= 300 ? n : 45;
}

// Genera un pase (QR) firmado y de corta vida para un sujeto (por su código).
export async function generarPase(tipo, codigo) {
  if (!TIPOS[tipo]) throw new Error('Tipo de sujeto no válido');
  const ttl = await ttlSegundos();
  const token = jwt.sign(
    { k: 'acc', t: tipo, c: codigo },
    SECRET,
    { expiresIn: ttl, jwtid: crypto.randomBytes(9).toString('hex') }
  );
  return { token, ttl };
}

// Pase + imagen QR (data URL) lista para mostrar.
export async function generarPaseQr(tipo, codigo) {
  const pase = await generarPase(tipo, codigo);
  return { ...pase, qr: await generarQrDataUrl(pase.token) };
}

// Verifica el pase. Devuelve { tipo, codigo, jti } o lanza error.
export function verificarPase(token) {
  const p = jwt.verify(token, SECRET); // lanza si está expirado o alterado
  if (p.k !== 'acc' || !TIPOS[p.t] || !p.c) throw new Error('Pase no válido');
  return { tipo: p.t, codigo: String(p.c), jti: p.jti };
}

// Placa en formato uniforme: mayúsculas, solo letras y números (A 123-456 → A123456).
export function normalizarPlaca(p) {
  const s = String(p ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
  return s || null;
}

// Resuelve el sujeto por su código.
async function resolverSujeto(tipo, codigo) {
  const t = Object.hasOwn(TIPOS, tipo) ? TIPOS[tipo] : null;
  if (!t) return null; // tipo desconocido → «no encontrada», no un error 500
  if (t.consulta) return db.get(t.consulta, [codigo]);
  return db.get(`SELECT * FROM ${t.tabla} WHERE codigo = ?`, [codigo]);
}

// ¿El sujeto está dentro? Lo dice la dirección de su último acceso.
export async function estaDentro(tipo, sujetoId) {
  const r = await db.get(
    'SELECT direccion FROM accesos WHERE tipo_sujeto = ? AND sujeto_id = ? ORDER BY fecha DESC, id DESC LIMIT 1',
    [tipo, sujetoId]
  );
  return r?.direccion === 'entrada';
}

// Prueba manual de un brazo (para verificar el cableado del relé).
export async function probarBarrera(punto = 'entrada') {
  return abrirBarrera('prueba', punto);
}

// Señal de apertura según la dirección del movimiento. En entrada siempre abre;
// en salida solo si está configurado. El brazo por defecto es la propia dirección
// (entrada -> brazo de entrada; salida -> brazo de salida), salvo que se indique otro.
export async function abrirBarreraPara(direccion = 'entrada', punto = null) {
  const abrirSalida = (await config('acceso_abrir_en_salida', '1')) === '1';
  if (direccion === 'salida' && !abrirSalida) return 'omitida';
  return abrirBarrera(direccion, punto || direccion);
}

// Envía la señal de apertura a un brazo según el modo configurado. Best-effort:
// nunca lanza; devuelve una etiqueta con el resultado que se guarda en la bitácora.
//  - 'local' : encola la orden (con su punto/brazo) para que el puente la ejecute.
//  - 'directo': el VPS hace un POST directo a la URL del relé/controlador.
async function abrirBarrera(motivo = 'acceso', punto = 'entrada') {
  const modo = (await config('acceso_barrera_modo', 'directo')).trim();
  if (modo === 'local') return encolarApertura(motivo, punto);
  const url = (await config('acceso_rele_url', '')).trim();
  if (!url) return 'no_configurada';
  try {
    const ctrl = AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined;
    const r = await fetch(url, { method: 'POST', signal: ctrl });
    return r.ok ? 'abierta' : `error_${r.status}`;
  } catch (e) {
    return 'error';
  }
}

// ===== Puente local de la caseta (modo 'local') =====
// El VPS no alcanza el relé en la LAN del portón, así que encola la orden aquí y
// el puente la consulta y la ejecuta. VENTANA_MS: una orden no tomada a tiempo
// caduca, para que la barrera no se abra sola mucho después del acceso.
const VENTANA_MS = 20000;

// Encola una orden de apertura de un brazo. Primero marca como vencidas las que caducaron.
export async function encolarApertura(motivo = 'acceso', punto = 'entrada') {
  await db.run("UPDATE comandos_barrera SET estado = 'expirado' WHERE estado = 'pendiente' AND expira_ms < ?", [Date.now()]);
  await db.run(
    "INSERT INTO comandos_barrera (punto, motivo, estado, expira_ms) VALUES (?, ?, 'pendiente', ?)",
    [punto || 'entrada', motivo, Date.now() + VENTANA_MS]
  );
  return 'encolada';
}

// Marca el "heartbeat" del puente (última vez que consultó) en configuración.
async function marcarBridgeVisto() {
  const ahora = String(Date.now());
  const existe = await db.get("SELECT clave FROM configuracion WHERE clave = 'acceso_bridge_visto'");
  if (existe) await db.run("UPDATE configuracion SET valor = ? WHERE clave = 'acceso_bridge_visto'", [ahora]);
  else await db.run("INSERT INTO configuracion (clave, valor) VALUES ('acceso_bridge_visto', ?)", [ahora]);
}

// Devuelve las órdenes pendientes para el puente (y registra el heartbeat).
export async function comandosPendientesBridge() {
  await marcarBridgeVisto();
  await db.run("UPDATE comandos_barrera SET estado = 'expirado' WHERE estado = 'pendiente' AND expira_ms < ?", [Date.now()]);
  return db.all("SELECT id, punto, motivo FROM comandos_barrera WHERE estado = 'pendiente' ORDER BY id ASC LIMIT 20");
}

// El puente confirma que ejecutó (o no pudo) una orden.
export async function confirmarComandoBridge(id, resultado = 'ok') {
  await db.run(
    "UPDATE comandos_barrera SET estado = 'ejecutado', resultado = ?, ejecutado_en = ? WHERE id = ? AND estado IN ('pendiente','expirado')",
    [String(resultado).slice(0, 60), new Date().toISOString(), id]
  );
}

/**
 * Registra un acceso a partir de un pase QR, aplicando el antipassback.
 * - Pase inválido/expirado -> error 'pase'.
 * - Pase ya usado (mismo jti) -> error 'reuso'.
 * - Sujeto inexistente/inactivo -> error 'sujeto'/'inactivo'.
 * - Si está dentro -> registra SALIDA; si está fuera -> registra ENTRADA.
 *   (Nunca dos entradas seguidas: no se puede reingresar sin salir.)
 * Devuelve { direccion, barrera, sujeto }.
 */
export async function registrarAcceso(token, registradoPor = null, punto = null, opciones = {}) {
  let pase;
  try { pase = verificarPase(token); }
  catch (err) {
    // Cada aviso dice al guardia qué hacer (no solo «no válido»).
    const MANUAL = ' Si no puede, regístralo a mano: Visitas › «+ Registrar visita».';
    let msg;
    if (err?.name === 'TokenExpiredError') {
      msg = 'Este QR ya venció (cada uno dura menos de un minuto; quizás el celular no tiene señal). Pide que abra su pase otra vez con internet y muestre el QR nuevo que dice «en vivo».' + MANUAL;
    } else if (await esCodigoFijo(token)) {
      msg = 'Ese QR es fijo (como el de un correo) y no abre el portón. Pide que abra su pase desde el enlace que le enviaron y muestre el QR que dice «en vivo».' + MANUAL;
    } else {
      msg = 'Este QR no es un pase de Lomas Lindas. Pide que abra su pase desde el enlace que le enviaron y muestre el QR que dice «en vivo».' + MANUAL;
    }
    const e = new Error(msg); e.code = 'pase'; throw e;
  }

  // Carril restringido (p. ej. kiosco de propietarios): solo ciertos tipos.
  if (opciones.tiposPermitidos && !opciones.tiposPermitidos.includes(pase.tipo)) {
    const e = new Error('Este carril es solo para residentes.'); e.code = 'tipo'; throw e;
  }

  // Antirreuso: el mismo pase (jti) no se acepta dos veces.
  if (pase.jti) {
    const usado = await db.get('SELECT id FROM accesos WHERE jti = ?', [pase.jti]);
    if (usado) { const e = new Error('Este pase ya fue utilizado'); e.code = 'reuso'; throw e; }
  }

  const sujeto = await resolverSujeto(pase.tipo, pase.codigo);
  if (!sujeto) { const e = new Error('Credencial no encontrada'); e.code = 'sujeto'; throw e; }
  if (sujeto.activo === 0) { const e = new Error('Esta credencial está inactiva'); e.code = 'inactivo'; throw e; }
  // Invitación por WhatsApp sin completar: el invitado aún no escribió su nombre.
  if (pase.tipo === 'visitante' && Number(sujeto.nombre_pendiente) === 1) {
    const e = new Error('El invitado aún no ha escrito su nombre en la credencial. Pídele que abra su enlace y complete sus datos.'); e.code = 'inactivo'; throw e;
  }

  const dentro = await estaDentro(pase.tipo, sujeto.id);
  const direccion = dentro ? 'salida' : 'entrada';

  // Brazo a abrir: el que indique el escáner (su carril) o, por defecto, la dirección.
  const puntoFinal = punto || direccion;
  // La barrera abre en entrada; en salida solo si está configurado.
  const abrirSalida = (await config('acceso_abrir_en_salida', '1')) === '1';
  const barrera = (direccion === 'entrada' || abrirSalida) ? await abrirBarrera('acceso', puntoFinal) : 'omitida';

  // Invitado con acompañantes: al entrar se registran los autorizados; el
  // guardia confirma después cuántos entraron de verdad (nunca más).
  const entraVisitante = pase.tipo === 'visitante' && direccion === 'entrada';
  const acompanantes = entraVisitante && Number(sujeto.acompanantes) > 0 ? Number(sujeto.acompanantes) : null;
  // Placa: de entrada se anota la que declaró el propietario; la garita la
  // confirma o corrige enseguida (llegó en otro auto, o a pie).
  const placaDeclarada = entraVisitante ? normalizarPlaca(sujeto.placa_vehiculo) : null;
  // Cédula: se anota la de su ficha (si la tiene); la garita la verifica o la escribe.
  const documento = entraVisitante ? (sujeto.documento || null) : null;
  const ins = await db.run(
    `INSERT INTO accesos (tipo_sujeto, sujeto_id, codigo, direccion, jti, barrera, registrado_por, acompanantes, placa, documento)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [pase.tipo, sujeto.id, pase.codigo, direccion, pase.jti || null, barrera, registradoPor, acompanantes, placaDeclarada, documento]
  );

  // Empleado del propietario: también sus dependientes (pueden entrar con él).
  const dependientes = pase.tipo === 'empleado'
    ? await db.all('SELECT nombre, parentesco, foto FROM dependientes_empleado WHERE empleado_id = ? AND activo = 1 ORDER BY nombre', [sujeto.id])
    : [];
  return {
    acceso_id: ins.lastID, direccion, barrera,
    acompanantes_autorizados: acompanantes || 0,
    // Invitado que entra: la garita confirma acompañantes y placa.
    confirmar_entrada: entraVisitante,
    placa_declarada: placaDeclarada,
    // Solo los últimos dígitos: el encargado la compara con el documento físico.
    documento_registrado: ocultarDocumento(documento),
    sujeto: { tipo: pase.tipo, id: sujeto.id, nombre: sujeto.nombre, propiedad: sujeto.propiedad || null, foto: sujeto.foto || null, dependientes },
  };
}

// Dirección sugerida (para mostrar en el escáner antes de confirmar).
export async function estadoSujeto(tipo, codigo) {
  const sujeto = await resolverSujeto(tipo, codigo);
  if (!sujeto) return null;
  const dentro = await estaDentro(tipo, sujeto.id);
  return { tipo, id: sujeto.id, nombre: sujeto.nombre, dentro, sugerido: dentro ? 'salida' : 'entrada' };
}

// Dado un código suelto, determina de qué tipo de sujeto es (para la página pública de credencial).
// ¿Lo leído es el código fijo de una credencial (QR del correo, o el enlace
// /credencial/<código>) en vez de un pase en vivo?
async function esCodigoFijo(texto) {
  const t = String(texto ?? '').trim();
  if (!t || t.length > 300) return false;
  const m = t.match(/\/credencial\/([^/?#\s]+)/);
  const codigo = m ? decodeURIComponent(m[1]) : t;
  try { return !!(await tipoDeCodigo(codigo)); } catch { return false; }
}

export async function tipoDeCodigo(codigo) {
  for (const [tipo, t] of Object.entries(TIPOS)) {
    if (t.publico === false) continue;
    const r = await db.get(`SELECT id FROM ${t.tabla} WHERE codigo = ?`, [codigo]);
    if (r) return tipo;
  }
  return null;
}
