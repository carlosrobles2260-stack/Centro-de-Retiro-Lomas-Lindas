// Enviar un texto por WhatsApp sin que la persona se quede fuera del portal.
//
// - iPhone / iPad: se usa el menú «Compartir» del sistema (Web Share API).
//   WhatsApp se abre como una ventana encima del portal; al tocar enviar, se
//   cierra y la persona sigue en el portal.
// - Android: se abre WhatsApp directo (wa.me), con el chat de la persona si se
//   sabe su teléfono. Probado por Carlos el 5-dic-2026: con «Compartir» a una
//   sola persona, WhatsApp se queda en el chat y «Atrás» lleva a la lista de
//   chats, no al portal; así que «Compartir» solo añadía un toque.
// - Computadora: wa.me (WhatsApp Web), como siempre.
// Fuera de iPhone, al volver al portal se llama a `alVolver` (p. ej., recargar
// la lista de invitados).

export const esIPhone = () => typeof navigator !== 'undefined' && (
  /iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  // iPad con iPadOS se presenta como Mac, pero es táctil.
  || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1)
);
export const esAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');

export const puedeCompartirNativo = () => esIPhone() && typeof navigator.share === 'function';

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
//  'whatsapp'       → se abrió WhatsApp directo (Android, computadora o sin menú).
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
