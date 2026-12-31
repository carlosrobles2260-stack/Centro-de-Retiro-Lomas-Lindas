// Control de acceso por QR dinámico con antipassback (dentro/fuera) y señal a
// la barrera del portón. El pase (QR) es un token firmado y de corta vida: la
// app lo renueva cada pocos segundos, de modo que una captura de pantalla
// caduca y no se puede reutilizar. El reingreso se bloquea si el titular ya
// figura dentro.
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import db, { hoyRD, SQL } from './db.js';
import { generarQrDataUrl } from './credencial.js';
import { datosOffline, tokenDia, leerOffline, leerDia, fechaLarga } from './paseOffline.js';
import { ocultarDocumento } from './documento.js';
import { tieneDocumento, adultoSinDocumento, bloqueoActivo, avisoDocumento, bloqueoTrabajador } from './documentoTrabajador.js';
import { saldoAcompanantes, horaRD, ms as msFecha } from './acompanantes.js';
import { fechaAccesos } from './horaReal.js';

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

// Lo que el celular necesita para crear su pase sin internet (ver paseOffline.js).
export function datosPaseOffline(tipo, codigo) {
  if (!TIPOS[tipo] || !codigo) return null;
  return datosOffline(SECRET, tipo, String(codigo));
}

// Texto del QR fijo de un invitado para un día (aaaa-mm-dd).
export function textoPaseDia(codigo, fecha) {
  return tokenDia(SECRET, String(codigo), fecha);
}

