// Enviar un texto por WhatsApp sin que la persona se quede fuera del portal.
//
// En el celular se usa el menú «Compartir» del sistema (Web Share API):
//  - iPhone: WhatsApp se abre como una ventana encima del portal; al tocar
//    enviar, se cierra y la persona sigue en el portal.
//  - Android: después de enviar, WhatsApp vuelve a la app que lo llamó.
// En la computadora (no tiene ese menú con WhatsApp) se abre wa.me como antes;
// al volver a la pestaña del portal se llama a `alVolver` (p. ej., recargar la
// lista de invitados).

export const esCelular = () => typeof navigator !== 'undefined' && (
  /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  // iPad con iPadOS se presenta como Mac, pero es táctil.
  || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
);

export const puedeCompartirNativo = () => esCelular() && typeof navigator.share === 'function';

function abrirWaMe(texto, telefono = '', alVolver) {
  if (alVolver) {
    const alMostrar = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', alMostrar);
      alVolver();
    };
    document.addEventListener('visibilitychange', alMostrar);
  }
  window.open(`https://wa.me/${telefono || ''}?text=${encodeURIComponent(texto)}`, '_blank');
}

// Devuelve cómo terminó:
//  'enviado'        → la persona eligió a quién enviarlo en el menú «Compartir»;
//  'cancelado'      → cerró el menú sin enviar;
//  'requiere-toque' → el celular pide tocar un botón otra vez para abrir el menú
//                     (pasa si se tardó en preparar la invitación);
//  'whatsapp'       → se abrió WhatsApp directo (computadora o celular sin menú).
export async function enviarPorWhatsApp(texto, { telefono = '', alVolver } = {}) {
  if (puedeCompartirNativo()) {
    try {
      await navigator.share({ text: texto });
      alVolver?.();
      return 'enviado';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelado';
      if (e?.name === 'NotAllowedError') return 'requiere-toque';
      // Cualquier otro fallo: se intenta con WhatsApp directo.
    }
  }
  abrirWaMe(texto, telefono, alVolver);
  return 'whatsapp';
}

// Aviso corto para mostrar en el portal según cómo terminó el envío.
export function avisoEnvio(resultado, que = 'la credencial') {
  if (resultado === 'enviado') return { ok: true, texto: `✓ Listo: se compartió ${que}.` };
  if (resultado === 'cancelado') return { ok: false, texto: `No se envió ${que}. Toca «WhatsApp» para intentarlo otra vez.` };
  if (resultado === 'requiere-toque') return { ok: false, texto: `Toca otra vez «WhatsApp» para enviar ${que}.` };
  return null;
}
