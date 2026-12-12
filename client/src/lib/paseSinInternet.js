// Pase de acceso que funciona SIN INTERNET (v115). El servidor entrega una vez
// la clave de la credencial ({ l, c, k, paso }) y el celular crea con ella un
// código nuevo cada 30 s: «LL1.<letra>.<código>.<n>.<firma>». La garita (que
// sí tiene internet) lo comprueba con el mismo cálculo (server/src/paseOffline.js).
import QRCode from 'qrcode';

export const puedeSinInternet = () =>
  typeof window !== 'undefined' && !!window.crypto?.subtle && typeof TextEncoder !== 'undefined';

function aBytes(b64u) {
  const b = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4));
  return Uint8Array.from(b, (ch) => ch.charCodeAt(0));
}
function aTexto(buf) {
  let s = '';
  for (const x of new Uint8Array(buf)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const claves = new Map(); // clave importada, por credencial
async function claveDe(of) {
  if (!claves.has(of.k)) {
    claves.set(of.k, crypto.subtle.importKey('raw', aBytes(of.k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  }
  return claves.get(of.k);
}

// Número de la ventana de 30 s según la hora corregida (dif = servidor − celular).
export const ventanaActual = (of, dif = 0) => Math.floor((Date.now() + dif) / 1000 / (of.paso || 30));

// QR (data URL) del código de la ventana `n`.
export async function qrDeVentana(of, n) {
  const base = `${of.l}.${of.c}.${n}`;
  const firma = await crypto.subtle.sign('HMAC', await claveDe(of), new TextEncoder().encode(base));
  return QRCode.toDataURL(`LL1.${base}.${aTexto(firma).slice(0, 16)}`, { width: 300, margin: 1 });
}

// Lo guardado en este celular, por usuario (para abrir el pase sin señal).
export function leerGuardado(llave) {
  try { return JSON.parse(localStorage.getItem(llave) || 'null'); } catch { return null; }
}
export function guardar(llave, datos) {
  try { localStorage.setItem(llave, JSON.stringify(datos)); } catch { /* sin almacenamiento */ }
}
