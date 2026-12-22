import { useEffect, useState } from 'react';
import { numeroWhatsApp } from '../lib/telefonos.jsx';
import { api } from '../lib/api.js';
import { tarjetaComoImagen } from '../lib/tarjetaImagen.js';

// Copia un texto al portapapeles. Si el navegador no deja usar el
// portapapeles moderno, usa el método clásico con un campo oculto.
async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    const t = document.createElement('textarea');
    t.value = texto;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(t);
    return ok;
  }
}

// Botón «Copiar» que confirma con «✓ Copiado» durante unos segundos.
function BotonCopiar({ texto, etiqueta = '📋 Copiar', clase = 'secundario chico' }) {
  const [estado, setEstado] = useState(null);
  async function copiar() {
    const ok = await copiarTexto(texto);
    if (!ok) { window.prompt('Copia este texto:', texto); return; }
    setEstado('ok');
    setTimeout(() => setEstado(null), 2500);
  }
  return (
    <button type="button" className={clase} onClick={copiar}>
      {estado === 'ok' ? '✓ Copiado' : etiqueta}
    </button>
  );
}

// Mensaje de WhatsApp con el enlace de acceso (también lo usa el envío a varios).
export function mensajeAcceso({ nombre, enlace, email }) {
  const primerNombre = String(nombre || '').trim().split(/\s+/)[0] || '';
  return `Hola ${primerNombre}: este es tu enlace para entrar a la plataforma del Centro de Retiro Lomas Lindas.\n\n`
    + `Ábrelo, crea tu contraseña y entrarás directamente:\n${enlace}\n\n`
    + `Tu usuario es: ${email}\n`
    + 'El enlace sirve una sola vez y vence en 7 días.';
}

