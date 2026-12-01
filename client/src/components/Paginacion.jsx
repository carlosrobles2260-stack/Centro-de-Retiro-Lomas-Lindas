// Controles de paginación reutilizables (Anterior / Página X de Y / Siguiente).
export default function Paginacion({ pagina, paginas, total, onCambio, etiqueta = 'registro', etiquetaPlural }) {
  if (!paginas || paginas <= 1) return null;
  const nombre = total === 1 ? etiqueta : (etiquetaPlural || `${etiqueta}s`);
  // Al cambiar de página, vuelve al inicio de la lista (en el celular el botón
  // queda abajo y la página nueva se quedaba mostrando el final).
  const ir = (n) => {
    onCambio(n);
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      document.querySelector('.contenido')?.scrollTo?.({ top: 0, behavior: 'smooth' });
    } catch { /* sin efecto si el navegador no lo permite */ }
  };
  return (
    <div className="paginacion">
      <button className="secundario" disabled={pagina <= 1} onClick={() => ir(Math.max(1, pagina - 1))}>‹ Anterior</button>
      <span className="paginacion-info">
        Página {pagina} de {paginas}{total ? ` · ${total} ${nombre}` : ''}
      </span>
      <button className="secundario" disabled={pagina >= paginas} onClick={() => ir(Math.min(paginas, pagina + 1))}>Siguiente ›</button>
    </div>
  );
}
