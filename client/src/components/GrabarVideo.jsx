// Grabar un video con voz dentro de la app (hasta 60 s, calidad reducida para
// que suba rápido con datos). Si el equipo no lo permite, abre la cámara del
// celular. Devuelve el video (Blob) con onListo.
import { useEffect, useRef, useState } from 'react';

const MAX_SEG = 60;
const tipoSoportado = () => {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4']) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch { /* */ }
  }
  return '';
};
const puedeGrabar = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && tipoSoportado() !== null;

export function BotonVideo({ onListo, deshabilitado }) {
  const [abierto, setAbierto] = useState(false);
  const archivo = useRef(null);
  function abrir() {
    if (puedeGrabar()) setAbierto(true); else archivo.current?.click();
  }
  return (
    <>
      <button type="button" className="vid-boton" onClick={abrir} disabled={deshabilitado}>🎥 Grabar video con voz</button>
      <input ref={archivo} type="file" accept="video/*" capture="environment" hidden
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onListo(f); e.target.value = ''; }} />
      {abierto && <Grabadora onCerrar={() => setAbierto(false)} onListo={(b) => { setAbierto(false); onListo(b); }} />}
    </>
  );
}

function Grabadora({ onCerrar, onListo }) {
  const vivo = useRef(null);
  const flujo = useRef(null);
  const grabador = useRef(null);
  const trozos = useRef([]);
  const [estado, setEstado] = useState('preparando'); // preparando | listo | grabando | revisar | error
  const [seg, setSeg] = useState(0);
  const [video, setVideo] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelado = false;
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } }, audio: true })
      .then((s) => { if (cancelado) { s.getTracks().forEach((t) => t.stop()); return; } flujo.current = s; if (vivo.current) vivo.current.srcObject = s; setEstado('listo'); })
      .catch((e) => { setError(e.name === 'NotAllowedError' ? 'Permite el uso de la cámara y el micrófono para grabar (🔒 junto a la dirección → Permitir).' : 'No se pudo abrir la cámara.'); setEstado('error'); });
    return () => { cancelado = true; flujo.current?.getTracks().forEach((t) => t.stop()); };
  }, []);

  useEffect(() => {
    if (estado !== 'grabando') return undefined;
    const t = setInterval(() => setSeg((s) => { if (s + 1 >= MAX_SEG) detener(); return s + 1; }), 1000);
    return () => clearInterval(t);
  }, [estado]);

  function grabar() {
    const tipo = tipoSoportado();
    trozos.current = [];
    const g = new MediaRecorder(flujo.current, { ...(tipo ? { mimeType: tipo } : {}), videoBitsPerSecond: 600000, audioBitsPerSecond: 64000 });
    g.ondataavailable = (e) => { if (e.data?.size) trozos.current.push(e.data); };
    g.onstop = () => {
      const blob = new Blob(trozos.current, { type: (g.mimeType || tipo || 'video/webm').split(';')[0] });
      setVideo({ blob, url: URL.createObjectURL(blob) }); setEstado('revisar');
    };
    grabador.current = g; g.start(1000); setSeg(0); setEstado('grabando');
  }
  function detener() { try { if (grabador.current?.state === 'recording') grabador.current.stop(); } catch { /* */ } }
  function repetir() { if (video) URL.revokeObjectURL(video.url); setVideo(null); setSeg(0); setEstado('listo'); }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div className="vid-fondo">
      <div className="vid-caja">
        <div className="vid-cab"><strong>🎥 Video del incidente</strong><button type="button" className="secundario chico" onClick={onCerrar}>Cerrar</button></div>
        {estado === 'error' ? <p className="error">{error}</p> : (
          <>
            <div className="vid-pantalla">
              <video ref={vivo} autoPlay muted playsInline style={{ display: estado === 'revisar' ? 'none' : 'block' }} />
              {estado === 'revisar' && video && <video src={video.url} controls playsInline />}
              {estado === 'grabando' && <span className="vid-rec"><i /> {mmss(seg)} / {mmss(MAX_SEG)}</span>}
            </div>
            <p className="descripcion" style={{ margin: '8px 0' }}>
              {estado === 'grabando' ? 'Cuenta en voz alta qué pasó, dónde y quiénes estaban.' : estado === 'revisar' ? 'Revisa el video. Si está bien, toca «Usar este video».' : `Apunta la cámara y toca «Grabar». Máximo ${MAX_SEG} segundos.`}
            </p>
            <div className="vid-botones">
              {estado === 'listo' && <button type="button" className="vid-grabar" onClick={grabar}>⏺ Grabar</button>}
              {estado === 'grabando' && <button type="button" className="vid-detener" onClick={detener}>⏹ Detener</button>}
              {estado === 'revisar' && <><button type="button" className="secundario" onClick={repetir}>↺ Repetir</button><button type="button" onClick={() => onListo(video.blob)}>✔ Usar este video</button></>}
              {estado === 'preparando' && <span className="descripcion">Abriendo la cámara…</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Sube un video a un incidente (cuerpo = el archivo). Devuelve la lista de videos.
export async function subirVideo(incidenteId, blob, alProgreso) {
  return subirVideoA(`/api/incidentes/${incidenteId}/video`, blob, alProgreso);
}

// Sube un video a cualquier ruta que lo reciba como archivo (p. ej. denuncias).
export async function subirVideoA(url, blob, alProgreso) {
  const token = localStorage.getItem('ll_token');
  return new Promise((resolver, rechazar) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    if (token) x.setRequestHeader('Authorization', `Bearer ${token}`);
    x.setRequestHeader('Content-Type', (blob.type || 'video/webm').split(';')[0]);
    x.upload.onprogress = (e) => { if (e.lengthComputable && alProgreso) alProgreso(Math.round((e.loaded / e.total) * 100)); };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* */ } x.status < 300 ? resolver(d.videos || [])
      : rechazar(new Error(d.error || (x.status === 413
        ? 'El video pesa demasiado (máximo 80 MB). Grábalo más corto, de menos de 1 minuto.'
        : `No se pudo subir el video (error ${x.status}). Inténtalo de nuevo en un momento; si se repite, avisa a la oficina.`))); };
    x.onerror = () => rechazar(new Error('Se perdió la conexión al subir el video. Inténtalo de nuevo.'));
    x.send(blob);
  });
}
