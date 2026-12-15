// Contacto compartido desde la app Contactos del celular hacia la app
// (ver public/sw-compartir.js). Llega como tarjeta vCard (.vcf) o como texto.

const CLAVE = '/__contacto-compartido';
const VIGENCIA_MS = 10 * 60 * 1000; // solo sirve si se compartió hace poco

// Texto «quoted-printable» (=4D=61…) → texto normal en UTF-8.
function decodificarQP(texto) {
  const limpio = texto.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < limpio.length; i++) {
    if (limpio[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(limpio.slice(i + 1, i + 3))) {
      bytes.push(parseInt(limpio.slice(i + 1, i + 3), 16)); i += 2;
    } else bytes.push(limpio.charCodeAt(i) & 0xff);
  }
  try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)); } catch { return limpio; }
}

const desescapar = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;:\\])/g, '$1').trim();

// Tarjeta vCard → { nombre, telefonos[] } (solo el primer contacto).
export function leerVCard(vcard) {
  const texto = String(vcard || '').split(/END:VCARD/i)[0];
  // Une las líneas partidas (las de quoted-printable terminan en «=»;
  // las normales continúan con un espacio o tabulador).
  const lineas = [];
  for (const l of texto.split(/\r?\n/)) {
    const k = lineas.length - 1;
    if (k >= 0 && /^[ \t]/.test(l)) lineas[k] += l.slice(1);
    else if (k >= 0 && /QUOTED-PRINTABLE/i.test(lineas[k]) && /=$/.test(lineas[k])) lineas[k] = lineas[k].slice(0, -1) + l;
    else lineas.push(l);
  }
  let fn = '', n = '';
  const telefonos = [];
  for (const l of lineas) {
    const i = l.indexOf(':');
    if (i < 0) continue;
    const clave = l.slice(0, i);
    let valor = l.slice(i + 1);
    if (/ENCODING=QUOTED-PRINTABLE/i.test(clave)) valor = decodificarQP(valor);
    const campo = clave.split(';')[0].split('.').pop().toUpperCase();
    if (campo === 'FN' && !fn) fn = desescapar(valor);
    else if (campo === 'N' && !n) {
      const [apellido = '', nombre = '', otro = ''] = valor.split(';').map(desescapar);
      n = [nombre, otro, apellido].filter(Boolean).join(' ');
    } else if (campo === 'TEL') {
      const t = valor.replace(/^tel:/i, '').trim();
      if (t) telefonos.push(t);
    }
  }
  return { nombre: fn || n, telefonos };
}

// Texto compartido («Marino Vargas\nMóvil: 809-555-0123») → { nombre, telefonos[] }.
export function leerTexto(texto, titulo = '') {
  const telefonos = (String(texto || '').match(/\+?\d[\d\s().-]{6,}\d/g) || []).map((t) => t.trim());
  const lineas = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  // Nombre: el título, o la primera línea que no sea un número ni una etiqueta.
  const nombre = String(titulo || '').trim()
    || lineas.find((l) => !/\d{3}/.test(l) && !/^(nombre|name|tel|m[oó]vil|celular|casa|trabajo)\b/i.test(l) && !/^https?:/i.test(l))
    || '';
  return { nombre: nombre.replace(/^nombre:\s*/i, ''), telefonos };
}

// Lee (y borra) el contacto compartido. null si no hay uno reciente.
export async function tomarContactoCompartido() {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open('contacto-compartido');
    const r = await cache.match(CLAVE);
    if (!r) return null;
    await cache.delete(CLAVE);
    const d = await r.json();
    if (!d?.en || Date.now() - d.en > VIGENCIA_MS) return null;
    const v = d.vcard ? leerVCard(d.vcard) : { nombre: '', telefonos: [] };
    const t = leerTexto(d.text, d.title);
    // Si el texto trae una tarjeta pegada, también se lee.
    const vt = /BEGIN:VCARD/i.test(d.text || '') ? leerVCard(d.text) : { nombre: '', telefonos: [] };
    return {
      nombre: v.nombre || vt.nombre || t.nombre,
      telefonos: [...v.telefonos, ...vt.telefonos, ...t.telefonos],
    };
  } catch { return null; }
}
