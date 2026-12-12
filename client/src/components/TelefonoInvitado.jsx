// Ventana para agregar o cambiar el WhatsApp de un invitado: se escribe o se
// elige de los contactos del celular (la agenda que usa WhatsApp).
import { useState } from 'react';
import { api } from '../lib/api.js';
import { puedeElegirContacto, pedirContacto, AvisoContacto, nombreNavegador } from './NombreConContacto.jsx';

export default function TelefonoInvitado({ invitado, onGuardado, onCerrar }) {
  const quien = Number(invitado.nombre_pendiente) === 1 ? 'tu invitado' : invitado.nombre;
  const [tel, setTel] = useState(invitado.telefono || '');
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const disponible = puedeElegirContacto();

  async function elegir(soloTel = false) {
    setAviso(null); setError(null);
    const r = await pedirContacto(soloTel);
    if (!r.ok) { setAviso(r); return; }
    if (!r.telefono) { setAviso({ ok: false, texto: `${r.nombre || 'Ese contacto'} no tiene número de teléfono guardado: escríbelo a mano.` }); return; }
    setTel(r.telefono);
    setAviso({ ok: true, texto: `✓ Se trajo el número de ${r.nombre || 'tu contacto'}. Revisa que sea el correcto y toca «Guardar».` });
  }

  async function guardar(valor) {
    setError(null); setGuardando(true);
    try {
      await api.put(`/mi-cuenta/invitados/${invitado.id}/telefono`, { telefono: valor });
      onGuardado(valor.trim() ? '✓ WhatsApp guardado. Ya puedes llamarle o escribirle desde su tarjeta.' : '✓ WhatsApp quitado.');
    } catch (e) { setError(e.message); setGuardando(false); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(tel); }}>
        <h3>📱 WhatsApp de {quien}</h3>
        {disponible ? (
          <button type="button" className="secundario tel-elegir" onClick={() => elegir()}>📇 Elegir de mis contactos</button>
        ) : (
          <p className="descripcion" style={{ fontSize: 14 }}>
            {/Android/i.test(navigator.userAgent) && nombreNavegador() !== 'Chrome'
              ? `Desde ${nombreNavegador()} no se pueden abrir tus contactos: abre la app en Google Chrome para elegirlo de tu agenda. `
              : 'En este equipo la página no puede abrir tus contactos (solo se puede en celulares Android con Google Chrome). '}
            Escríbelo aquí. Para copiarlo de WhatsApp: abre su chat, toca su nombre y mantén apretado el número.
          </p>
        )}
        <AvisoContacto aviso={aviso} reintentar={() => elegir(true)} />
        <div className="campo">
          <label htmlFor="tel-invitado">Número</label>
          <input id="tel-invitado" type="tel" inputMode="tel" autoComplete="tel" value={tel} maxLength={20}
            placeholder="Ej.: 809-555-0123" onChange={(e) => setTel(e.target.value)} />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {invitado.telefono && <button type="button" className="secundario" disabled={guardando} onClick={() => guardar('')}>Quitar</button>}
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando || !tel.trim()}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
