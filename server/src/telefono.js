// Teléfono / WhatsApp de un invitado (opcional). Se guarda como 809-555-0123;
// los de otro país, con + y su código (+34600111222).
const AYUDA = 'completo, con el código de área: por ejemplo 809-555-0123 (si es de otro país, empieza con + y el código del país). Si no quieres darlo, déjalo vacío.';
export const ERROR_TEL_INVITADO = `Escribe tu número de WhatsApp ${AYUDA}`;
export const ERROR_TEL_PROPIETARIO = `Escribe el número de WhatsApp de tu invitado ${AYUDA.replace('Si no quieres darlo, déjalo vacío.', 'Si no lo sabes, déjalo vacío.')}`;

export function normalizarTelefono(entrada, error = ERROR_TEL_INVITADO) {
  const s = String(entrada ?? '').trim();
  if (!s) return { valor: null };
  let d = s.replace(/\D/g, '');
  if (s.startsWith('+') && !s.startsWith('+1')) {
    return d.length >= 8 && d.length <= 15 ? { valor: '+' + d } : { error };
  }
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10) return { error };
  return { valor: `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` };
}