// Verifica el pase. Devuelve { tipo, codigo, jti } (y `dia` si es el pase fijo
// de un invitado) o lanza error. Acepta los tres formatos:
//  - LL1…  pase que cambia solo, creado en el celular sin internet;
//  - LLD…  pase fijo del invitado, válido un solo día;
//  - JWT   pase que cambia, creado por el servidor (versiones anteriores).
export function verificarPase(token) {
  const offline = leerOffline(SECRET, token);
  if (offline) return offline;
  const dia = leerDia(SECRET, token);
  if (dia) return { tipo: 'visitante', codigo: dia.codigo, jti: null, dia: dia.dia };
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

// Dentro por CUALQUIER vía: el Portón (accesos) o el registro manual de la
// garita (visitas «dentro»). Así nadie entra ni sale dos veces por usar las
// dos vías.
export async function visitasGaritaDentro(visitanteId) {
  return db.all("SELECT id, fecha_entrada FROM visitas WHERE visitante_id = ? AND estado = 'dentro' ORDER BY id DESC", [visitanteId]);
}
export async function estaDentroTodo(tipo, sujetoId) {
  if (await estaDentro(tipo, sujetoId)) return true;
  return tipo === 'visitante' && (await visitasGaritaDentro(sujetoId)).length > 0;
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
    const MANUAL = ' Si aun así no se puede, búscalo en Visitas › «+ Registrar visita» (ahí sale si el propietario lo invitó para hoy).';
    let msg;
    if (err?.name === 'TokenExpiredError') {
      msg = 'Este QR ya venció. Si es una foto o una captura, no sirve: pide que abra su pase en el celular y muestre el código que cambia solo (no necesita internet). Si lo está mostrando en vivo, la hora de ese celular está atrasada: que abra el pase una vez con internet y se corrige solo.' + MANUAL;
    } else if (err?.motivo === 'adelantado') {
      msg = 'La hora de ese celular está adelantada y el QR no cuadra. Pide que abra su pase una vez con internet (la hora se corrige sola) y vuelva a mostrarlo.' + MANUAL;
    } else if (await esCodigoFijo(token)) {
      msg = 'Ese QR es el código suelto de la credencial (como el de un correo viejo) y no abre el portón. Pide que abra su credencial desde el enlace que le enviaron y muestre el código que aparece ahí.' + MANUAL;
    } else {
      msg = 'Este QR no es un pase de Lomas Lindas (o está alterado). Pide que abra su credencial desde el enlace que le enviaron y muestre el código que aparece ahí.' + MANUAL;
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
    if (usado) {
      const e = new Error('Este código ya se usó hace un momento. Si es la misma persona, espera unos segundos a que el código cambie y vuelve a escanear. Si es otra persona con una foto del QR, no la dejes pasar.');
      e.code = 'reuso'; throw e;
    }
  }

  const sujeto = await resolverSujeto(pase.tipo, pase.codigo);
  if (!sujeto) { const e = new Error('Credencial no encontrada'); e.code = 'sujeto'; throw e; }
  if (sujeto.activo === 0) { const e = new Error('Esta credencial está inactiva'); e.code = 'inactivo'; throw e; }
  // Invitación por WhatsApp sin completar: el invitado aún no escribió su nombre.
  if (pase.tipo === 'visitante' && Number(sujeto.nombre_pendiente) === 1) {
    const e = new Error('El invitado aún no ha escrito su nombre en la credencial. Pídele que abra su enlace y complete sus datos.'); e.code = 'inactivo'; throw e;
  }

  // Si entró por el registro manual de la garita, escanear ahora es su SALIDA.
  const garitaDentro = pase.tipo === 'visitante' ? await visitasGaritaDentro(sujeto.id) : [];
  let dentro = (await estaDentro(pase.tipo, sujeto.id)) || garitaDentro.length > 0;
  // El sistema ya le marcó la salida al vencer su invitación, pero se está
  // yendo ahora por el carril de salida: es su SALIDA (la confirma), no una
  // entrada nueva. Ver salidaAutomatica.js.
  if (!dentro && pase.tipo === 'visitante' && punto === 'salida' && await salidaAutomaticaReciente(sujeto.id)) dentro = true;
  // Pase fijo del invitado (captura o papel): vale solo su día y para entrar
  // una vez. Para SALIR siempre vale, aunque ya sea otro día.
  if (pase.dia) revisarPaseDia(pase, sujeto, dentro, punto);
  const direccion = dentro ? 'salida' : 'entrada';
  // La misma persona con otra ficha (misma cédula) que ya está dentro: no
  // entra dos veces (se revisa antes de abrir la barrera).
  if (pase.tipo === 'visitante' && direccion === 'entrada' && String(sujeto.documento || '').trim()) {
    const otras = await db.all('SELECT id, nombre FROM visitantes WHERE documento = ? AND id <> ?', [String(sujeto.documento).trim(), sujeto.id]);
    for (const o of otras) {
      if (await estaDentroTodo('visitante', o.id)) {
        const e = new Error(`${sujeto.nombre} ya está dentro con otro registro (${o.nombre}, misma cédula). No se registra dos veces. Si ya se fue sin escanear, márcale la salida en «Personas dentro» › «Marcar salida» y vuelve a escanear.`);
        e.code = 'reuso'; throw e;
      }
    }
  }

  // Trabajador del propietario sin cédula ni pasaporte: desde la fecha del
  // bloqueo no entra (antes de abrir la barrera). Ver documentoTrabajador.js.
  if (pase.tipo === 'empleado' && direccion === 'entrada' && bloqueoActivo() && !tieneDocumento(sujeto.documento)) {
    const e = new Error(bloqueoTrabajador(sujeto.nombre)); e.code = 'documento'; throw e;
  }

  // Brazo a abrir: el que indique el escáner (su carril) o, por defecto, la dirección.
  const puntoFinal = punto || direccion;
  // La barrera abre en entrada; en salida solo si está configurado.
  const abrirSalida = (await config('acceso_abrir_en_salida', '1')) === '1';
  const barrera = (direccion === 'entrada' || abrirSalida) ? await abrirBarrera('acceso', puntoFinal) : 'omitida';

  // Invitado con acompañantes: al entrar se registran los que PUEDEN entrar
  // (lo autorizado menos los que siguen dentro de una entrada anterior); el
  // guardia confirma después cuántos entraron de verdad (nunca más). Al salir
  // se anotan todos los que tiene dentro y el guardia confirma cuántos salen.
  const entraVisitante = pase.tipo === 'visitante' && direccion === 'entrada';
  const saleVisitante = pase.tipo === 'visitante' && direccion === 'salida';
  const autorizados = Math.max(0, Number(sujeto.acompanantes) || 0);
  const quedanDentro = pase.tipo === 'visitante' ? await saldoAcompanantes(sujeto.id) : 0;
  const cupo = Math.max(0, autorizados - quedanDentro);
  // ¿Vuelve a entrar hoy? La garita ve cuándo entró y salió antes.
  let reingreso = null;
  if (entraVisitante) {
    const antes = await db.get(
      `SELECT fecha, acompanantes FROM accesos
        WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' AND ${SQL.diaRD('fecha')} = ?
        ORDER BY id DESC LIMIT 1`,
      [sujeto.id, hoyRD()]
    );
    if (antes) {
      const salio = await db.get(
        "SELECT fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'salida' ORDER BY id DESC LIMIT 1",
        [sujeto.id]
      );
      reingreso = {
        entro_a: horaRD(antes.fecha), acompanantes_antes: Number(antes.acompanantes) || 0,
        salio_a: salio ? horaRD(salio.fecha) : null, quedan_dentro: quedanDentro, autorizados,
      };
    }
  }
  const acompanantes = entraVisitante ? (autorizados > 0 ? cupo : null) : saleVisitante ? quedanDentro : null;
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
  // Salió: se cierra también su visita de la garita (si entró por ahí).
  if (direccion === 'salida' && garitaDentro.length) {
    const ahora = new Date().toISOString();
    for (const v of garitaDentro) await db.run("UPDATE visitas SET estado = 'finalizada', fecha_salida = ? WHERE id = ?", [ahora, v.id]);
  }

  // Empleado del propietario: también sus dependientes (pueden entrar con él).
  // A los adultos sin documento se les marca (no entran desde la fecha del bloqueo).
  const dependientes = pase.tipo === 'empleado'
    ? (await db.all('SELECT nombre, parentesco, foto, fecha_nacimiento, documento FROM dependientes_empleado WHERE empleado_id = ? AND activo = 1 ORDER BY nombre', [sujeto.id]))
      .map(({ documento, fecha_nacimiento, ...d }) => ({ ...d, sin_documento: adultoSinDocumento({ documento, fecha_nacimiento }) }))
    : [];
  const avisoDoc = pase.tipo === 'empleado' && direccion === 'entrada'
    ? avisoDocumento([...(tieneDocumento(sujeto.documento) ? [] : [sujeto.nombre]), ...dependientes.filter((d) => d.sin_documento).map((d) => d.nombre)])
    : null;
  return {
    acceso_id: ins.lastID, direccion, barrera,
    acompanantes_autorizados: entraVisitante ? cupo : 0,
    // Invitado que entra: la garita confirma acompañantes y placa.
    confirmar_entrada: entraVisitante,
    reingreso,
    // Invitado que sale con acompañantes dentro: la garita confirma cuántos salen.
    confirmar_salida: saleVisitante && quedanDentro > 0,
    acompanantes_dentro: saleVisitante ? quedanDentro : 0,
    placa_declarada: placaDeclarada,
    // Solo los últimos dígitos: el encargado la compara con el documento físico.
    documento_registrado: ocultarDocumento(entraVisitante ? documento : saleVisitante ? sujeto.documento : null),
    aviso_documento: avisoDoc,
    bloqueo_documento: bloqueoActivo(),
    sujeto: { tipo: pase.tipo, id: sujeto.id, nombre: sujeto.nombre, propiedad: sujeto.propiedad || null, foto: sujeto.foto || null, dependientes },
  };
}

// Salida marcada A MANO (12-dic-2026): el visitante se fue sin escanear y
// seguía «dentro» (p. ej., días después). Registra su salida y la de todos sus
// acompañantes, sin abrir la barrera. Sirve para las dos vías: Portón (tabla
// accesos) y registro de la garita (tabla visitas).
// → { ok, porton, garita, acompanantes } o null si no estaba dentro.
// `fechaMs` (opcional): hora REAL en que salió (ver horaReal.js); sin ella, ahora.
// `opciones.barrera`: cómo se marcó ('manual' a mano; 'auto' la salida
// automática al vencer la invitación, ver salidaAutomatica.js); `opciones.nota` queda en la
// visita de la garita.
export async function registrarSalidaManual(visitanteId, usuarioId = null, fechaMs = null, opciones = {}) {
  const barrera = opciones.barrera || 'manual';
  const id = Number(visitanteId);
  const porton = await estaDentro('visitante', id);
  const quedan = await saldoAcompanantes(id);
  const garita = await db.all("SELECT id, notas FROM visitas WHERE visitante_id = ? AND estado = 'dentro'", [id]);
  if (!porton && !quedan && !garita.length) return null;
  const t = fechaMs || Date.now();
  if (porton) {
    await db.run(
      `INSERT INTO accesos (tipo_sujeto, sujeto_id, codigo, direccion, barrera, registrado_por, acompanantes, fecha)
       SELECT 'visitante', id, codigo, 'salida', ?, ?, ?, ? FROM visitantes WHERE id = ?`,
      [barrera, usuarioId, quedan, fechaAccesos(t), id]
    );
  } else if (quedan) {
    // Él ya había salido; solo quedaban sus acompañantes.
    await db.run("INSERT INTO accesos (tipo_sujeto, sujeto_id, direccion, acompanantes, barrera, registrado_por, fecha) VALUES ('acompanantes', ?, 'salida', ?, ?, ?, ?)", [id, quedan, barrera === 'manual' ? null : barrera, usuarioId, fechaAccesos(t)]);
  }
  for (const v of garita) {
    if (opciones.nota) {
      const notas = v.notas ? `${v.notas} · ${opciones.nota}` : opciones.nota;
      await db.run("UPDATE visitas SET estado = 'finalizada', fecha_salida = ?, notas = ? WHERE id = ?", [new Date(t).toISOString(), notas, v.id]);
    } else {
      await db.run("UPDATE visitas SET estado = 'finalizada', fecha_salida = ? WHERE id = ?", [new Date(t).toISOString(), v.id]);
    }
  }
  return { ok: true, porton, garita: garita.length, acompanantes: quedan };
}

// Salidas que marca el sistema (no la garita) al vencer la invitación.
// 'auto24' es el nombre de la primera versión (24 horas).
export const BARRERAS_AUTO = ['auto', 'auto24'];
// ¿Su último movimiento es una salida automática de las últimas 24 horas?
async function salidaAutomaticaReciente(visitanteId) {
  const u = await db.get(
    "SELECT direccion, barrera, fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? ORDER BY fecha DESC, id DESC LIMIT 1",
    [visitanteId]
  );
  return !!u && u.direccion === 'salida' && BARRERAS_AUTO.includes(u.barrera) && Date.now() - msFecha(u.fecha) < 24 * 60 * 60 * 1000;
}

// Última entrada de un visitante (Portón o garita): la salida no puede ser antes.
export async function ultimaEntrada(visitanteId) {
  const id = Number(visitanteId);
  const a = await db.get("SELECT fecha FROM accesos WHERE tipo_sujeto = 'visitante' AND sujeto_id = ? AND direccion = 'entrada' ORDER BY fecha DESC, id DESC LIMIT 1", [id]);
  const v = await db.get("SELECT fecha_entrada FROM visitas WHERE visitante_id = ? AND estado = 'dentro' ORDER BY id DESC LIMIT 1", [id]);
  const fechas = [a?.fecha, v?.fecha_entrada].filter(Boolean);
  return fechas.length ? fechas.reduce((x, y) => (msFecha(y) > msFecha(x) ? y : x)) : null;
}

// Reglas del pase fijo de un día (lanza con un mensaje que dice qué hacer).
function revisarPaseDia(pase, sujeto, dentro, punto) {
  // La invitación la crea o la cambia SOLO el propietario: la garita no
  // registra a mano a quien no está invitado para hoy.
  const MANUAL = ' Si aun así no se puede, búscalo en Visitas › «+ Registrar visita».';
  const falla = (msg, code = 'pase') => { const e = new Error(msg); e.code = code; throw e; };
  if (sujeto.tipo !== 'invitado') {
    falla('Este QR fijo es solo para invitados. Pide que abra su credencial desde el enlace y muestre el código que cambia solo.' + MANUAL);
  }
  if (dentro) {
    // Con una copia del QR, otra persona podría colarse «como salida» del
    // invitado que ya está dentro: en el carril de entrada no se acepta.
    if (punto === 'entrada') {
      falla(`${sujeto.nombre} ya entró con este pase y todavía no ha salido. Si quien lo muestra es otra persona con una copia del QR, no la dejes pasar: compara el nombre con su cédula. Si es el invitado que se va, cambia arriba al carril «Salida» y escanea otra vez.`, 'reuso');
    }
    return; // salida: siempre se permite
  }
  const hoy = hoyRD();
  // Invitado de varios días (fin de semana): el QR de su primer día sirve
  // hasta su último día (fecha_hasta), por si sale y vuelve a entrar.
  const primerDia = sujeto.fecha_visita ? String(sujeto.fecha_visita).slice(0, 10) : null;
  const ultimoDia = sujeto.fecha_hasta && String(sujeto.fecha_hasta).slice(0, 10) > (primerDia || '') ? String(sujeto.fecha_hasta).slice(0, 10) : null;
  if (pase.dia < hoy && ultimoDia && pase.dia === primerDia && hoy <= ultimoDia) return;
  if (pase.dia < hoy) {
    falla(`Este pase era para el ${fechaLarga(pase.dia)} y ya venció. Pide al propietario que cambie el día en su portal (Invitados › «Cambiar día») y le reenvíe el enlace.`);
  }
  if (sujeto.fecha_visita && String(sujeto.fecha_visita).slice(0, 10) !== pase.dia) {
    falla(`Este QR es de una fecha que ya no vale: el propietario cambió el día de la visita al ${fechaLarga(sujeto.fecha_visita)}. Pide que abra el enlace de su invitación otra vez y muestre el QR nuevo.`);
  }
  if (pase.dia > hoy) {
    falla(`Este pase es para el ${fechaLarga(pase.dia)}. Hoy todavía no vale. Si debe entrar hoy, el propietario puede cambiar el día en su portal (Invitados › «Cambiar día») y reenviarle el enlace.`);
  }
}

// Dirección sugerida (para mostrar en el escáner antes de confirmar).
export async function estadoSujeto(tipo, codigo) {
  const sujeto = await resolverSujeto(tipo, codigo);
  if (!sujeto) return null;
  const dentro = await estaDentroTodo(tipo, sujeto.id);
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
