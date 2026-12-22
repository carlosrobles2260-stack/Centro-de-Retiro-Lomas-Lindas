// Fecha de la base en formato «AAAA-MM-DD».
// En PostgreSQL (producción) las columnas DATE llegan como objetos Date
// (medianoche local); en SQLite, como texto. String(fecha).slice(0, 10) con un
// Date da «Sat Dec 05», que no es una fecha válida: por eso se usa esta función.
export const isoFecha = (v) => (v instanceof Date
  ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  : String(v ?? '').slice(0, 10));
