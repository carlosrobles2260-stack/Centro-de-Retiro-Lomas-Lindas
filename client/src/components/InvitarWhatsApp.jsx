// «Invitar por WhatsApp»: la forma más sencilla de invitar (pensada para
// personas mayores). El propietario no escribe nada: indica cuántos vienen,
// toca «Enviar» y elige a la persona en WhatsApp, como siempre. El invitado
// abre el enlace y escribe su nombre, su cédula y la placa; hasta que escribe
// su nombre no aparece el código QR para entrar.
// En iPhone se envía con el menú «Compartir» y, al terminar, la persona vuelve
// sola al portal; en Android y en la computadora se abre WhatsApp directo
// (ver lib/compartir.js).
import { useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { enviarPorWhatsApp, esAndroid } from '../lib/compartir.js';
import { MAX_ACOMPANANTES, acotarAcompanantes, AVISO_MAXIMO } from '../lib/limites.js';
import { ElegirDia, hoyRD, textoDias } from './DiaVisita.jsx';

export const credencialUrl = (codigo) => `${window.location.origin}/credencial/${codigo}`;

// Cómo guardar el código (va en los mensajes de WhatsApp a los invitados).
export const COMO_GUARDAR = 'Hazle una captura de pantalla al código y muéstrala en la garita con tu cédula: así entras aunque no tengas internet.';

// Texto del mensaje de WhatsApp para una invitación sin nombre.
export function mensajeInvitacion(codigo, acompanantes = 0, fecha = null, hasta = null) {
  const n = Number(acompanantes) || 0;
  const con = n > 0 ? ` Puedes venir con ${n} acompañante${n === 1 ? '' : 's'}.` : '';
  const dia = fecha ? ` ${textoDias(fecha, hasta)}` : '';
  return `Hola 👋, te invito al Centro de Retiro Lomas Lindas${dia}.${con} Abre este enlace, escribe tu nombre, tu cédula y la placa del vehículo (o marca «Vengo a pie») y toca «Guardar»: ahí aparece tu código para entrar. ${COMO_GUARDAR} ${credencialUrl(codigo)}`;
}


export default function InvitarWhatsApp({ alCrear, verInvitados }) {
  const [abierto, setAbierto] = useState(false);
  const [personas, setPersonas] = useState(0);
  const [para, setPara] = useState(''); // a quién se la manda (solo lo ve el propietario)
  const [dia, setDia] = useState(hoyRD);
  const [hasta, setHasta] = useState(''); // último día, si se queda varios días
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(null); // { codigo, acompanantes }
  const [resultado, setResultado] = useState(null); // cómo terminó el envío (ver enviarPorWhatsApp)
  const [error, setError] = useState(null);

  async function mandar(datos) {
    setResultado(null);
    setResultado(await enviarPorWhatsApp(mensajeInvitacion(datos.codigo, datos.acompanantes, datos.fecha, datos.hasta), { alVolver: alCrear }));
  }

  async function enviar() {
    setEnviando(true); setError(null);
    try {
      const r = await api.post('/mi-cuenta/invitados', { por_whatsapp: true, acompanantes: personas, fecha_visita: dia, fecha_hasta: hasta, para_quien: para });
      const datos = { codigo: r.codigo, acompanantes: r.acompanantes || 0, fecha: r.fecha_visita || dia, hasta: r.fecha_hasta || null };
      setListo(datos);
      alCrear?.();
      setEnviando(false);
      await mandar(datos);
    } catch (e) { setError(e.message); }
    finally { setEnviando(false); }
  }

  const panel = useRef(null);
  function reiniciar() { setListo(null); setResultado(null); setPersonas(0); setPara(''); setDia(hoyRD()); setHasta(''); setAbierto(false); setError(null); }
  // «Invitar a otra persona»: vuelve al formulario abierto (mismo día), listo
  // para tocar «Enviar por WhatsApp»; antes se cerraba y había que empezar de cero.
  function otraPersona() {
    setListo(null); setResultado(null); setPersonas(0); setPara(''); setError(null);
    setTimeout(() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }

  if (!abierto) {
    return (
      <button type="button" className="inv-wa-grande" onClick={() => setAbierto(true)}>
        <span className="inv-wa-ic" aria-hidden="true">📲</span>
        <span><strong>Invitar por WhatsApp</strong><small>Tu invitado escribe su nombre, su cédula y su vehículo</small></span>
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
        {enviada && <p className="inv-wa-texto">Cuando tu invitado escriba su nombre, su cédula y su vehículo, aparecerá con su nombre en tus invitados.</p>}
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
          <button type="button" className="secundario" onClick={otraPersona}>Invitar a otra persona</button>
          {verInvitados && <button type="button" className="secundario" onClick={verInvitados}>Ver mis invitados</button>}
        </div>
      </div>
    );
  }

  return (
    <div className="card inv-wa-panel" ref={panel}>
      <p className="inv-wa-tit">📲 Invitar por WhatsApp</p>
      <ElegirDia valor={dia} onChange={setDia} hasta={hasta} onHasta={setHasta} />
      {/* Así sabe a quién llamar si el invitado no completa sus datos. */}
      <label className="inv-wa-texto inv-wa-para" htmlFor="inv-wa-para">¿A quién se la mandas? <small>(opcional · solo tú lo ves)</small></label>
      <input id="inv-wa-para" className="inv-wa-para-input" value={para} maxLength={60} autoComplete="off"
        placeholder="Ej.: Tía Rosa" onChange={(e) => setPara(e.target.value)} />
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
