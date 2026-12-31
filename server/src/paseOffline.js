// Pases que funcionan SIN INTERNET en el celular de quien entra (v115).
// Prueba de Carlos en la garita (6-dic-2026): los invitados copiaban o le
// tomaban foto al QR que cambia, y además hacía falta internet en el portón.
//
// 1) Pase que cambia solo, hecho en el propio celular (propietarios,
//    inquilinos, empleados y familiares):
//      LL1.<letra>.<código>.<n>.<firma>
//    n = número de la ventana de 30 segundos. La firma sale de una clave
//    propia de cada credencial que el celular recibe una vez (con internet)
//    y guarda. Después crea el código nuevo cada 30 s sin señal. La garita
//    (que sí tiene internet) lo comprueba aquí. Una foto o captura deja de
//    valer en un minuto y medio, y cada código se acepta una sola vez.
//
// 2) Pase fijo del invitado, válido SOLO el día de la visita:
//      LLD.<código>.<aaaammdd>.<firma>
//    Sirve en captura, foto o papel. La garita compara el nombre y la cédula,
//    y no deja entrar dos veces seguidas con el mismo pase.
import crypto from 'node:crypto';

export const PASO_S = 30;            // cada código dura una ventana de 30 s
const ATRAS = 2, ADELANTE = 1;       // ventanas aceptadas: ~60-90 s de vida

export const LETRA = { propietario: 'p', visitante: 'v', empleado: 'e', inquilino: 'i' };
const TIPO_DE_LETRA = Object.fromEntries(Object.entries(LETRA).map(([t, l]) => [l, t]));

const b64u = (buf) => Buffer.from(buf).toString('base64url');
const hmac = (clave, texto) => crypto.createHmac('sha256', clave).update(texto).digest();

function iguales(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function errorPase(motivo, mensaje) {
  const e = new Error(mensaje || 'Pase no válido');
  e.motivo = motivo;
  if (motivo === 'vencido') e.name = 'TokenExpiredError';
  return e;
}

// ===== 1) Pase que cambia solo =====

// Clave propia de una credencial (base64url). La recibe solo quien ya puede
// ver ese pase: el dueño en su portal o quien tiene el enlace de la credencial.
export function claveOffline(secreto, tipo, codigo) {
  return b64u(hmac(secreto, `off1|${tipo}|${codigo}`));
}

function firmaOffline(claveB64, letra, codigo, n) {
  return b64u(hmac(Buffer.from(claveB64, 'base64url'), `${letra}.${codigo}.${n}`)).slice(0, 16);
}

export const ventana = (ms = Date.now()) => Math.floor(ms / 1000 / PASO_S);

// Lo que el celular necesita para crear sus códigos (sin el secreto general).
export function datosOffline(secreto, tipo, codigo) {
  return { l: LETRA[tipo], c: codigo, k: claveOffline(secreto, tipo, codigo), paso: PASO_S };
}

// Mismo cálculo que hace el celular (sirve para las pruebas).
export function tokenOffline(secreto, tipo, codigo, ms = Date.now()) {
  const n = ventana(ms);
  return `LL1.${LETRA[tipo]}.${codigo}.${n}.${firmaOffline(claveOffline(secreto, tipo, codigo), LETRA[tipo], codigo, n)}`;
}

// Devuelve null si el texto no tiene este formato. Si lo tiene pero no vale, lanza.
export function leerOffline(secreto, texto, ms = Date.now()) {
  const t = String(texto ?? '').trim();
  if (!t.startsWith('LL1.')) return null;
  const partes = t.split('.');
  if (partes.length !== 5) throw errorPase('formato');
  const [, letra, codigo, nTxt, firma] = partes;
  const tipo = TIPO_DE_LETRA[letra];
  const n = Number(nTxt);
  if (!tipo || !codigo || !Number.isInteger(n) || !firma) throw errorPase('formato');
  const esperada = firmaOffline(claveOffline(secreto, tipo, codigo), letra, codigo, n);
  if (!iguales(firma, esperada)) throw errorPase('firma');
  const ahora = ventana(ms);
  if (n < ahora - ATRAS) throw errorPase('vencido');
  if (n > ahora + ADELANTE) throw errorPase('adelantado');
  // jti: cada código (ventana) se acepta una sola vez.
  return { tipo, codigo, jti: `o${letra}:${codigo}:${n}` };
}

// ===== 2) Pase fijo del invitado (un día) =====

const diaCompacto = (fecha) => String(fecha).replace(/-/g, '');

export function tokenDia(secreto, codigo, fecha) {
  const dia = diaCompacto(fecha);
  return `LLD.${codigo}.${dia}.${b64u(hmac(secreto, `dia1|${codigo}|${dia}`)).slice(0, 16)}`;
}

// Devuelve null si no es este formato; { codigo, dia: 'aaaa-mm-dd' } si la firma es buena.
export function leerDia(secreto, texto) {
  const t = String(texto ?? '').trim();
  if (!t.startsWith('LLD.')) return null;
  const partes = t.split('.');
  if (partes.length !== 4) throw errorPase('formato');
  const [, codigo, dia, firma] = partes;
  if (!codigo || !/^\d{8}$/.test(dia)) throw errorPase('formato');
  const esperada = b64u(hmac(secreto, `dia1|${codigo}|${dia}`)).slice(0, 16);
  if (!iguales(firma, esperada)) throw errorPase('firma');
  return { codigo, dia: `${dia.slice(0, 4)}-${dia.slice(4, 6)}-${dia.slice(6, 8)}` };
}

// «sábado 7 de diciembre» (la fecha es un día de calendario, sin hora).
export function fechaLarga(fecha) {
  const d = new Date(`${String(fecha).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return String(fecha);
  return d.toLocaleDateString('es-DO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '');
}
