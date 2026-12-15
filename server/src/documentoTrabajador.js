// Documento obligatorio de los trabajadores de los propietarios y de sus
// dependientes mayores de edad (13-dic-2026). Regla de la Directiva: ningún
// propietario puede hacerse responsable de una persona indocumentada,
// nacional o extranjera. Sin cédula o pasaporte no se registra.
// - Trabajador nuevo: documento obligatorio.
// - Al editar: no se puede dejar vacío; si es un registro viejo sin
//   documento, hay que completarlo para guardar cambios (salvo desactivarlo).
// - Dependiente: si tiene 18 años o más, documento obligatorio; sin fecha de
//   nacimiento no se sabe si es menor, así que se pide una de las dos cosas.
import { hoyRD } from './db.js';

export const MAYORIA_EDAD = 18;

// Un documento válido: al menos 5 letras o números (cédula 001-0000000-1,
// pasaporte AB1234567). Evita que se escriba «-», «no tiene» o «0».
export function tieneDocumento(v) {
  const t = String(v ?? '').replace(/[^0-9a-z]/gi, '');
  return t.length >= 5 && !/^0+$/.test(t);
}

// Edad en años cumplidos hoy (zona RD). null si la fecha no sirve.
export function edadEn(fechaNacimiento, hoy = hoyRD()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fechaNacimiento || ''));
  if (!m) return null;
  const [a, b, c] = hoy.split('-').map(Number);
  let edad = a - Number(m[1]);
  if (b < Number(m[2]) || (b === Number(m[2]) && c < Number(m[3]))) edad -= 1;
  return edad >= 0 && edad < 130 ? edad : null;
}

const desactivando = (cuerpo) => cuerpo && cuerpo.activo !== undefined && [0, '0', false, 'false'].includes(cuerpo.activo);

const FALTA_TRABAJADOR = 'Falta la cédula o el pasaporte del trabajador. Sin documento no puede trabajar en el residencial: pídeselo al propietario y escríbelo aquí antes de guardar.';

// → mensaje con la solución, o null si se puede guardar.
// `actual`: la ficha guardada (al editar) o null (al crear).
export function revisarTrabajador(cuerpo, actual = null) {
  if (actual && desactivando(cuerpo)) return null;
  const doc = cuerpo?.documento !== undefined ? cuerpo.documento : actual?.documento;
  if (tieneDocumento(doc)) return null;
  // Un cambio que no toca el documento (p. ej. solo la foto) se deja pasar.
  if (actual && cuerpo?.documento === undefined) return null;
  return FALTA_TRABAJADOR;
}

export function revisarDependiente(cuerpo, actual = null) {
  if (actual && desactivando(cuerpo)) return null;
  const valor = (c) => (cuerpo?.[c] !== undefined ? cuerpo[c] : actual?.[c]);
  const nombre = String(valor('nombre') || '').trim() || 'el dependiente';
  if (tieneDocumento(valor('documento'))) return null;
  const fecha = valor('fecha_nacimiento');
  const edad = edadEn(fecha);
  if (edad == null) {
    return `Falta la fecha de nacimiento de ${nombre} para saber si es menor de edad. Si tiene ${MAYORIA_EDAD} años o más, escribe también su cédula o pasaporte.`;
  }
  if (edad >= MAYORIA_EDAD) {
    return `${nombre} tiene ${edad} años: falta su cédula o pasaporte. Sin documento un adulto no puede entrar al residencial; pídeselo al trabajador y escríbelo aquí antes de guardar.`;
  }
  return null;
}

// ---- Bloqueo en la garita (aprobado por Carlos el 13-dic-2026) ----
// Una semana de aviso para que la oficina complete los registros viejos:
// hasta el día anterior la garita solo ve un aviso; desde BLOQUEO_DESDE no se
// registra la ENTRADA de un trabajador ni de un dependiente adulto sin
// documento (la salida siempre se permite). Si la persona trae su cédula, la
// garita la anota en el momento (Visitas › «📷 Escanear QR») y entra.
export const BLOQUEO_DESDE = '2026-12-20';
const BLOQUEO_TEXTO = 'el sábado 20 de diciembre';
// (Las pruebas cambian la fecha con BLOQUEO_DOCUMENTO_DESDE.)
export const bloqueoActivo = (hoy = hoyRD()) => hoy >= (process.env.BLOQUEO_DOCUMENTO_DESDE || BLOQUEO_DESDE);

// Dependiente que necesita documento y no lo tiene (adulto, o sin fecha de nacimiento).
export function adultoSinDocumento(d, hoy = hoyRD()) {
  if (tieneDocumento(d?.documento)) return false;
  const edad = edadEn(d?.fecha_nacimiento, hoy);
  return edad == null || edad >= MAYORIA_EDAD;
}

const COMO_ANOTAR = 'Si trae su cédula o pasaporte, escanéalo en Visitas › «📷 Escanear QR», anota el documento y registra la entrada ahí.';

// Aviso para la garita mientras no se activa el bloqueo (o null).
export function avisoDocumento(nombres, hoy = hoyRD()) {
  if (!nombres.length || bloqueoActivo(hoy)) return null;
  const quien = nombres.join(', ');
  const verbo = nombres.length === 1 ? 'no tiene' : 'no tienen';
  return `⚠ ${quien} ${verbo} cédula ni pasaporte registrado. Desde ${BLOQUEO_TEXTO} no podrá${nombres.length === 1 ? '' : 'n'} entrar sin documento. ${COMO_ANOTAR}`;
}

// Mensaje del bloqueo (ya activo) para un trabajador.
// `como`: qué hacer si trae el documento (cambia entre el Portón y Visitas).
export function bloqueoTrabajador(nombre, como = COMO_ANOTAR) {
  return `${nombre} no puede entrar: no tiene cédula ni pasaporte registrado (regla de la Directiva: nadie entra sin documento). ${como} Si no lo trae, no puede pasar: avísale a su propietario.`;
}

// Mensaje del bloqueo para dependientes adultos que vienen con el trabajador.
export function bloqueoDependientes(nombres, trabajador) {
  const varios = nombres.length > 1;
  return `${nombres.join(', ')} ${varios ? 'son mayores de edad y no tienen' : 'es mayor de edad y no tiene'} cédula ni pasaporte registrado: no ${varios ? 'pueden' : 'puede'} entrar. Si ${varios ? 'traen' : 'trae'} el documento, anótalo abajo; si no, desmárca${varios ? 'los' : 'lo'} para registrar la entrada de ${trabajador}.`;
}
