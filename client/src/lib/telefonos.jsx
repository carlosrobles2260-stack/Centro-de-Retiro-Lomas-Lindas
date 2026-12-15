// Convierte los números de teléfono de un texto en enlaces «tel:» para que,
// al tocarlos en el celular, se abra la llamada (y los correos en «mailto:»).
// Reconoce:
// - números dominicanos (809/829/849, con o sin guiones, espacios o +1);
// - números gratuitos (1-800, 1-888, 1-877…);
// - códigos con asterisco (*462…);
// - los números de emergencia y servicio público (911, 9-1-1, 311, 212)
//   aunque vayan solos o después de «Policía:», «Llame al»…;
// - otros códigos cortos (3 o 4 cifras) cuando van después de «Tel.»,
//   «Teléfono», «Llamar», «Llame», «Marque» o «Línea», para no confundirlos con
//   años, montos o direcciones.

const LARGO = /(?:\+?1[\s.-]?)?\(?(?:809|829|849|800|888|877|866|855|844|833)\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g;
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const ASTERISCO = /(?<![\w*])\*\d{2,4}(?![\d*])/g;
// Números de emergencia y servicio público conocidos. No se toman si forman
// parte de un monto (RD$911), una dirección (Calle 212, No. 212, #212), una
// referencia legal (Artículo 212, Ley 311) o una cifra más larga.
const PUBLICOS = /(?<![\w$#.,/*-])(?<!\$\s)(?<!(?:calle|no\.|núm\.|n\.º|casa|km|solar|lote|manzana|mz\.|parcela|art\.|artículo|articulo|ley|decreto|resolución|resolucion|página|pág\.|cap\.|capítulo|inciso|párrafo)\s)(911|9-1-1|311|212)(?!\w|[.,/-]\d)/gi;
const CORTO = /((?:Tel(?:éfono)?\.?|Llam(?:ar|e)(?: al)?|Marque(?: el)?|L[ií]nea)\s*:?\s*)(\d{3,4})(?!\d)/gi;

// Número limpio para marcar (sin guiones ni espacios; se conserva el «*»).
export function numeroParaMarcar(texto) {
  return String(texto || '').replace(/[^\d+*]/g, '');
}

// Número para WhatsApp (wa.me): con código de país. Los de 10 dígitos son
// dominicanos y llevan el 1 delante. null si no sirve (911, *462 o un número
// gratuito 1-800, que no tiene WhatsApp).
export function numeroWhatsApp(texto) {
  if (String(texto || '').includes('*')) return null;
  let d = String(texto || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('1')) d = d.slice(1);
  if (d.length !== 10) return null;
  if (/^8(00|88|77|66|55|44|33)/.test(d)) return null; // gratuitos
  return '1' + d;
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
  // Se agrega una marca solo si no se cruza con otra ya encontrada.
  const agregar = (ini, texto, extra) => {
    const fin = ini + texto.length;
    if (!marcas.some((x) => ini < x.fin && fin > x.ini)) marcas.push({ ini, fin, ...extra });
  };
  for (const m of s.matchAll(CORREO)) agregar(m.index, m[0], { correo: m[0] });
  for (const m of s.matchAll(LARGO)) agregar(m.index, m[0], { num: m[0] });
  for (const m of s.matchAll(ASTERISCO)) agregar(m.index, m[0], { num: m[0] });
  for (const m of s.matchAll(PUBLICOS)) agregar(m.index, m[1], { num: m[1] });
  for (const m of s.matchAll(CORTO)) agregar(m.index + m[1].length, m[2], { num: m[2] });
  if (!marcas.length) return s;
  marcas.sort((a, b) => a.ini - b.ini);
  const partes = [];
  let pos = 0;
  marcas.forEach((m, i) => {
    if (m.ini > pos) partes.push(s.slice(pos, m.ini));
    partes.push(m.correo
      ? <a key={i} className="tel-link" href={`mailto:${m.correo}`} onClick={(e) => e.stopPropagation()}>✉️ {m.correo}</a>
      : <span key={i} className="tel-grupo">
          <a className="tel-link" href={`tel:${numeroParaMarcar(m.num)}`} onClick={(e) => e.stopPropagation()}>📞 {m.num}</a>
          <BotonWhatsApp numero={m.num} />
        </span>);
    pos = m.fin;
  });
  if (pos < s.length) partes.push(s.slice(pos));
  return partes;
}
