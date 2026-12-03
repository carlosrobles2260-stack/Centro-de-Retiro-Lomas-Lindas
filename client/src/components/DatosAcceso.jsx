import { useEffect, useState } from 'react';
import { numeroWhatsApp } from '../lib/telefonos.jsx';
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

// Ventana con el enlace de primer acceso de una persona.
// La oficina lo comparte (WhatsApp, cualquier app del celular, QR o tarjeta
// impresa) y la persona, al abrirlo, crea su contraseña y entra directamente:
// no tiene que escribir el usuario ni la clave temporal.
// `clave` (opcional) es la contraseña temporal, que queda como plan B.
export default function DatosAcceso({ nombre, email, enlace, clave, telefono, aviso, titulo, onCerrar }) {
  const [qr, setQr] = useState(null);

  useEffect(() => {
    let activo = true;
    import('qrcode').then((QR) => {
      QR.toDataURL(enlace, { width: 260, margin: 1, errorCorrectionLevel: 'M' }).then((url) => { if (activo) setQr(url); });
    });
    return () => { activo = false; };
  }, [enlace]);

  const primerNombre = String(nombre || '').trim().split(/\s+/)[0] || '';
  const mensaje =
    `Hola ${primerNombre}: este es tu enlace para entrar a la plataforma del Centro de Retiro Lomas Lindas.\n\n` +
    `Ábrelo, crea tu contraseña y entrarás directamente:\n${enlace}\n\n` +
    `Tu usuario es: ${email}\n` +
    'El enlace sirve una sola vez y vence en 7 días.';

  const puedeCompartir = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  async function compartir() {
    try { await navigator.share({ title: 'Acceso a Lomas Lindas', text: mensaje }); }
    catch { /* la persona cerró el menú de compartir */ }
  }

  const tel = numeroWhatsApp(telefono);
  const urlWhatsApp = `https://wa.me/${tel || ''}?text=${encodeURIComponent(mensaje)}`;

  // Tarjeta como imagen: para pegarla en un chat o enviarla por WhatsApp.
  const [estadoTarjeta, setEstadoTarjeta] = useState(null);
  const datosTarjeta = () => ({
    nombre, email, qr,
    pasos: [
      'Abre la cámara del celular y apunta a este código (o toca el enlace que te enviamos).',
      'Crea tu contraseña. ¡Listo, ya estás dentro!',
    ],
    nota: 'El código sirve una sola vez y vence en 7 días. Si vence, pide uno nuevo en la oficina.',
  });
  const nombreArchivo = `Acceso-${String(nombre || 'Lomas-Lindas').trim().replace(/\s+/g, '-')}.png`;

  function descargar(blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombreArchivo;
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

  const puedeCompartirArchivo = (() => {
    try { return puedeCompartir && typeof File === 'function' && navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }); }
    catch { return false; }
  })();
  async function compartirTarjeta() {
    const archivo = new File([await tarjetaComoImagen(datosTarjeta())], nombreArchivo, { type: 'image/png' });
    try { await navigator.share({ files: [archivo], text: mensaje }); }
    catch { /* la persona cerró el menú de compartir */ }
  }

  function imprimir() {
    const w = window.open('', '_blank', 'width=420,height=640');
    if (!w) return;
    const esc = (v) => String(v || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Acceso ${esc(nombre)}</title>
      <style>
        body { font-family: system-ui, sans-serif; text-align:center; padding:24px; color:#1f2a24; }
        .tarjeta { border:2px solid #2f6e4f; border-radius:14px; padding:20px; max-width:320px; margin:0 auto; }
        .logo { width:130px; margin:0 auto 6px; display:block; }
        h2 { color:#2f6e4f; margin:0 0 4px; font-size:17px; }
        .nombre { font-size:17px; font-weight:700; margin:10px 0 2px; }
        .paso { font-size:13px; color:#3d4a43; text-align:left; margin:10px 0 0; line-height:1.45; }
        .usuario { display:block; font-family:monospace; font-size:14px; margin-top:4px; word-break:break-all; }
        .nota { font-size:11px; color:#5d6b63; margin-top:12px; }
        img.qr { width:220px; height:220px; margin-top:10px; }
      </style></head>
      <body><div class="tarjeta">
        <img class="logo" src="${window.location.origin}/logo.png" alt="Lomas Lindas" />
        <h2>Tu acceso a la plataforma</h2>
        <div class="nombre">${esc(nombre)}</div>
        <img class="qr" src="${qr}" alt="Código QR del enlace" />
        <p class="paso"><strong>1.</strong> Abre la cámara del celular y apunta a este código.<br/>
        <strong>2.</strong> Toca el enlace que aparece.<br/>
        <strong>3.</strong> Crea tu contraseña. ¡Listo, ya estás dentro!</p>
        <p class="paso">Tu usuario: <span class="usuario">${esc(email)}</span></p>
        <div class="nota">El código sirve una sola vez y vence en 7 días.<br/>Si vence, pide uno nuevo en la oficina.</div>
      </div>
      <script>window.onload = () => setTimeout(() => window.print(), 300);</script>
      </body></html>`);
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

        <div className="da-botones">
          {puedeCompartir && <button type="button" onClick={compartir}>📤 Compartir</button>}
          <button type="button" className="wa" onClick={() => window.open(urlWhatsApp, '_blank')}>
            💬 WhatsApp{tel ? '' : ' (elegir contacto)'}
          </button>
          <BotonCopiar texto={mensaje} etiqueta="📋 Copiar mensaje" clase="secundario" />
          <BotonCopiar texto={enlace} etiqueta="🔗 Copiar solo el enlace" clase="secundario" />
          {puedeCompartirArchivo && <button type="button" className="secundario" onClick={compartirTarjeta} disabled={!qr}>📤 Compartir tarjeta (imagen)</button>}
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
