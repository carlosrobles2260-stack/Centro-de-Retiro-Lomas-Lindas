// Cuentas INSTITUCIONALES de la Directiva: una por cargo, no por persona.
//
// - El usuario es fijo y no es un correo personal: «presidencia»,
//   «tesoreria»… (internamente presidencia@directiva.lomaslindas).
// - El rol es fijo según el cargo y no se cambia desde «Usuarios».
// - Cuando entra una Directiva nueva, la oficina hace el «Traspaso de cargo»:
//   se pone el nombre del nuevo titular, la clave anterior deja de servir, se
//   cierran las sesiones abiertas y se desvincula su Telegram. El nuevo
//   titular entra con su tarjeta (enlace o clave temporal) y crea SU clave.
// - La cuenta personal de propietario de cada miembro sigue aparte, con su
//   correo personal.

export const DOMINIO_CARGO = 'directiva.lomaslindas';

// Orden de presentación. «cargo» es como aparece en la galería de la
// Directiva (tabla directiva), para tomar de ahí al titular actual.
export const CARGOS = [
  { clave: 'presidencia',     titulo: 'Presidencia',     cargo: 'Presidente',     rol: 'presidente' },
  { clave: 'vicepresidencia', titulo: 'Vicepresidencia', cargo: 'Vicepresidente', rol: 'directiva' },
  { clave: 'secretaria',      titulo: 'Secretaría',      cargo: 'Secretario',     rol: 'directiva' },
  { clave: 'tesoreria',       titulo: 'Tesorería',       cargo: 'Tesorero',       rol: 'directiva' },
  { clave: 'vocal1',          titulo: 'Vocal 1',         cargo: 'Vocal',          rol: 'directiva', vocal: 1 },
  { clave: 'vocal2',          titulo: 'Vocal 2',         cargo: 'Vocal',          rol: 'directiva', vocal: 2 },
  { clave: 'vocal3',          titulo: 'Vocal 3',         cargo: 'Vocal',          rol: 'directiva', vocal: 3 },
];

export const cargoPorClave = (clave) => CARGOS.find((c) => c.clave === clave) || null;
export const correoDelCargo = (clave) => `${clave}@${DOMINIO_CARGO}`;
export const esCorreoDeCargo = (email) => String(email || '').trim().toLowerCase().endsWith(`@${DOMINIO_CARGO}`);

// En el inicio de sesión se puede escribir solo «presidencia» (sin @…).
export function normalizarUsuario(texto) {
  const t = String(texto || '').trim().toLowerCase();
  if (!t || t.includes('@')) return t;
  return cargoPorClave(t) ? correoDelCargo(t) : t;
}
