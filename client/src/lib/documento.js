// Revisión en el celular de la cédula / pasaporte que escribe la garita
// (misma regla que server/src/documento.js).
// Con { pasaporte: true } acepta pasaportes de solo números (EE. UU., etc.).
export function revisarDocumento(entrada, { pasaporte = false } = {}) {
  const s = String(entrada ?? '').trim().toUpperCase();
  if (!s) return { vacio: true };
  const digitos = s.replace(/\D/g, '');
  if (!pasaporte && !/[A-Z]/.test(s)) {
    if (digitos.length !== 11) return { error: `La cédula tiene 11 dígitos (van ${digitos.length}). Si es un pasaporte, marca que es pasaporte.` };
    let suma = 0;
    for (let i = 0; i < 10; i++) { let n = Number(digitos[i]) * (i % 2 === 0 ? 1 : 2); if (n > 9) n -= 9; suma += n; }
    const ok = (10 - (suma % 10)) % 10 === Number(digitos[10]);
    return { tipo: 'cedula', valor: `${digitos.slice(0, 3)}-${digitos.slice(3, 10)}-${digitos.slice(10)}`, aviso: ok ? null : 'El último dígito no cuadra: revisa que esté bien escrita.' };
  }
  const pas = s.replace(/[^A-Z0-9]/g, '');
  if (pas.length < 5 || pas.length > 15) return { error: 'El pasaporte tiene entre 5 y 15 letras o números.' };
  return { tipo: 'pasaporte', valor: pas };
}

// Cédula o pasaporte obligatorio de los trabajadores de los propietarios y de
// sus dependientes de 18 años o más (regla de la Directiva, 13-dic-2026: nadie
// entra sin documento). Igual que server/src/documentoTrabajador.js.
export const MAYORIA_EDAD = 18;

// ¿Hay un documento anotado? Al menos 5 letras o números: no vale «-», «no» ni «0».
export function tieneDocumento(v) {
  const t = String(v ?? '').replace(/[^0-9a-z]/gi, '');
  return t.length >= 5 && !/^0+$/.test(t);
}
