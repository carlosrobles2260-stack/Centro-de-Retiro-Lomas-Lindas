// Campo de teléfono con botón para elegirlo de los contactos del celular.
// Usa el selector de contactos del navegador (Chrome en Android). En iPhone y
// en computadora el navegador no lo permite: ahí solo se escribe el número.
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

export default function TelefonoContacto({ value, onChange, onNombre, id }) {
  const disponible = puedeElegirContacto();

  async function elegir() {
    try {
      const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false });
      if (!c) return; // canceló
      const tels = (c.tel || []).filter(Boolean);
      // Prefiere un número dominicano si el contacto tiene varios.
      const tel = tels.find((t) => numeroWhatsApp(t)?.startsWith('1')) || tels[0];
      if (tel) onChange(formatoTelefono(tel));
      else alert('Ese contacto no tiene número de teléfono.');
      const nombre = (c.name || []).find(Boolean);
      if (nombre && onNombre) onNombre(nombre.trim());
    } catch {
      alert('No se pudo abrir la lista de contactos.');
    }
  }

  return (
    <div className="tel-contacto">
      <input id={id} type="tel" inputMode="tel" autoComplete="tel" value={value} onChange={(e) => onChange(e.target.value)} placeholder="809-555-0123" />
      {disponible && (
        <button type="button" className="secundario tel-contacto-btn" onClick={elegir} title="Elegir de mis contactos">📇 Contactos</button>
      )}
    </div>
  );
}
