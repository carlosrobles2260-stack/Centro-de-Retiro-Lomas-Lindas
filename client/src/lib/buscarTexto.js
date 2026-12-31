// Búsqueda en listas de la pantalla: sin tildes ni mayúsculas, y todas las
// palabras deben aparecer («pena a123» encuentra a Peña con placa A123456).
export const normalizarTexto = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const palabrasBusqueda = (t) => normalizarTexto(t).split(/\s+/).filter(Boolean);
export function coincide(palabras, ...datos) {
  if (!palabras.length) return true;
  const texto = normalizarTexto(datos.filter((d) => d != null && d !== '').join(' '));
  const compacto = texto.replace(/[^a-z0-9]/g, '');
  return palabras.every((p) => texto.includes(p) || (/[a-z0-9]/.test(p) && compacto.includes(p.replace(/[^a-z0-9]/g, ''))));
}
