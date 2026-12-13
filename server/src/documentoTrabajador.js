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
