// Ventana para agregar o cambiar el WhatsApp de un invitado: se escribe, se
// pega o se elige de los contactos del celular (la agenda que usa WhatsApp).
// En una invitación que espera datos también se anota a quién se le mandó
// (solo lo ve el propietario), para saber a quién llamar.
import { useState } from 'react';
import { api } from '../lib/api.js';
import { puedeElegirContacto, pedirContacto, AvisoContacto, nombreNavegador } from './NombreConContacto.jsx';

const COPIAR = 'en WhatsApp abre su chat, toca su nombre arriba, mantén apretado el número y toca «Copiar». Vuelve aquí y toca «📋 Pegar número».';
const puedePegar = () => typeof navigator !== 'undefined' && !!navigator.clipboard?.readText;
// Del texto copiado («+1 (809) 555-0123», «Juan: 809 555 0123»…) saca el número.
const numeroDe = (texto) => (String(texto || '').match(/\+?\d[\d\s().-]{6,}\d/) || [''])[0].trim();

export default function TelefonoInvitado({ invitado, onGuardado, onCerrar }) {
  const sinDatos = Number(invitado.nombre_pendiente) === 1;
  const quien = sinDatos ? 'tu invitado' : invitado.nombre;
  const [tel, setTel] = useState(invitado.telefono || '');
  const [para, setPara] = useState(invitado.para_quien || '');
  const [aviso, setAviso] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const disponible = puedeElegirContacto();

  async function elegir(soloTel = false) {
    setAviso(null); setError(null);
    const r = await pedirContacto(soloTel);
    if (!r.ok) {
      // En varios Samsung la agenda se cierra sin entregar a la persona (falla
      // de Chrome que la app no puede arreglar): se ofrece copiar y pegar.
      setAviso({ ...r, texto: `Tu celular no entregó el contacto (pasa en varios Samsung y no se puede arreglar desde la app). Hazlo así: ${COPIAR}` });
      return;
    }
    if (!r.telefono) { setAviso({ ok: false, texto: `${r.nombre || 'Ese contacto'} no tiene número de teléfono guardado: escríbelo a mano.` }); return; }
    setTel(r.telefono);
    if (sinDatos && r.nombre && !para.trim()) setPara(r.nombre);
    setAviso({ ok: true, texto: `✓ Se trajo el número de ${r.nombre || 'tu contacto'}. Revisa que sea el correcto y toca «Guardar».` });
  }

  async function pegar() {
    setAviso(null); setError(null);
    try {
      const n = numeroDe(await navigator.clipboard.readText());
      if (!n) { setAviso({ ok: false, texto: `Lo que copiaste no tiene un número de teléfono. Cópialo de nuevo: ${COPIAR}` }); return; }
      setTel(n);
      setAviso({ ok: true, texto: '✓ Número pegado. Revisa que sea el correcto y toca «Guardar».' });
    } catch {
      setAviso({ ok: false, texto: 'El celular no dejó leer lo copiado. Mantén apretado el campo «Número» y toca «Pegar».' });
    }
  }

  async function guardar(valor, nombre = para) {
    setError(null); setGuardando(true);
    try {
      await api.put(`/mi-cuenta/invitados/${invitado.id}/telefono`, sinDatos ? { telefono: valor, para_quien: nombre } : { telefono: valor });
      onGuardado(valor.trim() ? '✓ WhatsApp guardado. Ya puedes llamarle o escribirle desde su tarjeta.'
        : sinDatos && nombre.trim() ? `✓ Anotado: se la mandaste a ${nombre.trim()}.` : '✓ WhatsApp quitado.');
    } catch (e) { setError(e.message); setGuardando(false); }
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); guardar(tel); }}>
        <h3>{sinDatos ? '📲 ¿A quién se la mandaste?' : `📱 WhatsApp de ${quien}`}</h3>
        {sinDatos && (
          <div className="campo">
            <label htmlFor="para-quien">Su nombre <small>(solo tú lo ves)</small></label>
            <input id="para-quien" value={para} maxLength={60} autoComplete="off" placeholder="Ej.: Tía Rosa"
              onChange={(e) => setPara(e.target.value)} />
          </div>
        )}
        {disponible ? (
          <button type="button" className="secundario tel-elegir" onClick={() => elegir()}>📇 Elegir de mis contactos</button>
        ) : (
          <p className="descripcion" style={{ fontSize: 14 }}>
            {/Android/i.test(navigator.userAgent) && nombreNavegador() !== 'Chrome'
              ? `Desde ${nombreNavegador()} no se pueden abrir tus contactos: abre la app en Google Chrome para elegirlo de tu agenda. `
              : 'En este equipo la página no puede abrir tus contactos (solo se puede en celulares Android con Google Chrome). '}
            Escríbelo o cópialo: {COPIAR}
          </p>
        )}
        <AvisoContacto aviso={aviso} reintentar={() => elegir(true)} />
        <div className="campo">
          <label htmlFor="tel-invitado">{sinDatos ? 'Su WhatsApp (opcional)' : 'Número'}</label>
          <div className="tel-contacto">
            <input id="tel-invitado" type="tel" inputMode="tel" autoComplete="tel" value={tel} maxLength={20}
              placeholder="Ej.: 809-555-0123" onChange={(e) => setTel(e.target.value)} />
            {puedePegar() && <button type="button" className="secundario tel-contacto-btn" onClick={pegar}>📋 Pegar número</button>}
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          {invitado.telefono && !sinDatos && <button type="button" className="secundario" disabled={guardando} onClick={() => guardar('')}>Quitar</button>}
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando || (sinDatos ? !tel.trim() && !para.trim() && !invitado.para_quien && !invitado.telefono : !tel.trim())}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
