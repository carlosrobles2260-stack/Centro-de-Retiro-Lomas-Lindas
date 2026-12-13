import { useEffect, useState, useCallback } from 'react';
import { BotonVideo, subirVideo } from '../components/GrabarVideo.jsx';
import UbicacionGPS, { enlaceComoLlegar } from '../components/UbicacionGPS.jsx';
import { Link } from 'react-router-dom';
import TextoDictado from '../components/TextoDictado.jsx';
import ElegirArchivo from '../components/ElegirArchivo.jsx';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Badge, fechaHora, nombreConAlias } from '../lib/format.jsx';
import { TextoConTelefonos } from '../lib/telefonos.jsx';
import { archivoAImagenBase64 } from '../lib/imagen.js';
import Paginacion from '../components/Paginacion.jsx';
import { revisarResidencial, textoDistancia } from '../lib/perimetro.js';

const GRAVEDADES = ['baja', 'media', 'alta', 'critica'];
const ESTADOS = ['abierto', 'en_proceso', 'cerrado'];

// Todas las fotos de un incidente: la principal + las adicionales.
function videosDe(i) {
  try { return JSON.parse(i?.videos || '[]'); } catch { return []; }
}

function fotosDe(i) {
  let extra = [];
  try { extra = JSON.parse(i?.fotos_extra || '[]'); } catch { extra = []; }
  return [i?.foto, ...(Array.isArray(extra) ? extra : [])].filter(Boolean);
}
const INVOLUCRADOS = [
  { valor: 'visitante', label: 'Visitante' },
  { valor: 'propietario', label: 'Propietario' },
  { valor: 'empleado', label: 'Empleado' },
  { valor: 'seguridad', label: 'Personal de seguridad' },
  { valor: 'otro', label: 'Otro / externo' },
];
const etiquetaInvolucrado = (v) => INVOLUCRADOS.find((i) => i.valor === v)?.label || v;

