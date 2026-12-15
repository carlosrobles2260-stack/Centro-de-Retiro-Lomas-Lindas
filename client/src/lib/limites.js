// Máximo de acompañantes por invitación (el servidor usa el mismo número:
// server/src/routes/miCuenta.js). Alcanza para un autobús de 50 pasajeros.
export const MAX_ACOMPANANTES = 60;

// Número escrito a mano en un contador: entero entre 0 y el máximo.
export const acotarAcompanantes = (v) => Math.max(0, Math.min(MAX_ACOMPANANTES, Math.trunc(Number(v) || 0)));

// Al llegar al máximo se explica qué hacer, para que el propietario lo
// resuelva solo (sin llamar a la administración).
export const AVISO_MAXIMO = `Máximo ${MAX_ACOMPANANTES} por invitación. ¿Son más? Deja ${MAX_ACOMPANANTES} aquí y crea otra invitación para el resto (por ejemplo, a nombre del chofer).`;
