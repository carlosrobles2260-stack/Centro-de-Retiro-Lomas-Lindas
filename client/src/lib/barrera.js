// Aviso cuando el brazo del portón no abrió solo al registrar una entrada.
export function avisarBarrera(barrera) {
  if (!barrera || barrera === 'no_configurada' || barrera === 'omitida') return;
  if (barrera === 'abierta') return; // éxito silencioso (lo normal)
  alert('⚠️ No se pudo abrir el brazo del portón automáticamente. Ábrelo de forma manual y revisa la configuración del relé en "Control de acceso (QR)".');
}
