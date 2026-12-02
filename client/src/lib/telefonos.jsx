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

// Enlace de llamada para un número suelto (p. ej. el teléfono de una ficha).
export function Telefono({ numero, children }) {
  if (!numero) return children ?? '—';
  return (
    <a className="tel-link" href={`tel:${numeroParaMarcar(numero)}`} onClick={(e) => e.stopPropagation()}>
      📞 {children ?? numero}
    </a>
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
      : <a key={i} className="tel-link" href={`tel:${numeroParaMarcar(m.num)}`}>📞 {m.num}</a>);
    pos = m.fin;
  });
  if (pos < s.length) partes.push(s.slice(pos));
  return partes;
}
