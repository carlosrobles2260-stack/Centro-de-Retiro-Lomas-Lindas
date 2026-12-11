// Instalar la app (PWA). Carlos (6-dic-2026): varios miembros de la Directiva
// abrieron la app y no la instalaron ni en el celular ni en la PC: el botón
// estaba escondido al final del menú ☰ y solo salía si el navegador lo ofrecía.
//
// El navegador avisa UNA vez («beforeinstallprompt»), muy temprano: se captura
// aquí, al cargar la app (main.jsx importa este archivo), para no perderlo.
import { useEffect, useState } from 'react';

let evento = null;
const avisar = new Set();
const LLAVE_INSTALADA = 'll_app_instalada';
const LLAVE_OCULTA = 'll_instalar_oculto_hasta';

const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const escribir = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } };

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); evento = e; avisar.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { evento = null; escribir(LLAVE_INSTALADA, '1'); avisar.forEach((f) => f()); });
}

export function estaInstalada() {
  if (typeof window === 'undefined') return false;
  return !!(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone);
}

// Qué aparato y navegador es, para dar los pasos exactos.
export function plataforma() {
  const ua = navigator.userAgent || '';
  const ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /android/i.test(ua);
  const dentroDeApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|; wv\)/i.test(ua);
  if (ios) {
    if (dentroDeApp) return 'ios-app';
    if (/CriOS|FxiOS|EdgiOS/.test(ua)) return 'ios-otro';
    return 'ios-safari';
  }
  if (android) {
    if (dentroDeApp) return 'android-app';
    if (/SamsungBrowser/.test(ua)) return 'android-samsung';
    return 'android-chrome';
  }
  if (/Edg\//.test(ua)) return 'pc-edge';
  if (/Firefox\//.test(ua)) return 'pc-firefox';
  if (/Chrome\//.test(ua)) return 'pc-chrome';
  if (/Safari\//.test(ua)) return 'mac-safari';
  return 'pc-chrome';
}

export const esCelular = (p) => p.startsWith('ios') || p.startsWith('android');

// Pasos en palabras sencillas para cada caso (cuando no hay botón de un toque).
export const PASOS = {
  'android-chrome': ['Toca los 3 puntitos ⋮ (arriba a la derecha).', 'Toca «Instalar aplicación» (en algunos celulares dice «Agregar a la pantalla principal»).', 'Confirma con «Instalar».'],
  'android-samsung': ['Toca el menú ≡ (abajo a la derecha).', 'Toca «Agregar página a» → «Pantalla de inicio».', 'Confirma con «Agregar».'],
  'android-app': ['Estás viendo la página DENTRO de WhatsApp (u otra app) y desde ahí no se puede instalar.', 'Toca los 3 puntitos ⋮ (arriba a la derecha) → «Abrir en Chrome».', 'En Chrome te saldrá esta misma tarjeta con el botón «Instalar ahora».'],
  'ios-safari': ['En iPhone no hay botón de instalar: se hace desde Compartir (es igual de fácil).', 'Toca Compartir: el cuadro con la flecha ⬆️ (abajo). Si no lo ves, toca primero «⋯» (abajo a la derecha) y ahí sale «Compartir».', 'Baja en la lista y toca «Agregar a inicio» (o «Agregar a pantalla de inicio»).', 'Antes de tocar «Agregar», mira la vista previa: debe salir la montaña verde con el sol y el nombre «Lomas Lindas». Si sale una letra u otro nombre, toca «Cancelar», actualiza la página y repite.', 'Toca «Agregar» (arriba a la derecha).'],
  'ios-otro': ['Toca Compartir ⬆️ (arriba a la derecha, junto a la dirección). Si no lo ves, búscalo en el menú «⋯».', 'Toca «Agregar a inicio». Antes de tocar «Agregar», mira la vista previa: debe salir la montaña verde con el sol y el nombre «Lomas Lindas». Si sale una letra u otro nombre, toca «Cancelar», actualiza la página y repite. Luego toca «Agregar».', 'Si no te sale, copia la dirección lomaslindas.duckdns.org, ábrela en Safari y repite.'],
  'ios-app': ['Estás viendo la página DENTRO de WhatsApp (u otra app) y desde ahí no se puede instalar.', 'Toca el ícono de Safari 🧭 o «⋯» → «Abrir en Safari».', 'En Safari: Compartir ⬆️ → «Agregar a inicio».', 'Antes de tocar «Agregar», mira la vista previa: debe salir la montaña verde con el sol y el nombre «Lomas Lindas». Si sale una letra u otro nombre, toca «Cancelar», actualiza la página y repite. Luego toca «Agregar».'],
  'pc-chrome': ['Mira la barra de la dirección (arriba): a la derecha hay un ícono de una pantallita con una flecha ⬇️. Tócalo y luego «Instalar».', 'Si no lo ves: toca los 3 puntitos ⋮ (arriba a la derecha) → «Transmitir, guardar y compartir» (o «Guardar y compartir») → «Instalar página como aplicación» → «Instalar».'],
  'pc-edge': ['Toca los 3 puntitos ⋯ (arriba a la derecha).', 'Toca «Aplicaciones» → «Instalar este sitio como una aplicación».', 'Confirma con «Instalar».'],
  'mac-safari': ['En el menú de arriba toca «Archivo» → «Agregar al Dock».', 'Confirma con «Agregar».'],
  'pc-firefox': ['Firefox no instala aplicaciones.', 'Abre lomaslindas.duckdns.org en Google Chrome o Microsoft Edge y ahí te saldrá el botón «Instalar ahora».'],
};

// Estado para la pantalla: si hay botón de un toque, si ya está instalada…
export function useInstalar() {
  const [, refrescar] = useState(0);
  useEffect(() => {
    const f = () => refrescar((n) => n + 1);
    avisar.add(f);
    return () => avisar.delete(f);
  }, []);
  const instalada = estaInstalada();
  return {
    instalada,
    marcadaComoInstalada: leer(LLAVE_INSTALADA) === '1',
    oculta: Number(leer(LLAVE_OCULTA) || 0) > Date.now(),
    puedeDeUnToque: !!evento,
    async instalar() {
      if (!evento) return false;
      const e = evento;
      e.prompt();
      const r = await e.userChoice.catch(() => null);
      evento = null;
      if (r?.outcome === 'accepted') escribir(LLAVE_INSTALADA, '1');
      avisar.forEach((f) => f());
      return r?.outcome === 'accepted';
    },
    yaLaTengo() { escribir(LLAVE_INSTALADA, '1'); avisar.forEach((f) => f()); },
    ahoraNo(dias = 7) { escribir(LLAVE_OCULTA, String(Date.now() + dias * 864e5)); avisar.forEach((f) => f()); },
  };
}