// Ventana con el enlace de primer acceso de una persona.
// La oficina lo comparte (WhatsApp, cualquier app del celular, QR o tarjeta
// impresa) y la persona, al abrirlo, crea su contraseña y entra directamente:
// no tiene que escribir el usuario ni la clave temporal.
// `clave` (opcional) es la contraseña temporal, que queda como plan B.
// `subtitulo` (p. ej. «Propietario · Carnet 42»), `esPropietario` (residente:
// añade el paso de la guía del portal) y `cabecera` ajustan la tarjeta.
export default function DatosAcceso({ nombre, email, enlace, clave, telefono, aviso, titulo, subtitulo, esPropietario, cabecera, onCerrar }) {
  const [qr, setQr] = useState(null);
  // Celular para abrir su chat de WhatsApp aunque no esté en los contactos.
  // Sale lleno con el de su ficha; si no hay, se escribe aquí.
  const [celular, setCelular] = useState(telefono || '');

  useEffect(() => {
    let activo = true;
    import('qrcode').then((QR) => {
      QR.toDataURL(enlace, { width: 260, margin: 1, errorCorrectionLevel: 'M' }).then((url) => { if (activo) setQr(url); });
    });
    return () => { activo = false; };
  }, [enlace]);

  const primerNombre = String(nombre || '').trim().split(/\s+/)[0] || '';
  const mensaje = mensajeAcceso({ nombre, enlace, email });

  // Instrucciones para poner el icono de la app en el celular (formato WhatsApp:
  // *negrita*). Se copian para pegarlas en el chat después del enlace.
  const pagina = window.location.host;
  const instrucciones = [
    `Hola ${primerNombre} 👋`,
    '',
    'Para tener la app de *Lomas Lindas* en tu celular, como un icono más:',
    '',
    '*1️⃣ Primero entra con el enlace que te enviamos*',
    'Tócalo, crea tu contraseña y entrarás directamente. Guarda bien esa contraseña.',
    '',
    '*2️⃣ Luego instala la app:*',
    'Al entrar, arriba en el *Inicio* te sale una tarjeta verde *«📲 Instala la app de Lomas Lindas»*. Toca *«Instalar ahora»* o sigue los pasos que te muestra para tu aparato.',
    '',
    '⚠️ *Importante:* si el enlace se abrió *dentro de WhatsApp*, desde ahí no se puede instalar:',
    '• Android: toca los *3 puntitos ⋮* (arriba) → *«Abrir en Chrome»*.',
    '• iPhone: toca *«Abrir en Safari»* (el ícono de la brújula 🧭).',
    '',
    '📱 *Android (Chrome):* 3 puntitos *⋮* → *«Instalar aplicación»* (o *«Agregar a la pantalla principal»*).',
    `🍎 *iPhone (Safari o Chrome):* no hay botón «Instalar»; abre ${pagina} → *Compartir* ⬆️ (si no lo ves, está dentro de *«⋯»*) → *«Agregar a inicio»*. Antes de tocar *Agregar*, revisa que salgan la montaña verde y el nombre *«Lomas Lindas»*; si sale una letra u otro nombre, toca *Cancelar*, actualiza la página y repite.`,
    `💻 *Computadora (Chrome o Edge):* abre ${pagina} → en la barra de la dirección toca el ícono de instalar (una pantallita con flecha ⬇️) → *Instalar*.`,
    '',
    '✅ Te aparecerá el icono verde de la montaña con el sol. Desde ahí entras cuando quieras, sin escribir la página.',
    '',
    'Cualquier duda, me escribes 🙌',
  ].join('\n');

  const puedeCompartir = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const tel = numeroWhatsApp(celular);

  // Enviar el enlace a su correo (el servidor lo manda al correo de esa misma cuenta).
  const tieneCorreo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''));
  const [correo, setCorreo] = useState(null);
  async function enviarPorCorreo() {
    setCorreo({ enviando: true });
    try {
      await api.post('/auth/enlace/correo', { enlace });
      setCorreo({ ok: true, texto: `✓ Le llegó a ${email}. Si no lo ve, que revise «Spam» o «Promociones». También puedes enviárselo por WhatsApp.` });
    } catch (e) {
      setCorreo({ texto: e.message || 'No se pudo enviar el correo. Envíale el enlace por WhatsApp con el botón verde.' });
    }
  }
  const urlWhatsApp = `https://wa.me/${tel || ''}?text=${encodeURIComponent(mensaje)}`;

  // Tarjeta como imagen: para pegarla en un chat o enviarla por WhatsApp.
  const [estadoTarjeta, setEstadoTarjeta] = useState(null);
  const datosTarjeta = () => ({
    nombre, email, qr, subtitulo,
    cabecera: cabecera || (esPropietario ? 'Portal del propietario' : 'Acceso a la plataforma'),
    pagina: window.location.host,
    qrTitulo: 'Escanee este código con la cámara del celular',
    qrTexto: '(o toque el enlace que acompaña esta imagen): se abre la página para crear su contraseña y entra directamente.',
    pasos: [
      'Cree su propia contraseña y repítala. No la comparta.',
      'Toque «Vincular Telegram»: así, si la olvida, el bot le envía el enlace para crear otra.',
      ...(esPropietario ? ['En el inicio encontrará la «Guía con fotos» de su portal.'] : []),
    ],
    pie: 'Personal e intransferible · El código sirve una sola vez y vence en 7 días. Si vence, pida uno nuevo en la oficina: 809-559-8337.',
  });
  const nombreArchivo = `Acceso-${String(nombre || 'Lomas-Lindas').trim().replace(/\s+/g, '-')}.png`;

  function descargar(blob, archivo = nombreArchivo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = archivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function copiarTarjeta() {
    const blob = tarjetaComoImagen(datosTarjeta());
    try {
      // Se pasa la promesa directamente (lo exige Safari en iPhone).
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setEstadoTarjeta('copiada');
      setTimeout(() => setEstadoTarjeta(null), 2500);
    } catch {
      // El navegador no deja copiar imágenes: se descarga para adjuntarla.
      descargar(await blob);
      setEstadoTarjeta('descargada');
      setTimeout(() => setEstadoTarjeta(null), 4000);
    }
  }

  // Solo el código QR (grande y con margen blanco, para que se lea bien).
  const [estadoQr, setEstadoQr] = useState(null);
  const qrGrande = () => import('qrcode')
    .then((QR) => QR.toDataURL(enlace, { width: 720, margin: 3, errorCorrectionLevel: 'M' }))
    .then((url) => fetch(url))
    .then((r) => r.blob());
  async function copiarQr() {
    const blob = qrGrande();
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setEstadoQr('copiado');
      setTimeout(() => setEstadoQr(null), 2500);
    } catch {
      descargar(await blob, nombreArchivo.replace(/^Acceso-/, 'QR-'));
      setEstadoQr('descargado');
      setTimeout(() => setEstadoQr(null), 4000);
    }
  }

  const puedeCompartirArchivo = (() => {
    try { return puedeCompartir && typeof File === 'function' && navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }); }
    catch { return false; }
  })();
  // Compartir (celular): la imagen de la tarjeta con el mensaje y el enlace
  // como texto, para que la persona pueda tocarlo. Si el celular no permite
  // compartir imágenes, se comparte solo el mensaje.
  async function compartir() {
    try {
      if (puedeCompartirArchivo) {
        const archivo = new File([await tarjetaComoImagen(datosTarjeta())], nombreArchivo, { type: 'image/png' });
        await navigator.share({ files: [archivo], text: mensaje });
      } else {
        await navigator.share({ title: 'Acceso a Lomas Lindas', text: mensaje });
      }
    } catch { /* la persona cerró el menú de compartir */ }
  }

  // Imprimir: la misma tarjeta (imagen) a tamaño de bolsillo.
  async function imprimir() {
    const w = window.open('', '_blank', 'width=460,height=700');
    if (!w) return;
    // La versión impresa lleva además cómo poner el icono de la app.
    const blob = await tarjetaComoImagen({
      ...datosTarjeta(),
      qrTexto: ': se abre la página para crear su contraseña y entra directamente.',
      instalar: {
        titulo: 'Para tener el icono de la app en su celular',
        bloques: [
          ['Android (Chrome):', `Abra ${pagina} en Chrome. En el Inicio toque «📲 Instalar ahora». Si no sale: los 3 puntitos ⋮ → «Instalar aplicación».`],
          ['iPhone (Safari):', `Abra ${pagina} en Safari, toque Compartir (el cuadro con la flecha hacia arriba) → «Agregar a inicio». Antes de tocar Agregar, revise que salgan la montaña verde y el nombre «Lomas Lindas»; si sale una letra u otro nombre, toque Cancelar, actualice la página y repita.`],
          ['Computadora:', `Abra ${pagina} en Chrome o Edge y toque el ícono de instalar en la barra de la dirección → Instalar.`],
        ],
      },
    });
    const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
    const titulo = String(nombre || '').replace(/[&<>"]/g, '');
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Acceso ${titulo}</title>
      <style>@page{size:Letter;margin:12mm}body{margin:0;padding:12px}img{width:110mm;display:block}</style></head>
      <body><img src="${url}" alt="Tarjeta de acceso" />
      <script>window.onload = () => setTimeout(() => window.print(), 300);</script></body></html>`);
    w.document.close();
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal da-modal" onClick={(e) => e.stopPropagation()}>
        <h3>{titulo || 'Enlace de primer acceso'}</h3>
        <p className="descripcion">
          Envía este enlace a <strong>{nombre}</strong>. Al abrirlo, crea su propia contraseña y entra
          directamente, <strong>sin escribir el usuario ni la clave temporal</strong>. Sirve una sola vez y vence en 7 días.
        </p>
        {aviso && <p className="da-aviso">{aviso}</p>}

        <div className="da-qr">
          {qr ? <img src={qr} alt="Código QR del enlace de primer acceso" /> : <div className="cargando">Generando QR…</div>}
          <span>También puede escanearlo con la cámara del celular.</span>
        </div>

        <div className="campo da-celular">
          <label>📱 Celular para WhatsApp</label>
          <input type="tel" inputMode="tel" value={celular} onChange={(e) => setCelular(e.target.value)} placeholder="Ej.: 809-555-1234" />
          <small className="nota-chica">{tel ? '✓ El botón verde abre su chat directo, aunque no esté en tus contactos.' : celular.trim() ? 'Revisa el número: deben ser 10 dígitos (809, 829 u 849).' : 'Su ficha no tiene celular: escríbelo aquí para abrir su chat directo.'}</small>
        </div>

        <div className="da-botones">
          {puedeCompartir && <button type="button" onClick={compartir} disabled={!qr}>📤 Compartir tarjeta{puedeCompartirArchivo ? ' (imagen + enlace)' : ''}</button>}
          <button type="button" className="wa" onClick={() => window.open(urlWhatsApp, '_blank')}>
            💬 WhatsApp: {tel ? 'enviar a su chat' : 'solo el mensaje (elegir contacto)'}
          </button>
          {tieneCorreo && (
            <button type="button" className="secundario" onClick={enviarPorCorreo} disabled={correo?.enviando}>
              {correo?.enviando ? 'Enviando al correo…' : correo?.ok ? '✓ Enviado al correo: envíalo otra vez' : `📧 Enviar por correo a ${email}`}
            </button>
          )}
          {correo?.texto && <p className={correo.ok ? 'tel-contacto-ok' : 'tel-contacto-aviso'} role="status">{correo.texto}</p>}
          <BotonCopiar texto={mensaje} etiqueta="📋 Copiar mensaje" clase="secundario" />
          <BotonCopiar texto={instrucciones} etiqueta="📲 Copiar instrucciones para instalar la app" clase="secundario" />
          <BotonCopiar texto={enlace} etiqueta="🔗 Copiar solo el enlace" clase="secundario" />
          <button type="button" className="secundario" onClick={copiarQr}>
            {estadoQr === 'copiado' ? '✓ QR copiado: pégalo en el chat' : estadoQr === 'descargado' ? '✓ QR descargado: adjúntalo en el chat' : '🔳 Copiar solo el QR'}
          </button>
          <button type="button" className="secundario" onClick={copiarTarjeta} disabled={!qr}>
            {estadoTarjeta === 'copiada' ? '✓ Tarjeta copiada: pégala en el chat' : estadoTarjeta === 'descargada' ? '✓ Tarjeta descargada: adjúntala en el chat' : '🖼️ Copiar tarjeta (imagen)'}
          </button>
          <button type="button" className="secundario" onClick={imprimir} disabled={!qr}>🖨️ Imprimir tarjeta con QR</button>
        </div>

        <div className="da-dato">
          <span>Usuario</span>
          <code>{email}</code>
          <BotonCopiar texto={email} />
        </div>

        {clave && (
          <details className="da-planb">
            <summary>¿No le funciona el enlace? Entrar con clave temporal</summary>
            <p className="descripcion">Que entre en {window.location.origin} con su usuario y esta clave; al entrar, el sistema le pedirá crear la suya.</p>
            <div className="da-dato">
              <span>Clave temporal</span>
              <code>{clave}</code>
              <BotonCopiar texto={clave} />
            </div>
          </details>
        )}

        <div className="pie-modal">
          <button onClick={onCerrar}>Listo</button>
        </div>
      </div>
    </div>
  );
}
