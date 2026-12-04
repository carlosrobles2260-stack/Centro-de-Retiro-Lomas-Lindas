// «Invitar por WhatsApp»: la forma más sencilla de invitar (pensada para
// personas mayores). El propietario no escribe nada: indica cuántos vienen,
// toca «Enviar» y elige a la persona en WhatsApp, como siempre. El invitado
// abre el enlace y escribe su nombre, su cédula y la placa; hasta que escribe
// su nombre no aparece el código QR para entrar.
import { useState } from 'react';
import { api } from '../lib/api.js';

export const credencialUrl = (codigo) => `${window.location.origin}/credencial/${codigo}`;

// Texto del mensaje de WhatsApp para una invitación sin nombre.
export function mensajeInvitacion(codigo, acompanantes = 0) {
  const n = Number(acompanantes) || 0;
  const con = n > 0 ? ` Puedes venir con ${n} acompañante${n === 1 ? '' : 's'}.` : '';
  return `Hola 👋, te invito al Centro de Retiro Lomas Lindas.${con} Abre este enlace, escribe tu nombre y tu cédula y toca «Guardar»: ahí aparece tu código para entrar. ${credencialUrl(codigo)}`;
}

export const abrirWhatsApp = (texto) => window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank');

export default function InvitarWhatsApp({ alCrear, verInvitados }) {
  const [abierto, setAbierto] = useState(false);
  const [personas, setPersonas] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null); // { codigo, acompanantes }
  const [error, setError] = useState(null);

  async function enviar() {
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/invitados', { por_whatsapp: true, acompanantes: personas });
      const datos = { codigo: r.codigo, acompanantes: r.acompanantes || 0 };
      setListo(datos);
      abrirWhatsApp(mensajeInvitacion(datos.codigo, datos.acompanantes));
      alCrear?.();
    } catch (e) { setError(e.message); }
    finally { setEnviando(false); }
  }

  function reiniciar() { setListo(null); setPersonas(0); setAbierto(false); setError(null); }

  if (!abierto) {
    return (
      <button type="button" className="inv-wa-grande" onClick={() => setAbierto(true)}>
        <span className="inv-wa-ic" aria-hidden="true">📲</span>
        <span><strong>Invitar por WhatsApp</strong><small>Tu invitado escribe su nombre y su cédula</small></span>
      </button>
    );
  }

  if (listo) {
    return (
      <div className="card inv-wa-panel">
        <p className="inv-wa-ok">✓ Invitación creada</p>
        <p className="inv-wa-texto">En WhatsApp, <strong>elige a la persona</strong> y toca <strong>enviar</strong>. Cuando escriba sus datos, aparecerá con su nombre en tus invitados.</p>
        <button type="button" className="inv-wa-enviar" onClick={() => abrirWhatsApp(mensajeInvitacion(listo.codigo, listo.acompanantes))}>Abrir WhatsApp otra vez</button>
        <div className="inv-wa-pie">
          <button type="button" className="secundario" onClick={reiniciar}>Invitar a otra persona</button>
          {verInvitados && <button type="button" className="secundario" onClick={verInvitados}>Ver mis invitados</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="card inv-wa-panel">
      <p className="inv-wa-tit">📲 Invitar por WhatsApp</p>
      <p className="inv-wa-texto">¿Cuántas personas vienen <strong>además</strong> de tu invitado?</p>
      <div className="inv-wa-contador">
        <button type="button" aria-label="Menos" onClick={() => setPersonas((n) => Math.max(0, n - 1))} disabled={personas === 0}>−</button>
        <span aria-live="polite">{personas === 0 ? 'Viene solo' : personas}</span>
        <button type="button" aria-label="Más" onClick={() => setPersonas((n) => Math.min(30, n + 1))}>+</button>
      </div>
      {error && <p className="error">{error}</p>}
      <button type="button" className="inv-wa-enviar" onClick={enviar} disabled={enviando}>{enviando ? 'Preparando…' : 'Enviar por WhatsApp'}</button>
      <button type="button" className="inv-wa-cancelar" onClick={reiniciar}>Cancelar</button>
    </div>
  );
}