export default function Incidentes() {
  // Seguridad reporta y edita; eliminar es solo para la oficina.
  const { usuario, puede } = useAuth();
  const puedeResponder = ['admin', 'administracion', 'supervisor', 'jefe_garita'].includes(usuario?.rol);
  const puedeEliminar = usuario?.rol === 'admin' || usuario?.rol === 'administracion';
  const escribe = puede('incidentes', 'escribir');
  const [filas, setFilas] = useState([]);
  const [empleados, setEmpleados] = useState([]);
  const [propietarios, setPropietarios] = useState([]);
  const [tipos, setTipos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [modal, setModal] = useState(null); // null | {} nuevo | fila editar
  const [filtroEstado, setFiltroEstado] = useState('');
  const [filtroGravedad, setFiltroGravedad] = useState('');
  const [soloDenuncias, setSoloDenuncias] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [paginas, setPaginas] = useState(1);
  const [total, setTotal] = useState(0);

  const cargar = useCallback(async () => {
    setCargando(true);
    const qs = new URLSearchParams();
    if (filtroEstado) qs.set('estado', filtroEstado);
    if (filtroGravedad) qs.set('gravedad', filtroGravedad);
    if (soloDenuncias) qs.set('origen', 'residente');
    qs.set('pagina', String(pagina));
    qs.set('limite', '10');
    const r = await api.get('/incidentes?' + qs.toString());
    const lista = Array.isArray(r) ? r : (r.datos || []);
    setFilas(lista);
    setPaginas(Array.isArray(r) ? 1 : (r.paginas || 1));
    setTotal(Array.isArray(r) ? lista.length : (r.total || 0));
    setCargando(false);
  }, [filtroEstado, filtroGravedad, soloDenuncias, pagina]);

  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { setPagina(1); }, [filtroEstado, filtroGravedad, soloDenuncias]);
  useEffect(() => {
    api.get('/empleados').then(setEmpleados).catch(() => {});
    api.get('/propietarios').then(setPropietarios).catch(() => {});
    api.get('/tipos-incidencia?activos=1').then(setTipos).catch(() => {});
  }, []);

  async function eliminar(f) {
    if (!confirm('¿Eliminar este incidente?')) return;
    try { await api.del(`/incidentes/${f.id}`); cargar(); } catch (err) { alert(err.message); }
  }

  return (
    <div>
      <div className="barra">
        <div>
          <h2>Incidentes de seguridad</h2>
          <p className="descripcion">Bitácora de novedades. Puedes adjuntar fotos de evidencia y asignar un responsable.</p>
        </div>
        {escribe && <button onClick={() => setModal({})}>+ Reportar incidente</button>}
      </div>

      <div className="barra">
        <div className="filtros">
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value)}>
            <option value="">Estado: todos</option>
            {ESTADOS.map((e) => <option key={e} value={e}>{e.replace('_', ' ')}</option>)}
          </select>
          <select value={filtroGravedad} onChange={(e) => setFiltroGravedad(e.target.value)}>
            <option value="">Gravedad: todas</option>
            {GRAVEDADES.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          <label className="ag-check" style={{ margin: 0 }}><input type="checkbox" checked={soloDenuncias} onChange={(e) => setSoloDenuncias(e.target.checked)} /> 📣 Solo denuncias de residentes</label>
        </div>
      </div>

      <div>
        {cargando ? (
          <div className="cargando">Cargando...</div>
        ) : filas.length === 0 ? (
          <div className="vacio">No hay incidentes registrados.</div>
        ) : (
          <div className="inc-lista">
            {filas.map((i) => {
              const fotos = fotosDe(i);
              return (
                <article key={i.id} className="card inc-card">
                  <div className="inc-cab">
                    <span className="inc-fecha">{fechaHora(i.fecha)}</span>
                    <span className="inc-badges"><Badge estado={i.gravedad} /> <Badge estado={i.estado} /></span>
                  </div>
                  {i.origen === 'residente' && <div className="inc-denuncia">📣 Denuncia de residente{i.reportado_por_nombre ? ` · ${i.reportado_por_nombre}` : ''} <small>(identidad reservada)</small></div>}
                  <div className="inc-tipo">
                    {i.tipo}
                    {i.involucrado && i.origen !== 'residente' && <span className="inc-suave"> · con {etiquetaInvolucrado(i.involucrado).toLowerCase()}</span>}
                  </div>
                  <p className="inc-desc"><TextoConTelefonos texto={i.descripcion} /></p>
                  {(i.ubicacion || i.lat != null || i.propietario_nombre || i.responsable_nombre || i.reportado_por_nombre || i.norma) && (
                    <div className="inc-meta">
                      {i.ubicacion && <span>📍 {i.ubicacion}</span>}
                      {i.lat != null && <span className="inc-gps"><a href={enlaceComoLlegar(i.lat, i.lng)} target="_blank" rel="noreferrer">🧭 Cómo llegar</a> · <Link to={`/mapa?inc=${i.id}`}>🗺️ Ver en el mapa</Link>{i.precision_m != null ? ` · ±${Math.round(i.precision_m)} m` : ''}</span>}
                      {i.fuera_m != null && <span className="inc-fuera">⚠️ Ubicación fuera de Lomas Lindas (a unos {textoDistancia(i.fuera_m)}). Confirma con quien la reportó dónde pasó.</span>}
                      {i.propietario_nombre && <span>🏠 {i.propietario_nombre}{i.propiedad ? ` · ${i.propiedad}` : ''}</span>}
                      {i.responsable_nombre && <span>👤 Responsable: {i.responsable_nombre}</span>}
                      {i.reportado_por_nombre && i.origen !== 'residente' && <span>📝 Reportó: {i.reportado_por_nombre}</span>}
                      {i.norma && <span>📜 {i.norma}</span>}
                    </div>
                  )}
                  {videosDe(i).length > 0 && (
                    <div className="inc-videos">
                      {/* «#t=0.1» hace que el celular muestre el primer cuadro como vista previa. */}
                      {videosDe(i).map((v) => <video key={v} src={`${v}#t=0.1`} controls preload="metadata" playsInline />)}
                    </div>
                  )}
                  {fotos.length > 0 && (
                    <div className="inc-fotos">
                      {fotos.map((f) => (
                        <a key={f} href={f} target="_blank" rel="noreferrer"><img src={f} alt="Evidencia" loading="lazy" /></a>
                      ))}
                    </div>
                  )}
                  {i.nota_interna && <div className="inc-nota">🛡️ <b>Nota de seguridad:</b> {i.nota_interna}</div>}
                  {i.origen === 'residente' && (i.respuesta
                    ? <div className="den-respuesta"><b>💬 Respuesta al residente</b><p>{i.respuesta}</p></div>
                    : <div className="inc-pendiente">⏳ Falta responder al residente{puedeResponder ? ' (toca «Editar»)' : ' (lo hace el supervisor, la garita o la oficina)'}</div>)}
                  <div className="inc-acc">
                    {escribe && <button className="secundario" onClick={() => setModal(i)}>Editar</button>}
                    {puedeEliminar && <button className="peligro" onClick={() => eliminar(i)}>Eliminar</button>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {!cargando && <Paginacion pagina={pagina} paginas={paginas} total={total} etiqueta="incidente" onCambio={setPagina} />}

      {modal && (
        <ModalIncidente
          incidente={modal}
          empleados={empleados}
          propietarios={propietarios}
          tipos={tipos}
          onCerrar={() => setModal(null)}
          onGuardado={() => { setModal(null); cargar(); }}
        />
      )}
    </div>
  );
}

function ModalIncidente({ incidente, empleados, propietarios, tipos, onCerrar, onGuardado }) {
  const esNuevo = !incidente.id;
  // Denuncia de un residente: lo que él reportó (tipo, urgencia, detalle,
  // lugar, ubicación, norma) no se cambia; seguridad y la oficina solo llenan
  // su parte (responsable, estado, nota interna, respuesta, evidencia).
  const esDenuncia = incidente.origen === 'residente';
  const [datos, setDatos] = useState({
    tipo: incidente.tipo || tipos[0]?.nombre || '',
    involucrado: incidente.involucrado || '',
    gravedad: incidente.gravedad || 'baja',
    estado: incidente.estado || 'abierto',
    descripcion: incidente.descripcion || '',
    ubicacion: incidente.ubicacion || '',
    responsable_id: incidente.responsable_id || '',
    propietario_id: incidente.propietario_id || '',
    respuesta: incidente.respuesta || '',
    nota_interna: incidente.nota_interna || '',
  });
  const { usuario: yoUsuario } = useAuth();
  const respondeResidente = ['admin', 'administracion', 'supervisor', 'jefe_garita'].includes(yoUsuario?.rol);
  const [gps, setGps] = useState(incidente.lat != null ? { lat: incidente.lat, lng: incidente.lng, precision: incidente.precision_m } : null);
  // Contorno del residencial: avisa si la ubicación queda fuera (el servidor decide).
  const [perimetro, setPerimetro] = useState([]);
  useEffect(() => { api.get('/incidentes/perimetro').then((r) => setPerimetro(r.puntos || [])).catch(() => {}); }, []);
  const gpsIgual = gps && incidente.lat != null && Math.abs(Number(gps.lat) - Number(incidente.lat)) <= 2e-5 && Math.abs(Number(gps.lng) - Number(incidente.lng)) <= 2e-5;
  const revisionGps = revisarResidencial(perimetro, gps);
  const [fotosNuevas, setFotosNuevas] = useState([]); // base64 de las fotos agregadas ahora
  const [videosNuevos, setVideosNuevos] = useState([]); // videos grabados ahora (se suben al guardar)
  const [subiendo, setSubiendo] = useState(null);
  const videosExistentes = videosDe(incidente);
  const existentes = fotosDe(incidente);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  async function elegirFotos(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const b64s = [];
      for (const f of files) b64s.push(await archivoAImagenBase64(f));
      setFotosNuevas((a) => [...a, ...b64s]);
    } catch (err) {
      setError(err.message);
    }
    e.target.value = '';
  }

  async function enviar(ev) {
    ev.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      // La ubicación solo se envía si cambió (así responder no la vuelve a revisar).
      const payload = { ...datos, responsable_id: datos.responsable_id || null, propietario_id: datos.propietario_id || null, ...(gpsIgual || esDenuncia ? {} : { gps }) };
      if (esDenuncia) { delete payload.tipo; delete payload.gravedad; delete payload.descripcion; delete payload.ubicacion; }
      if (fotosNuevas.length) payload.fotos_base64 = fotosNuevas;
      const r = esNuevo ? await api.post('/incidentes', payload) : await api.put(`/incidentes/${incidente.id}`, payload);
      const id = esNuevo ? r?.id : incidente.id;
      // Los videos se suben después, uno por uno, mostrando el avance. Si uno
      // falla, lo demás YA quedó guardado: se dice así y se cierra (repetir el
      // guardado crearía un incidente duplicado).
      let fallaVideo = null;
      for (let k = 0; k < videosNuevos.length && !fallaVideo; k++) {
        setSubiendo({ n: k + 1, total: videosNuevos.length, pct: 0 });
        try { await subirVideo(id, videosNuevos[k], (pct) => setSubiendo({ n: k + 1, total: videosNuevos.length, pct })); }
        catch (e) { fallaVideo = `${videosNuevos.length > 1 ? `El video ${k + 1}` : 'El video'} no se subió: ${e.message}`; }
      }
      setSubiendo(null);
      if (fallaVideo) alert(`✅ ${esNuevo ? 'El incidente se guardó' : 'Los cambios se guardaron'}${datos.respuesta?.trim() ? ', con la respuesta al residente' : ''}.\n\n⚠️ ${fallaVideo}\nPara agregarlo, toca «Editar» y vuelve a grabarlo.`);
      // Si se escribió una respuesta al residente y no quedó guardada, decirlo.
      const escrita = String(datos.respuesta || '').trim();
      if (!esNuevo && escrita && (r?.respuesta || '') !== escrita) {
        alert('⚠️ Los cambios se guardaron, pero la respuesta al residente NO quedó guardada. Vuelve a tocar «Editar», revisa el cuadro «💬 Respuesta al residente» y guarda otra vez. Si se repite, avisa a la oficina.');
      }
      onGuardado();
    } catch (err) {
      setError(err.message);
      setSubiendo(null);
      setGuardando(false);
      // En el celular el aviso rojo queda al final de la ventana: también en una alerta.
      alert(`⚠️ No se guardó. ${err.message}`);
    }
  }

  const set = (k, v) => setDatos((d) => ({ ...d, [k]: v }));

  // Al elegir propietario, sugiere su propiedad como lugar si está vacío.
  function elegirPropietario(id) {
    const p = propietarios.find((x) => String(x.id) === String(id));
    setDatos((d) => ({ ...d, propietario_id: id, ubicacion: d.ubicacion || p?.propiedad || '' }));
  }

  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={enviar}>
        <h3>{esNuevo ? 'Reportar incidente' : esDenuncia ? 'Atender denuncia' : 'Editar incidente'}</h3>

        {esDenuncia && (
          <div className="den-original">
            <b>📣 Lo que reportó el residente</b> <small>(no se puede cambiar)</small>
            <div className="den-original-tipo">{incidente.tipo}{incidente.gravedad === 'alta' ? ' · 🚨 Urgente' : ''}</div>
            <p>{incidente.descripcion}</p>
            {incidente.ubicacion && <div>📍 {incidente.ubicacion}</div>}
            {incidente.lat != null && <div><a href={enlaceComoLlegar(incidente.lat, incidente.lng)} target="_blank" rel="noreferrer">🧭 Ubicación que envió</a>{revisionGps && !revisionGps.ok ? <span className="gps-fuera"> · {revisionGps.texto}</span> : ''}</div>}
            {incidente.norma && <div>📜 {incidente.norma}</div>}
          </div>
        )}

        {!esDenuncia && (
          <div className="campo">
            <label>Tipo</label>
            <select value={datos.tipo} onChange={(e) => set('tipo', e.target.value)}>
              {/* Si el tipo guardado ya no está en el catálogo, se muestra igual. */}
              {datos.tipo && !tipos.some((t) => t.nombre === datos.tipo) && <option value={datos.tipo}>{datos.tipo}</option>}
              {tipos.map((t) => <option key={t.id} value={t.nombre}>{t.nombre}</option>)}
            </select>
          </div>
        )}

        <div className="fila">
          {!esDenuncia && (
            <div className="campo">
              <label>Gravedad</label>
              <select value={datos.gravedad} onChange={(e) => set('gravedad', e.target.value)}>
                {GRAVEDADES.map((g) => <option key={g} value={g} style={{ textTransform: 'capitalize' }}>{g}</option>)}
              </select>
            </div>
          )}
          <div className="campo">
            <label>¿Con quién fue?</label>
            <select value={datos.involucrado} onChange={(e) => set('involucrado', e.target.value)}>
              <option value="">Sin especificar</option>
              {INVOLUCRADOS.map((o) => <option key={o.valor} value={o.valor}>{o.label}</option>)}
            </select>
          </div>
        </div>

        {!esDenuncia && (
        <div className="campo">
          <label>Descripción *</label>
          <TextoDictado rows={4} value={datos.descripcion} required onChange={(v) => set('descripcion', v)}
            placeholder="Qué pasó, dónde, quiénes estaban. Puedes tocar 🎤 Dictar y hablar." />
        </div>
        )}
        <div className="campo">
          <label>Propietario relacionado</label>
          <select value={datos.propietario_id} onChange={(e) => elegirPropietario(e.target.value)}>
            <option value="">Ninguno</option>
            {propietarios.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.propiedad ? ` · ${p.propiedad}` : ''}</option>)}
          </select>
        </div>
        {!esDenuncia && (
          <div className="campo">
            <label>Lugar</label>
            <input value={datos.ubicacion} onChange={(e) => set('ubicacion', e.target.value)} placeholder="Dónde ocurrió" />
          </div>
        )}
        {!esDenuncia && <div className="campo"><label>Ubicación GPS</label><UbicacionGPS valor={gps} onChange={setGps} />
          {revisionGps && !revisionGps.ok && <p className="gps-fuera">{revisionGps.texto} {gpsIgual
            ? 'Se guardó antes de esta regla: puedes responder y cerrar sin cambiarla.'
            : 'No se podrá guardar: toca «Actualizar» con el GPS encendido, o «Quitar» y escribe el lugar.'}</p>}
        </div>}

        {/* Responsable en su propia fila: los nombres largos no caben a media fila. */}
        <div>
          <div className="campo">
            <label>Responsable</label>
            <select value={datos.responsable_id} onChange={(e) => set('responsable_id', e.target.value)}>
              <option value="">Sin asignar</option>
              {empleados.map((e) => <option key={e.id} value={e.id}>{nombreConAlias(e)}</option>)}
            </select>
          </div>
          <div className="campo">
            <label>Estado</label>
            <select value={datos.estado} onChange={(e) => set('estado', e.target.value)}>
              {ESTADOS.map((e) => <option key={e} value={e}>{e.replace('_', ' ')}</option>)}
            </select>
          </div>
        </div>

        <div className="campo">
          <label>Fotos de evidencia {existentes.length + fotosNuevas.length > 0 && `(${existentes.length + fotosNuevas.length})`}</label>
          <ElegirArchivo multiple onChange={elegirFotos} />
          {(existentes.length > 0 || fotosNuevas.length > 0) && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
              {existentes.map((f) => <img key={f} src={f} alt="evidencia" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8 }} />)}
              {fotosNuevas.map((f, k) => (
                <div key={k} style={{ position: 'relative' }}>
                  <img src={f} alt="nueva" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 8, outline: '2px solid var(--verde)' }} />
                  <button type="button" className="peligro chico" style={{ position: 'absolute', top: 2, right: 2, padding: '0 6px' }} onClick={() => setFotosNuevas((a) => a.filter((_, x) => x !== k))}>×</button>
                </div>
              ))}
            </div>
          )}
        </div>

        {incidente.origen === 'residente' && (
          <div className="campo">
            <label>🛡️ Nota interna (lo que hizo seguridad; el residente no la ve)</label>
            <TextoDictado rows={2} value={datos.nota_interna} onChange={(v) => set('nota_interna', v)}
              placeholder="Ej.: Llegué a las 10:40 p. m., hablé con el encargado y apagaron la música." />
          </div>
        )}
        {incidente.origen === 'residente' && !respondeResidente && incidente.respuesta && (
          <div className="den-respuesta"><b>💬 Respuesta enviada al residente</b><p>{incidente.respuesta}</p></div>
        )}
        {incidente.origen === 'residente' && respondeResidente && (
          <div className="campo den-resp-campo">
            <label>💬 Respuesta al residente (la verá en su portal)</label>
            <TextoDictado rows={3} value={datos.respuesta} onChange={(v) => set('respuesta', v)}
              placeholder="Ej.: Se habló con el vecino del Solar 120 y se comprometió a bajar el volumen después de las 10 p. m." />
            <p className="descripcion" style={{ margin: '4px 0 0' }}>Al guardar, al residente le llega un aviso con el estado y esta respuesta. No incluyas datos personales de otros vecinos.</p>
          </div>
        )}

        <div className="campo">
          <label>Video con voz {videosExistentes.length + videosNuevos.length > 0 && `(${videosExistentes.length + videosNuevos.length})`}</label>
          {videosExistentes.length + videosNuevos.length < 3 && <BotonVideo onListo={(b) => setVideosNuevos((v) => [...v, b])} deshabilitado={guardando} />}
          {videosNuevos.length > 0 && (
            <div className="vid-nuevos">
              {videosNuevos.map((v, k) => (
                <span key={k}>🎬 Video {videosExistentes.length + k + 1} listo ({(v.size / 1048576).toFixed(1)} MB) · se sube al guardar{' '}
                  <button type="button" className="av-link" onClick={() => setVideosNuevos((a) => a.filter((_, x) => x !== k))}>Quitar</button></span>
              ))}
            </div>
          )}
          <p className="descripcion" style={{ margin: '4px 0 0' }}>Graba lo que pasó y cuéntalo en voz alta (hasta 60 segundos).</p>
        </div>

        {subiendo && <p className="ok-msg">⏫ Subiendo video {subiendo.n} de {subiendo.total}… {subiendo.pct}%</p>}
        {error && <p className="error">{error}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cancelar</button>
          <button type="submit" disabled={guardando}>{guardando ? (subiendo ? 'Subiendo video…' : 'Guardando...') : 'Guardar'}</button>
        </div>
      </form>
    </div>
  );
}
