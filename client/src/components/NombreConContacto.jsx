// Elegir a la persona desde los contactos del celular: trae el NOMBRE y el
// TELÉFONO. Usa el selector de contactos del navegador (Chrome en Android).
// En iPhone y en computadora el navegador no lo permite: el botón no aparece
// y los datos se escriben a mano.
//
// Ojo: Samsung Internet (navegador de fábrica de los Galaxy) anuncia el
// selector pero Samsung dejó de darle soporte: no abre o no entrega los datos.
// Por eso, pase lo que pase, se muestra un mensaje claro debajo del campo.
import { useState } from 'react';
import { numeroWhatsApp } from '../lib/telefonos.jsx';
import { COMO_COPIAR } from './CampoTelefono.jsx';

// ¿El navegador deja elegir contactos?
export const puedeElegirContacto = () =>
  typeof window !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window;

// Nombre del navegador, para orientar al usuario si algo falla.
export function nombreNavegador() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/EdgA?\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Firefox/i.test(ua)) return 'Firefox';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  return 'este navegador';
}
const esSamsung = () => nombreNavegador() === 'Samsung Internet';

// Presentación uniforme: +1 (809) 555-0123 → 809-555-0123
export function formatoTelefono(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  const local = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  return String(tel || '').trim();
}

// Lista de textos sin vacíos, venga como lista o como texto suelto.
const textos = (x) => [].concat(x ?? []).map((t) => String(t ?? '').trim()).filter(Boolean);

const USA_CHROME = 'Abre lomaslindas.duckdns.org en Google Chrome (no en Samsung Internet) e instala la app desde allí; mientras tanto, escribe los datos a mano.';

// Abre la agenda del celular y trae { ok, nombre, telefono } o, si falla,
// { ok: false, texto, detalle, reintentar } con qué hacer.
// soloTel: segundo intento pidiendo únicamente el teléfono (algunos
// celulares devuelven vacío cuando se piden nombre y teléfono a la vez).
export async function pedirContacto(soloTel = false) {
  // Cierra el teclado antes de abrir la lista (si queda abierto, algunos
  // Android cierran la lista al volver y no entregan el contacto).
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  let pedir = soloTel ? ['tel'] : ['name', 'tel'];
  let admite = [];
  try {
    admite = (await navigator.contacts.getProperties?.()) || [];
    if (admite.length) pedir = pedir.filter((p) => admite.includes(p));
  } catch { /* si no responde, se piden igual */ }
  const inicio = Date.now();
  const detalle = (extra) => `Detalle: ${nombreNavegador()} ${(navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || ''} · pidió ${pedir.join('+') || '—'} · admite ${admite.join(',') || '?'} · ${((Date.now() - inicio) / 1000).toFixed(1)} s · ${extra}`;
  let r;
  try {
    // Modo «varios»: en algunos Samsung la pantalla de un solo contacto no deja marcarlo.
    r = await navigator.contacts.select(pedir, { multiple: true });
  } catch (e) {
    return { ok: false, texto: esSamsung()
      ? `Samsung Internet no permite abrir los contactos. ${USA_CHROME}`
      : 'No se pudo abrir la lista de contactos. Escribe los datos a mano.', detalle: detalle(`error ${e?.name || ''} ${e?.message || ''}`) };
  }
  const lista = Array.isArray(r) ? r : (r ? [r] : []);
  const c = lista[0];
  if (!c) {
    // En varios Samsung con Chrome la lista vuelve vacía siempre: no se puede
    // arreglar desde la app. El número se copia en WhatsApp y se pega.
    return { ok: false, texto: `Tu celular no entregó el contacto (pasa en varios Samsung y no se puede arreglar desde la app). Escribe el nombre a mano y, para el teléfono, ${COMO_COPIAR}`,
      detalle: detalle(`resultado ${Array.isArray(r) ? 'lista vacía' : typeof r}`), reintentar: !soloTel };
  }
  const nombre = textos(c.name)[0] || '';
  const tels = textos(c.tel);
  // Prefiere un número dominicano si el contacto tiene varios.
  const tel = tels.find((t) => numeroWhatsApp(t)) || tels[0] || '';
  if (!nombre && !tel) {
    return { ok: false, texto: esSamsung()
      ? `El celular no entregó los datos del contacto. ${USA_CHROME}`
      : 'El celular no entregó los datos del contacto. Revisa que estén marcados «Nombres» y «Números de teléfono» arriba de la lista, o escríbelos a mano.',
      detalle: detalle(`campos ${Object.keys(c).join(',') || 'ninguno'}`) };
  }
  return { ok: true, nombre, telefono: tel ? formatoTelefono(tel) : '' };
}

// Aviso con el resultado de pedirContacto (y el botón para reintentar).
export function AvisoContacto({ aviso, reintentar }) {
  if (!aviso) return null;
  return (
    <div className={aviso.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">
      {aviso.texto}
      {aviso.reintentar && (
        <button type="button" className="secundario chico tel-contacto-reintentar" onClick={reintentar}>📇 Intentar solo con el teléfono</button>
      )}
      {aviso.detalle && <small className="tel-contacto-detalle">{aviso.detalle}</small>}
    </div>
  );
}

// Campo de nombre con el botón «Contactos» al lado. Al elegir un contacto
// llama a onContacto({ nombre, telefono }) con los dos datos.
export default function NombreConContacto({ id, value, onChange, onContacto, placeholder = 'Nombre y apellido', required }) {
  const disponible = puedeElegirContacto();
  const [aviso, setAviso] = useState(null); // { ok, texto, detalle, reintentar }

  async function elegir(soloTel = false) {
    setAviso(null);
    const r = await pedirContacto(soloTel);
    if (!r.ok) { setAviso(r); return; }
    const { nombre, telefono: tel } = r;
    onContacto({ nombre, telefono: tel });
    if (tel && nombre) setAviso({ ok: true, texto: '✓ Se trajo el nombre y el teléfono desde tus contactos.' });
    else if (tel) setAviso({ ok: true, texto: '✓ Se trajo el teléfono. Escribe el nombre del invitado.' });
    else setAviso({ ok: false, texto: 'Se trajo el nombre, pero ese contacto no tiene número de teléfono: escríbelo a mano.' });
  }

  return (
    <>
      <div className="tel-contacto">
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} autoComplete="name" />
        {disponible && (
          <button type="button" className="secundario tel-contacto-btn" onClick={() => elegir()} title="Elegir de mis contactos (trae nombre y teléfono)">📇 Contactos</button>
        )}
      </div>
      <AvisoContacto aviso={aviso} reintentar={() => elegir(true)} />
    </>
  );
}
