// «Invitar por WhatsApp»: la forma más sencilla de invitar (pensada para
// personas mayores). El propietario no escribe nada: indica cuántos vienen,
// toca «Enviar» y elige a la persona en WhatsApp, como siempre. El invitado
// abre el enlace y escribe su nombre, su cédula y la placa; hasta que escribe
// su nombre no aparece el código QR para entrar.
// En iPhone se envía con el menú «Compartir» y, al terminar, la persona vuelve
// sola al portal; en Android y en la computadora se abre WhatsApp directo
// (ver lib/compartir.js).
import { useState } from 'react';
import { api } from '../lib/api.js';
import { enviarPorWhatsApp, esAndroid } from '../lib/compartir.js';
import { MAX_ACOMPANANTES, acotarAcompanantes, AVISO_MAXIMO } from '../lib/limites.js';

export const credencialUrl = (codigo) => `${window.location.origin}/credencial/${codigo}`;

// Texto del mensaje de WhatsApp para una invitación sin nombre.
export function mensajeInvitacion(codigo, acompanantes = 0) {
  const n = Number(acompanantes) || 0;
  const con = n > 0 ? ` Puedes venir con ${n} acompañante${n === 1 ? '' : 's'}.` : '';
  return `Hola 👋, te invito al Centro de Retiro Lomas Lindas.${con} Abre este enlace, escribe tu nombre y tu cédula y toca «Guardar»: ahí aparece tu código para entrar. ${credencialUrl(codigo)}`;
}


export default function InvitarWhatsApp({ alCrear, verInvitados }) {
  const [abierto, setAbierto] = useState(false);
  const [personas, setPersonas] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null); // { codigo, acompanantes }
  const [resultado, setResultado] = useState(null); // cómo terminó el envío (ver enviarPorWhatsApp)
  const [error, setError] = useState(null);

  async function mandar(datos) {
    setResultado(null);
    setResultado(await enviarPorWhatsApp(mensajeInvitacion(datos.codigo, datos.acompanantes), { alVolver: alCrear }));
  }

  async function enviar() {
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/invitados', { por_whatsapp: true, acompanantes: personas });
      const datos = { codigo: r.codigo, acompanantes: r.acompanantes || 0 };
      setListo(datos);
      alCrear?.();
      setEnviando(false);
      await mandar(datos);
    } catch (e) { setError(e.message); }
    finally { setEnviando(false); }
  }

  function reiniciar() { setListo(null); setResultado(null); setPersonas(0); setAbierto(false); setError(null); }

  if (!abierto) {
    return (
      <button type="button" className="inv-wa-grande" onClick={() => setAbierto(true)}>
        <span className="inv-wa-ic" aria-hidden="true">📲</span>
        <span><strong>Invitar por WhatsApp</strong><small>Tu invitado escribe su nombre y su cédula</small></span>
      </button>
    );
  }

  if (listo) {
    const enviada = resultado === 'enviado';
    const pendiente = resultado === 'cancelado' || resultado === 'requiere-toque';
    return (
      <div className="card inv-wa-panel" role="status">
        <p className="inv-wa-ok">{enviada ? '✓ Invitación enviada' : '✓ Invitación creada'}</p>
        {resultado === null && <p className="inv-wa-texto">Abriendo WhatsApp…</p>}
        {enviada && <p className="inv-wa-texto">Cuando tu invitado escriba su nombre y su cédula, aparecerá con su nombre en tus invitados.</p>}
        {resultado === 'cancelado' && <p className="inv-wa-texto">Todavía <strong>no se envió</strong>. Toca el botón verde, elige <strong>WhatsApp</strong> y luego a la persona.</p>}
        {resultado === 'requiere-toque' && <p className="inv-wa-texto">Toca el botón verde, elige <strong>WhatsApp</strong> y luego a la persona.</p>}
        {resultado === 'whatsapp' && <p className="inv-wa-texto">En WhatsApp, <strong>elige a la persona</strong> y toca <strong>enviar</strong>. Cuando escriba sus datos, aparecerá con su nombre en tus invitados.</p>}
        {resultado === 'whatsapp' && esAndroid() && <p className="inv-wa-texto inv-wa-volver">Para volver aquí después de enviar, toca el icono de <strong>Lomas Lindas</strong> o el botón de apps recientes (▢ o ☰).</p>}
        {resultado !== null && (
          <button type="button" className={pendiente ? 'inv-wa-enviar' : 'inv-wa-enviar secundario-wa'} onClick={() => mandar(listo)}>
            {pendiente ? 'Enviar por WhatsApp' : 'Enviarla otra vez'}
          </button>
        )}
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
        {/* Se puede tocar el número y escribirlo (p. ej., un autobús de 50). */}
        <input type="number" inputMode="numeric" min="0" max={MAX_ACOMPANANTES} aria-label="Personas además del invitado" aria-live="polite"
          className="inv-wa-numero" value={personas} onFocus={(e) => e.target.select()}
          onChange={(e) => setPersonas(acotarAcompanantes(e.target.value))} />
        <button type="button" aria-label="Más" onClick={() => setPersonas((n) => Math.min(MAX_ACOMPANANTES, n + 1))} disabled={personas >= MAX_ACOMPANANTES}>+</button>
      </div>
      <p className="inv-wa-nota">{personas === 0 ? 'Viene solo.' : `Vienen ${personas + 1} en total (tu invitado y ${personas} más).`}</p>
      {personas >= MAX_ACOMPANANTES && <p className="aviso-limite">ℹ️ {AVISO_MAXIMO}</p>}
      {error && <p className="error">{error}</p>}
      <button type="button" className="inv-wa-enviar" onClick={enviar} disabled={enviando}>{enviando ? 'Preparando…' : 'Enviar por WhatsApp'}</button>
      <button type="button" className="inv-wa-cancelar" onClick={reiniciar}>Cancelar</button>
    </div>
  );
}
