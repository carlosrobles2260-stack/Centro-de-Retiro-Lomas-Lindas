import { useEffect, useRef, useState } from 'react';

// Escáner de códigos QR usando la cámara del dispositivo.
// Llama a onDetectado(codigo) cuando lee un QR correctamente.
// Detiene el escáner sin romper la pantalla: la librería LANZA un error (no
// una promesa rechazada) si ya se detuvo o se está deteniendo, y ese error
// dentro del cierre de la ventana dejaba toda la app en blanco.
function parar(instancia) {
  try { instancia?.stop().catch(() => {}); } catch { /* ya estaba detenido */ }
}

export default function EscanerQR({ onDetectado, onCerrar }) {
  const [error, setError] = useState(null);
  const contenedorId = useRef('qr-reader-' + Math.random().toString(36).slice(2));
  const scannerRef = useRef(null);

  useEffect(() => {
    let detenido = false;
    let instancia = null;

    import('html5-qrcode')
      .then(({ Html5Qrcode }) => {
        if (detenido) return;
        instancia = new Html5Qrcode(contenedorId.current);
        scannerRef.current = instancia;
        return instancia.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (texto) => {
            // Detener antes de notificar para no leer el mismo QR varias veces.
            parar(instancia);
            onDetectado(texto.trim());
          },
          () => {} // errores por frame: se ignoran
        );
      })
      .catch((e) => setError(mensajeCamara(e)));

    return () => {
      detenido = true;
      parar(scannerRef.current);
    };
  }, []); // eslint-disable-line

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 360, textAlign: 'center' }}>
        <h3>Escanear credencial</h3>
        <p className="descripcion">Apunta la cámara al código QR del visitante.</p>
        <div id={contenedorId.current} style={{ width: '100%', minHeight: 240, background: '#000', borderRadius: 10, overflow: 'hidden' }} />
        {error && <p className="error">{error}</p>}
        <div className="pie-modal" style={{ justifyContent: 'center' }}>
          <button className="secundario" onClick={onCerrar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// Texto claro para el guardia cuando la cámara no arranca.
function mensajeCamara(e) {
  const n = e?.name || '';
  const m = String(e?.message || e || '');
  if (n === 'NotAllowedError' || /permission|denied/i.test(m)) return 'El navegador no dio permiso para usar la cámara. Toca el candado de la barra de direcciones, permite la cámara y vuelve a abrir esta pantalla.';
  if (n === 'NotFoundError' || /not ?found|no camera|requested device/i.test(m)) return 'No se encontró una cámara en este equipo.';
  if (n === 'NotReadableError' || /in use|could not start/i.test(m)) return 'La cámara está siendo usada por otra aplicación. Ciérrala y vuelve a intentar.';
  if (!window.isSecureContext) return 'La cámara solo funciona con conexión segura (https).';
  return 'No se pudo iniciar la cámara' + (m && m !== 'undefined' ? `: ${m}` : '. Revisa el permiso de cámara del navegador.');
}
