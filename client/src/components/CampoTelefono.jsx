// Campo de teléfono con el botón «📋 Pegar»: el número se copia en WhatsApp
// (abre su chat › toca su nombre › mantén apretado el número › «Copiar») y
// se pega aquí. Es el camino que funciona cuando el celular no entrega los
// contactos (pasa en varios Samsung con Chrome: la lista vuelve vacía).
import { useState } from 'react';

export const COMO_COPIAR = 'en WhatsApp abre su chat, toca su nombre arriba, mantén apretado el número y toca «Copiar». Vuelve aquí y toca «📋 Pegar».';
export const puedePegar = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
// Del texto copiado («+1 (809) 555-0123», «Juan: 809 555 0123»…) saca el número.
export const numeroDe = (texto) => (String(texto || '').match(/\+?\d[\d\s().-]{6,}\d/) || [''])[0].trim();

// Lee lo copiado: { ok: true, numero } o { ok: false, texto } con qué hacer.
export async function leerNumeroCopiado() {
  try {
    const n = numeroDe(await navigator.clipboard.readText());
    if (!n) return { ok: false, texto: `Lo que copiaste no tiene un número de teléfono. Cópialo de nuevo: ${COMO_COPIAR}` };
    return { ok: true, numero: n, texto: '✓ Número pegado. Revisa que sea el correcto.' };
  } catch {
    return { ok: false, texto: 'El celular no dejó leer lo copiado. Mantén apretado el campo del teléfono y toca «Pegar».' };
  }
}

export default function CampoTelefono({ id, value, onChange, placeholder = 'Ej.: 809-555-0123' }) {
  const [aviso, setAviso] = useState(null);
  async function pegar() {
    const r = await leerNumeroCopiado();
    if (r.ok) onChange(r.numero);
    setAviso(r);
  }
  return (
    <>
      <div className="tel-contacto">
        <input id={id} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={value} placeholder={placeholder}
          onChange={(e) => { setAviso(null); onChange(e.target.value); }} />
        {puedePegar() && <button type="button" className="secundario tel-contacto-btn" onClick={pegar} title="Pegar el número que copiaste en WhatsApp">📋 Pegar</button>}
      </div>
      {aviso && <p className={aviso.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{aviso.texto}</p>}
    </>
  );
}
