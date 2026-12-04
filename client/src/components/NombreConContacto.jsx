// Elegir a la persona desde los contactos del celular: trae el NOMBRE y el
// TELÉFONO. Usa el selector de contactos del navegador (Chrome en Android).
// En iPhone y en computadora el navegador no lo permite: el botón no aparece
// y los datos se escriben a mano.
import { numeroWhatsApp } from '../lib/telefonos.jsx';

// ¿El navegador deja elegir contactos?
export const puedeElegirContacto = () =>
  typeof window !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window;

// Presentación uniforme: +1 (809) 555-0123 → 809-555-0123
export function formatoTelefono(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  const local = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  if (local.length === 10) return `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`;
  return String(tel || '').trim();
}

// Campo de nombre con el botón «Contactos» al lado. Al elegir un contacto
// llama a onContacto({ nombre, telefono }) con los dos datos.
export default function NombreConContacto({ id, value, onChange, onContacto, placeholder = 'Nombre y apellido', required }) {
  const disponible = puedeElegirContacto();

  async function elegir() {
    try {
      const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (!c) return; // canceló
      const nombre = ((c.name || []).find(Boolean) || '').trim();
      const tels = (c.tel || []).filter(Boolean);
      // Prefiere un número dominicano si el contacto tiene varios.
      const tel = tels.find((t) => numeroWhatsApp(t)) || tels[0] || '';
      onContacto({ nombre, telefono: tel ? formatoTelefono(tel) : '' });
      if (!tel) alert('Ese contacto no tiene número de teléfono: escríbelo a mano.');
    } catch {
      alert('No se pudo abrir la lista de contactos.');
    }
  }

  return (
    <div className="tel-contacto">
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} required={required} autoComplete="name" />
      {disponible && (
        <button type="button" className="secundario tel-contacto-btn" onClick={elegir} title="Elegir de mis contactos (trae nombre y teléfono)">📇 Contactos</button>
      )}
    </div>
  );
}
