// Portal del residente: denuncias de faltas al reglamento de convivencia y
// sucesos (ruidos, basura, mascotas, construcción fuera de horario…), con
// seguimiento. La identidad del denunciante es reservada: la ven solo la
// oficina y seguridad, nunca el vecino denunciado.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import { fechaHora } from '../lib/format.jsx';
import { Telefono, TextoConTelefonos } from '../lib/telefonos.jsx';
import TextoDictado from './TextoDictado.jsx';
import ElegirArchivo from './ElegirArchivo.jsx';
import { BotonVideo, subirVideoA } from './GrabarVideo.jsx';
import UbicacionGPS, { enlaceMapa } from './UbicacionGPS.jsx';
import { EnlaceVisor } from './Visor.jsx';
import { revisarResidencial } from '../lib/perimetro.js';

const ESTADO = { abierto: ['📥 Recibida', 'azul'], en_proceso: ['🔎 En proceso', 'amarillo'], cerrado: ['✅ Resuelta', 'verde'] };

function Formulario({ tipos, alCerrar, alGuardar, irA }) {
  const [f, setF] = useState({ tipo: '', descripcion: '', ubicacion: '', norma: '', urgente: false, gps: null });
  // Solo se denuncia lo que pasa dentro de Lomas Lindas: se avisa apenas se
  // toma la ubicación (el servidor también lo revisa).
  const [perimetro, setPerimetro] = useState([]);
  useEffect(() => { api.get('/denuncias/perimetro').then((r) => setPerimetro(r.puntos || [])).catch(() => {}); }, []);
  const revisionGps = revisarResidencial(perimetro, f.gps);
  const [fotos, setFotos] = useState([]);
  const [videos, setVideos] = useState([]);
  const [estado, setEstado] = useState(null);
  const [error, setError] = useState(null);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));
  async function elegirFotos(e) {
    const files = Array.from(e.target.files || []);
    try { for (const x of files) { const b = await archivoAImagenBase64(x); setFotos((a) => [...a, b].slice(0, 6)); } } catch (err) { setError(err.message); }
    e.target.value = '';
  }
  async function enviar(e) {
    e.preventDefault(); setError(null);
    if (!f.tipo) return setError('Elige qué tipo de situación quieres reportar.');
    setEstado('Enviando…');
    try {
      const r = await api.post('/denuncias', { ...f, fotos_base64: fotos });
      // La denuncia ya quedó enviada: si un video falla se avisa, pero no se
      // vuelve a enviar (se duplicaría).
      let fallaVideo = null;
      for (let k = 0; k < videos.length && !fallaVideo; k++) {
        try { await subirVideoA(`/api/denuncias/${r.id}/video`, videos[k], (pct) => setEstado(`Subiendo video ${k + 1} de ${videos.length}… ${pct}%`)); }
        catch (err) { fallaVideo = err.message; }
      }
      if (fallaVideo) alert(`✅ Tu denuncia se envió.\n\n⚠️ El video no se pudo subir: ${fallaVideo}\nSi es importante, llama a la garita: 809-350-4505.`);
      alGuardar();
    } catch (err) { setError(err.message); setEstado(null); }
  }
  return (
    <div className="modal-fondo" onClick={alCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>Nueva denuncia</h3>
        <p className="den-reservada">🔒 <b>Tu identidad es reservada.</b> Solo la oficina y seguridad saben quién denuncia; el vecino denunciado nunca lo ve.</p>
        <div className="campo"><label>¿Qué pasó? *</label>
          <select value={f.tipo} onChange={(e) => pon('tipo', e.target.value)} required>
            <option value="">Seleccionar…</option>
            {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div className="campo"><label>Cuéntanos los detalles *</label>
          <TextoDictado rows={4} value={f.descripcion} onChange={(v) => pon('descripcion', v)} required
            placeholder="Qué pasó, cuándo y desde qué hora. Puedes tocar 🎤 Dictar y hablar." />
        </div>
        <label className="ag-check den-urgente"><input type="checkbox" checked={f.urgente} onChange={(e) => pon('urgente', e.target.checked)} /> 🚨 Es urgente: está pasando ahora</label>
        {f.urgente && <p className="dic-aviso">Si hay peligro, llama también a la garita: <Telefono numero="809-350-4505" /></p>}
        <div className="campo"><label>¿Dónde está pasando?</label>
          <UbicacionGPS valor={f.gps} onChange={(v) => pon('gps', v)} automatico={f.urgente} />
          {revisionGps && !revisionGps.ok && <p className="gps-fuera">{revisionGps.texto} Solo se reciben denuncias de lo que pasa dentro del residencial. Si estás en Lomas Lindas, toca «Actualizar» con el GPS encendido. Si no estás allí, toca «Quitar» y escribe abajo en qué solar o calle está pasando. Si es fuera del residencial, llama al 911.</p>}
          <p className="descripcion" style={{ margin: '4px 0 6px' }}>Con tu ubicación, la patrulla llega directo. Solo la ven la oficina y seguridad.</p>
          <input value={f.ubicacion} onChange={(e) => pon('ubicacion', e.target.value)} placeholder="Y/o escribe el lugar: Solar 120, calle 3, área verde…" maxLength={150} />
        </div>
        <div className="campo"><label>Norma que se incumple (opcional)</label>
          <input value={f.norma} onChange={(e) => pon('norma', e.target.value)} placeholder="Ej.: Normas de convivencia, art. 5 (ruidos)" maxLength={200} />
          <button type="button" className="av-link" onClick={() => irA('normativas')}>📜 Ver normas de convivencia</button>
        </div>
        <div className="campo"><label>Fotos (opcional)</label>
          <ElegirArchivo multiple onChange={elegirFotos} />
          {fotos.length > 0 && <div className="den-fotos">{fotos.map((x, k) => (
            <span key={k}><img src={x} alt="" /><button type="button" onClick={() => setFotos((a) => a.filter((_, i) => i !== k))}>×</button></span>
          ))}</div>}
        </div>
        <div className="campo"><label>Video con voz (opcional)</label>
          {videos.length < 3 && <BotonVideo onListo={(v) => setVideos((a) => [...a, v])} />}
          {videos.map((v, k) => <div key={k} className="vid-nuevos">🎬 Video {k + 1} listo ({(v.size / 1048576).toFixed(1)} MB) <button type="button" className="av-link" onClick={() => setVideos((a) => a.filter((_, i) => i !== k))}>Quitar</button></div>)}
        </div>
        {estado && <p className="ok-msg">{estado}</p>}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={alCerrar}>Cancelar</button>
          <button type="submit" disabled={!!estado}>Enviar denuncia</button>
        </div>
      </form>
    </div>
  );
}

export default function Denuncias({ irA }) {
  const [datos, setDatos] = useState(null);
  const [nueva, setNueva] = useState(false);
  const [gracias, setGracias] = useState(false);
  const [error, setError] = useState(null);
  const cargar = () => api.get('/denuncias').then(setDatos).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);
  return (
    <div className="denuncias">
      <p className="descripcion">Reporta ruidos, basura, mascotas sueltas, construcción fuera de horario u otras faltas a las normas de convivencia. La oficina y seguridad le dan seguimiento y aquí ves la respuesta.</p>
      {gracias && <div className="card pv-gracias">✅ Recibimos tu denuncia y ya avisamos a la garita y al supervisor. Si nadie la toma en 10 minutos, les volvemos a avisar, también a la patrulla. Te avisaremos en la campanita y en tu celular cuando haya novedades.</div>}
      <button type="button" className="den-nueva" onClick={() => { setGracias(false); setNueva(true); }}>📣 Hacer una denuncia</button>
      {error && <p className="error">{error}</p>}
      {!datos ? <div className="cargando">Cargando…</div> : datos.denuncias.length === 0
        ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no has hecho denuncias.</p></div>
        : datos.denuncias.map((d) => (
          <div key={d.id} className="card den-item">
            <div className="den-cab"><strong>{d.tipo}</strong><span className={`badge ${ESTADO[d.estado]?.[1] || 'gris'}`}>{ESTADO[d.estado]?.[0] || d.estado}</span></div>
            <small className="ag-meta">{fechaHora(d.fecha)}{d.ubicacion ? ` · 📍 ${d.ubicacion}` : ''}{d.gravedad === 'alta' ? ' · 🚨 Urgente' : ''}</small>
            {d.lat != null && <a className="ag-meta den-ubic" href={enlaceMapa(d.lat, d.lng)} target="_blank" rel="noreferrer">🗺️ Ubicación que enviaste</a>}
            <p className="ag-desc"><TextoConTelefonos texto={d.descripcion} /></p>
            {d.norma && <div className="ag-meta">📜 {d.norma}</div>}
            {(d.fotos.length > 0 || d.videos.length > 0) && (
              <div className="den-fotos">
                {d.fotos.map((x) => <EnlaceVisor key={x} href={x} titulo="Foto de la denuncia"><img src={x} alt="" /></EnlaceVisor>)}
                {d.videos.map((v) => <video key={v} src={`${v}#t=0.1`} controls preload="metadata" playsInline />)}
              </div>
            )}
            {d.respuesta
              ? <div className="den-respuesta"><b>💬 Respuesta de la administración</b><p>{d.respuesta}</p>{d.respondido_en && <small>{fechaHora(d.respondido_en)}</small>}</div>
              : d.estado !== 'cerrado' && <div className="ag-meta">⏳ Pendiente de respuesta</div>}
          </div>
        ))}
      {nueva && datos && <Formulario tipos={datos.tipos} irA={irA} alCerrar={() => setNueva(false)} alGuardar={() => { setNueva(false); setGracias(true); cargar(); }} />}
    </div>
  );
}
