// Regla de Lomas Lindas: a los invitados y familiares de un propietario los
// invita SOLO el propietario, desde su cuenta. La garita y la oficina no los
// crean ni los cambian de propietario: solo registran la entrada de quien ya
// está invitado para hoy. Los proveedores y contratistas sí los puede
// registrar la garita.
import { hoyRD } from './db.js';
import { fechaLarga } from './paseOffline.js';

export const SOLO_DEL_PROPIETARIO = ['invitado', 'familiar'];

export const SOLO_PROPIETARIO_CREA =
  'Los invitados y familiares los agrega solo el propietario desde su cuenta (Mi cuenta › Invitados o Familia). ' +
  'Si la persona está en la garita, llama al propietario para que le envíe la invitación; cuando le llegue, escanea su QR. ' +
  'Si es un proveedor o contratista, elige el tipo «Proveedor».';

// ¿Se puede registrar a mano la entrada de este visitante hoy?
// Devuelve el aviso (que dice qué hacer) o null si puede entrar.
export function revisarEntradaManual(v, hoy = hoyRD()) {
  if (!v) return 'Ese visitante ya no existe. Toca «Cancelar», vuelve a abrir el formulario y búscalo otra vez.';
  if (!SOLO_DEL_PROPIETARIO.includes(v.tipo)) return null;
  if (Number(v.nombre_pendiente) === 1) {
    return 'Esta invitación todavía no se ha abierto: el invitado no ha escrito su nombre. Pídele que abra el enlace que le envió el propietario y complete sus datos; después escanea su QR.';
  }
  const dia = v.fecha_visita ? String(v.fecha_visita).slice(0, 10) : null;
  if (v.tipo === 'invitado' && dia && dia !== hoy) {
    return `La invitación de ${v.nombre} es para el ${fechaLarga(dia)}, no para hoy. ` +
      'Llama al propietario: él puede cambiar el día desde su cuenta (Invitados › «Cambiar día»). Después búscalo aquí otra vez o escanea su QR.';
  }
  return null;
}
