// Convierte los números de teléfono de un texto en enlaces «tel:» para que,
// al tocarlos en el celular, se abra la llamada (y los correos en «mailto:»).
// Reconoce: números dominicanos (809/829/849, con o sin guiones, espacios o
// +1) y códigos cortos (911, 212…) cuando van después de «Tel.», «Teléfono»
// o «Llamar», para no confundirlos con años, montos o direcciones.

const LARGO = /(?:\+?1[\s.-]?)?\(?(?:809|829|849)\)?[\s.-]?\d{3}[\s.-]?\d{4}/g;
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const CORTO = /((?:Tel(?:éfono)?\.?|Llamar(?: al)?)\s*:?\s*)(\d{3,4})(?!\d)/gi;

// Número limpio para marcar (sin guiones ni espacios).
export function numeroParaMarcar(texto) {
  return String(texto || '').replace(/[^\d+]/g, '');
}

// Número para WhatsApp (wa.me): con código de país. Los de 10 dígitos son
// dominicanos y llevan el 1 delante. null si no sirve (p. ej. 911).
export function numeroWhatsApp(texto) {
  const d = String(texto || '').replace(/\D/g, '');
  if (d.length === 10) return '1' + d;
  if (d.length === 11 && d.startsWith('1')) return d;
  return null;
}

// Botón verde de WhatsApp para un número (abre el chat en la app).
export function BotonWhatsApp({ numero }) {
  const wa = numeroWhatsApp(numero);
  if (!wa) return null;
  return (
    <a className="wa-link" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"
      title="Escribir por WhatsApp" aria-label={`WhatsApp ${numero}`} onClick={(e) => e.stopPropagation()}>
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.3-.5.1-1 .1-1.7-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1.1-1.4-1.1-2.7s.7-1.9.9-2.2c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>
      WhatsApp
    </a>
  );
}

// Enlace de llamada para un número suelto (p. ej. el teléfono de una ficha),
// con su botón de WhatsApp al lado.
export function Telefono({ numero, children, sinWhatsApp = false }) {
  if (!numero) return children ?? '—';
  return (
    <span className="tel-grupo">
      <a className="tel-link" href={`tel:${numeroParaMarcar(numero)}`} onClick={(e) => e.stopPropagation()}>
        📞 {children ?? numero}
      </a>
      {!sinWhatsApp && <BotonWhatsApp numero={numero} />}
    </span>
  );
}

// Texto libre con los teléfonos enlazados (contactos de interés, notas…).
export function TextoConTelefonos({ texto }) {
  if (!texto) return null;
  const s = String(texto);
  const marcas = [];
  for (const m of s.matchAll(LARGO)) marcas.push({ ini: m.index, fin: m.index + m[0].length, num: m[0] });
  for (const m of s.matchAll(CORREO)) marcas.push({ ini: m.index, fin: m.index + m[0].length, correo: m[0] });
  for (const m of s.matchAll(CORTO)) {
    const ini = m.index + m[1].length;
    if (!marcas.some((x) => ini < x.fin && ini + m[2].length > x.ini)) marcas.push({ ini, fin: ini + m[2].length, num: m[2] });
  }
  if (!marcas.length) return s;
  marcas.sort((a, b) => a.ini - b.ini);
  const partes = [];
  let pos = 0;
  marcas.forEach((m, i) => {
    if (m.ini > pos) partes.push(s.slice(pos, m.ini));
    partes.push(m.correo
      ? <a key={i} className="tel-link" href={`mailto:${m.correo}`}>✉️ {m.correo}</a>
      : <span key={i} className="tel-grupo">
          <a className="tel-link" href={`tel:${numeroParaMarcar(m.num)}`}>📞 {m.num}</a>
          <BotonWhatsApp numero={m.num} />
        </span>);
    pos = m.fin;
  });
  if (pos < s.length) partes.push(s.slice(pos));
  return partes;
}
