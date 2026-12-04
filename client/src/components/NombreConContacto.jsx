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

// Campo de nombre con el botón «Contactos» al lado. Al elegir un contacto
// llama a onContacto({ nombre, telefono }) con los dos datos.
export default function NombreConContacto({ id, value, onChange, onContacto, placeholder = 'Nombre y apellido', required }) {
  const disponible = puedeElegirContacto();
  const [aviso, setAviso] = useState(null); // { ok, texto }

  async function elegir() {
    setAviso(null);
    let r;
    try {
      r = await navigator.contacts.select(['name', 'tel'], { multiple: false });
    } catch (e) {
      setAviso({ ok: false, texto: esSamsung()
        ? `Samsung Internet no permite abrir los contactos. ${USA_CHROME}`
        : `No se pudo abrir la lista de contactos (${nombreNavegador()}${e?.message ? ': ' + e.message : ''}). Escribe los datos a mano.` });
      return;
    }
    const c = Array.isArray(r) ? r[0] : r;
    if (!c) {
      setAviso({ ok: false, texto: 'No llegó ningún contacto. Toca el contacto para marcarlo y después «Listo».' });
      return;
    }
    const nombre = textos(c.name)[0] || '';
    const tels = textos(c.tel);
    // Prefiere un número dominicano si el contacto tiene varios.
    const tel = tels.find((t) => numeroWhatsApp(t)) || tels[0] || '';
    if (!nombre && !tel) {
      setAviso({ ok: false, texto: esSamsung()
        ? `El celular no entregó los datos del contacto. ${USA_CHROME}`
        : 'El celular no entregó los datos del contacto. Revisa que estén marcados «Nombres» y «Números de teléfono» arriba de la lista, o escríbelos a mano.' });
      return;
    }
    onContacto({ nombre, telefono: tel ? formatoTelefono(tel) : '' });
    setAviso(tel
      ? { ok: true, texto: `✓ Se trajo ${nombre ? 'el nombre y ' : ''}el teléfono desde tus contactos.` }
      : { ok: false, texto: 'Se trajo el nombre, pero ese contacto no tiene número de teléfono: escríbelo a mano.' });
  }

  return (
    <>
      <div className="tel-contacto">
        <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} autoComplete="name" />
        {disponible && (
          <button type="button" className="secundario tel-contacto-btn" onClick={elegir} title="Elegir de mis contactos (trae nombre y teléfono)">📇 Contactos</button>
        )}
      </div>
      {aviso && <p className={aviso.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{aviso.texto}</p>}
    </>
  );
}
