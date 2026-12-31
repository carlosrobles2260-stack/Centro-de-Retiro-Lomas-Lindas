// Las librerías de exportación (xlsx, jspdf) son pesadas, así que se cargan
// de forma diferida (dynamic import) solo cuando el usuario exporta.

// Convierte filas de datos usando una definición de columnas [{ key, label, fmt?, formato? }].
function materializar(columnas, filas) {
  const encabezados = columnas.map((c) => c.label);
  const cuerpo = filas.map((f) => columnas.map((c) => {
    const valor = c.key.split('.').reduce((o, k) => (o ? o[k] : undefined), f);
    return c.fmt ? c.fmt(valor, f) : (valor ?? '');
  }));
  return { encabezados, cuerpo };
}

// hojasExtra (opcional): [{ hoja, columnas, filas }] otras pestañas del mismo archivo.
// titulo / subtitulo (opcionales): van arriba de la primera hoja, antes de los encabezados.
export async function exportarExcel({ nombre, hoja = 'Reporte', columnas, filas, hojasExtra = [], titulo, subtitulo }) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  [{ hoja, columnas, filas }, ...hojasExtra].forEach((h, n) => {
    const { encabezados, cuerpo } = materializar(h.columnas, h.filas);
    const arriba = n === 0 ? [titulo, subtitulo].filter(Boolean).map((t) => [t]) : [];
    if (arriba.length) arriba.push([]);
    const off = arriba.length; // fila de los encabezados
    const ws = XLSX.utils.aoa_to_sheet([...arriba, encabezados, ...cuerpo]);
    ws['!cols'] = h.columnas.map((c) => ({ wch: c.ancho || 18 }));
    // Columnas con «formato» (p. ej. '#,##0.00'): se aplica a sus celdas numéricas.
    h.columnas.forEach((c, j) => {
      if (!c.formato) return;
      for (let i = 1; i <= cuerpo.length; i++) {
        const celda = ws[XLSX.utils.encode_cell({ r: off + i, c: j })];
        if (celda && celda.t === 'n') celda.z = c.formato;
      }
    });
    // Filtros de Excel en los encabezados (para ordenar y filtrar ahí mismo).
    if (cuerpo.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: off, c: 0 }, e: { r: off + cuerpo.length, c: h.columnas.length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, String(h.hoja).slice(0, 31));
  });
  XLSX.writeFile(wb, `${nombre}.xlsx`);
}

// PDF con el membrete. Cada columna puede llevar alinear ('right' para montos),
// negrita y anchoPdf (mm). «pie» (opcional): línea final, p. ej. el total.
// Cada hoja lleva al pie la fecha y «Página X de Y».
export async function exportarPDF({ titulo, subtitulo, nombre, columnas, filas, pie, orientacion }) {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF({ orientation: orientacion || (columnas.length > 5 ? 'landscape' : 'portrait') });
  const { encabezados, cuerpo } = materializar(columnas, filas);

  doc.setFontSize(16);
  doc.setTextColor(47, 110, 79); // verde Lomas Lindas
  doc.text('Centro de Retiro Lomas Lindas', 14, 18);
  doc.setFontSize(12);
  doc.setTextColor(40);
  doc.text(titulo, 14, 26);
  if (subtitulo) {
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(subtitulo, 14, 32);
  }

  const columnStyles = {};
  columnas.forEach((c, j) => {
    const st = {};
    if (c.alinear) st.halign = c.alinear;
    if (c.negrita) st.fontStyle = 'bold';
    if (c.anchoPdf) st.cellWidth = c.anchoPdf;
    if (Object.keys(st).length) columnStyles[j] = st;
  });
  const fecha = new Date().toLocaleString('es-DO');
  const totalPaginas = '{total_paginas}';
  autoTable(doc, {
    head: [encabezados],
    body: cuerpo,
    startY: subtitulo ? 36 : 30,
    margin: { bottom: 16 },
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak', valign: 'middle' },
    headStyles: { fillColor: [47, 110, 79], textColor: 255 },
    alternateRowStyles: { fillColor: [240, 246, 242] },
    columnStyles,
    // Encabezado verde repetido en cada hoja; al pie, fecha y número de página.
    didDrawPage: (d) => {
      const alto = doc.internal.pageSize.getHeight();
      const ancho = doc.internal.pageSize.getWidth();
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Generado el ${fecha}`, 14, alto - 8);
      doc.text(`Página ${d.pageNumber} de ${totalPaginas}`, ancho - 14, alto - 8, { align: 'right' });
    },
  });
  if (pie) {
    let y = (doc.lastAutoTable?.finalY || 40) + 7;
    if (y > doc.internal.pageSize.getHeight() - 20) { doc.addPage(); y = 20; } // no cabe: va en una hoja nueva
    doc.setFontSize(10);
    doc.setTextColor(40);
    doc.text(pie, 14, y);
  }
  if (typeof doc.putTotalPages === 'function') doc.putTotalPages(totalPaginas);

  doc.save(`${nombre}.pdf`);
}
