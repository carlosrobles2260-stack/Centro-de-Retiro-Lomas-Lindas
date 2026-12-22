// Búsqueda de texto en las listas (?buscar=…), igual en SQLite y PostgreSQL:
// sin tildes ni mayúsculas («mejia» encuentra «Mejía»), y todas las palabras
// deben aparecer en algún dato de la fila (nombre, alias, correo, placa…).
// Se filtra en el servidor ANTES de dividir en páginas, así encuentra a la
// persona aunque esté en otra página. Las listas del ERP son de cientos de
// filas, no de millones: filtrarlas en memoria es rápido.
export const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const textoDeFila = (fila) => normalizar(Object.values(fila)
  .filter((v) => v != null && (typeof v !== 'object' || v instanceof Date))
  .join(' '));

export function palabrasDe(buscar) {
  return normalizar(String(buscar || '').slice(0, 100)).split(/\s+/).filter(Boolean);
}

export function filtrarFilas(filas, buscar) {
  const palabras = palabrasDe(buscar);
  if (!palabras.length) return filas;
  const encontradas = filas.filter((f) => { const t = textoDeFila(f); return palabras.every((w) => t.includes(w)); });
  // Al buscar «23», la fila con un dato exactamente igual (carnet 23, una
  // cédula…) va primero, antes que 123, 230, 231…
  const b = normalizar(String(buscar).trim());
  const exacta = (f) => Object.values(f).some((v) => v != null && typeof v !== 'object' && normalizar(String(v).trim()) === b);
  return [...encontradas.filter(exacta), ...encontradas.filter((f) => !exacta(f))];
}

// Responde { datos, total, pagina, limite, paginas } a partir de filas ya filtradas.
export function paginarEnMemoria(req, filas) {
  const pagina = Math.max(1, parseInt(req.query.pagina, 10) || 1);
  const limite = Math.min(100, Math.max(1, parseInt(req.query.limite, 10) || 20));
  const total = filas.length;
  return { datos: filas.slice((pagina - 1) * limite, pagina * limite), total, pagina, limite, paginas: Math.max(1, Math.ceil(total / limite)) };
}
