// Identidad reservada del denunciante.
//
// Cuando un residente hace una denuncia (incidente con origen «residente»),
// su nombre lo ven solo la oficina y el personal de seguridad, que necesitan
// contactarlo para atenderla. La Presidencia y la Directiva ven la denuncia,
// pero no quién la hizo. Los incidentes que reporta el personal no cambian.
export const VEN_DENUNCIANTE = ['admin', 'administracion', 'supervisor', 'jefe_garita', 'patrullero', 'seguridad'];

export const veDenunciante = (rol) => VEN_DENUNCIANTE.includes(rol);

// Quita los datos del denunciante de una fila (o lista de filas) si el rol no
// debe verlos. `campos`: columnas que identifican a quien denunció.
export function ocultarDenunciante(rol, filas, campos = ['reportado_por', 'reportado_por_nombre']) {
  if (veDenunciante(rol) || filas == null) return filas;
  const limpiar = (f) => {
    if (!f || f.origen !== 'residente') return f;
    const copia = { ...f };
    for (const c of campos) if (c in copia) copia[c] = null;
    return copia;
  };
  return Array.isArray(filas) ? filas.map(limpiar) : limpiar(filas);
}
