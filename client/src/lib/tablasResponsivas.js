// Tablas que en el celular se muestran como tarjetas.
// A cada <td> de una <table className="tabla-resp"> le pone data-label con el
// texto de su encabezado (<th>), para que el CSS lo muestre como
// "Etiqueta: valor". Así no hay que repetir las etiquetas en cada página.
function etiquetar() {
  document.querySelectorAll('table.tabla-resp').forEach((tabla) => {
    const titulos = [...tabla.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    tabla.querySelectorAll('tbody tr').forEach((tr) => {
      [...tr.children].forEach((td, i) => {
        const etq = titulos[i] ?? '';
        if (td.getAttribute('data-label') !== etq) td.setAttribute('data-label', etq);
      });
    });
  });
}

export function activarTablasResponsivas() {
  let pendiente = false;
  const programar = () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; etiquetar(); });
  };
  new MutationObserver(programar).observe(document.body, { childList: true, subtree: true });
  programar();
}
