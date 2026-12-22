// Documento de identidad del visitante: cédula dominicana o pasaporte.
// - Cédula: 11 dígitos, se guarda como 000-0000000-0. El último dígito es
//   verificador (algoritmo de Luhn). Algunas cédulas antiguas no lo cumplen,
//   por eso un dígito verificador que no cuadra es un AVISO, no un rechazo.
// - Pasaporte: letras y números (5 a 15), en mayúsculas.

// Con { pasaporte: true } se acepta como pasaporte aunque solo tenga números
// (p. ej., los de EE. UU. son 9 dígitos); sin eso, solo números = cédula.
// → { valor, tipo: 'cedula' | 'pasaporte', verificador_ok } o { error }
export function normalizarDocumento(entrada, { pasaporte = false } = {}) {
  const s = String(entrada ?? '').trim().toUpperCase();
  if (!s) return { valor: null };
  const digitos = s.replace(/\D/g, '');
  if (!pasaporte && !/[A-Z]/.test(s)) {
    if (digitos.length !== 11) return { error: 'La cédula debe tener 11 números. Cópiala tal como sale en el carnet (los guiones no importan). Si es un pasaporte, marca que es pasaporte y escríbelo tal cual.' };
    return {
      valor: `${digitos.slice(0, 3)}-${digitos.slice(3, 10)}-${digitos.slice(10)}`,
      tipo: 'cedula',
      verificador_ok: verificadorCedula(digitos),
    };
  }
  const pas = s.replace(/[^A-Z0-9]/g, '');
  if (pas.length < 5 || pas.length > 15) return { error: 'El pasaporte debe tener entre 5 y 15 letras o números.' };
  return { valor: pas, tipo: 'pasaporte', verificador_ok: true };
}

// Dígito verificador de la cédula (Luhn sobre los 10 primeros dígitos).
export function verificadorCedula(digitos) {
  if (!/^\d{11}$/.test(digitos)) return false;
  let suma = 0;
  for (let i = 0; i < 10; i++) {
    let n = Number(digitos[i]) * (i % 2 === 0 ? 1 : 2);
    if (n > 9) n -= 9;
    suma += n;
  }
  return (10 - (suma % 10)) % 10 === Number(digitos[10]);
}

// Para mostrar en la garita sin exponer el documento completo: •••-•••4567-8
export function ocultarDocumento(doc) {
  const s = String(doc || '');
  if (!s) return null;
  if (/^\d{3}-\d{7}-\d$/.test(s)) return `•••-•••${s.slice(8)}`;
  return s.length > 4 ? '•'.repeat(s.length - 4) + s.slice(-4) : s;
}

// ¿El formulario indicó que el documento es un pasaporte? (campo documento_tipo)
export const esPasaporte = (cuerpo) => String(cuerpo?.documento_tipo || '').toLowerCase() === 'pasaporte';
