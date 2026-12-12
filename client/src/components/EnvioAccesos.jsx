// Propietarios › «📨 Enviar accesos a varios». La oficina confirma el correo
// y el WhatsApp de cada propietario y luego genera los enlaces de todos los
// marcados: el correo sale solo y el WhatsApp se abre uno por uno, en el chat
// privado de cada uno (cada enlace es personal). Ver server/src/routes/envioAccesos.js.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { mensajeAcceso } from './DatosAcceso.jsx';

const GRUPOS = [
  ['listos', '✅ Listos'],
  ['por_verificar', '☎️ Por verificar'],
  ['incompletos', '⚠️ Datos incompletos'],
  ['enviados', '📨 Enviados'],
  ['ya_entran', '🙂 Ya entran'],
];
const AYUDA = {
  listos: 'Su correo y su WhatsApp ya están confirmados y todavía no entran a la app. Márcalos y toca «Generar enlaces».',
  por_verificar: 'Llama o escríbele para confirmar que ese correo y ese WhatsApp son suyos. Si están bien, toca «✓ Datos confirmados» y pasa a «Listos». Si algo está mal, corrígelo en «Editar» de su ficha.',
  incompletos: 'Les falta algo para poder enviarles el acceso. Búscalos en la lista de Propietarios y corrígelo en «Editar»; luego vuelve aquí.',
  enviados: 'Ya se les envió su enlace, pero todavía no han entrado. Si venció (dura 7 días) o no les llegó, márcalos y envíalo otra vez.',
  ya_entran: 'Ya crearon su contraseña y entran a la app. No se les envía nada y su contraseña sigue igual.',
};
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleString('es-DO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
const canales = (c) => String(c || '').split(',').filter(Boolean).map((x) => (x === 'correo' ? 'correo' : 'WhatsApp')).join(' y ');
const primerNombre = (n) => String(n || '').trim().split(/\s+/)[0] || '';
const mensajeConfirmar = (p) => `Hola ${primerNombre(p.nombre)}, le escribimos de la oficina del Centro de Retiro Lomas Lindas. Vamos a enviarle su acceso a la plataforma y queremos confirmar sus datos: ¿su correo es ${p.email}? ¿Y este es su número de WhatsApp? Gracias.`;

export default function EnvioAccesos({ onCerrar }) {
  const [datos, setDatos] = useState(null);
  const [max, setMax] = useState(50);
  const [grupo, setGrupo] = useState('listos');
  const [marcados, setMarcados] = useState(() => new Set());
  const [conCorreo, setConCorreo] = useState(true);
  const [busca, setBusca] = useState('');
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [generando, setGenerando] = useState(false);
  const [resultados, setResultados] = useState(null);
  const [abiertos, setAbiertos] = useState(() => new Set()); // WhatsApp ya abierto

  const cargar = () => api.get('/envio-accesos').then((r) => { setDatos(r.propietarios); setMax(r.max || 50); }).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  const deGrupo = (g) => (datos || []).filter((p) => p.grupo === g);
  const t = busca.trim().toLowerCase();
  const visibles = deGrupo(grupo).filter((p) => !t || `${p.nombre} ${p.carnet || ''} ${p.email} ${p.propiedad || ''}`.toLowerCase().includes(t));
  const seleccionable = grupo === 'listos' || grupo === 'enviados';
  const marcadosAqui = visibles.filter((p) => marcados.has(p.id));

  function cambiarGrupo(g) { setGrupo(g); setMarcados(new Set()); setAviso(null); }
  function marcar(id) {
    setAviso(null);
    setMarcados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else if (n.size >= max) { setAviso(`Máximo ${max} por vez. Envía estos y luego marca el resto.`); return s; }
      else n.add(id);
      return n;
    });
  }
  function todos() {
    setAviso(null);
    if (marcadosAqui.length === visibles.length && visibles.length) { setMarcados(new Set()); return; }
    const ids = visibles.slice(0, max).map((p) => p.id);
    if (visibles.length > max) setAviso(`Se marcaron los primeros ${max} (máximo por vez). Envía estos y luego marca el resto.`);
    setMarcados(new Set(ids));
  }
  async function confirmar(p, si = true) {
    try {
      const n = await api.put(`/envio-accesos/${p.id}/verificado`, { verificado: si });
      setDatos((d) => d.map((x) => (x.id === n.id ? n : x)));
    } catch (e) { alert(e.message); }
  }
  async function generar() {
    const ids = [...marcados];
    if (!ids.length) return;
    if (!window.confirm(`¿Generar el enlace personal de ${ids.length} ${ids.length === 1 ? 'propietario' : 'propietarios'}${conCorreo ? ' y enviárselo a su correo' : ''}? Después podrás enviárselo por WhatsApp, uno por uno.`)) return;
    setGenerando(true); setError(null);
    try {
      const r = await api.post('/envio-accesos/enlaces', { ids, correo: conCorreo });
      setResultados(r.resultados); setMarcados(new Set()); setAbiertos(new Set());
      cargar();
    } catch (e) { setError(e.message); } finally { setGenerando(false); }
  }
  function abrirWhatsApp(r) {
    window.open(`https://wa.me/${r.ws}?text=${encodeURIComponent(mensajeAcceso(r))}`, '_blank');
    setAbiertos((s) => new Set(s).add(r.id));
    api.post(`/envio-accesos/${r.id}/whatsapp`).catch(() => {});
  }

  // ---- Resultado: enlaces listos, WhatsApp uno por uno ----
  if (resultados) {
    const listos = resultados.filter((r) => r.enlace);
    const correos = listos.filter((r) => r.correo === 'enviada').length;
    const siguiente = listos.find((r) => r.ws && !abiertos.has(r.id));
    return (
      <div className="modal-fondo" onClick={onCerrar}>
        <div className="modal ea-modal" onClick={(e) => e.stopPropagation()}>
          <h3>📨 Enlaces listos</h3>
          <p className="descripcion">
            {listos.length} {listos.length === 1 ? 'enlace generado' : 'enlaces generados'}
            {conCorreo ? ` · ${correos} ${correos === 1 ? 'correo enviado' : 'correos enviados'}` : ''}.
            {' '}Ahora toca <strong>«💬 WhatsApp»</strong> en cada uno: se abre su chat con el mensaje listo; envíalo y vuelve aquí para el siguiente.
          </p>
          <div className="ea-lista">
            {resultados.map((r) => (
              <div key={r.id} className={`ea-fila ${siguiente?.id === r.id ? 'ea-siguiente' : ''}`}>
                <div className="ea-datos">
                  <strong>{r.nombre}</strong>
                  {r.error ? <span className="tel-contacto-aviso">{r.error}</span> : (
                    <>
                      {r.correo && r.correo !== 'enviada'
                        ? <span className="ea-mal">📧 El correo no salió: envíaselo por WhatsApp.</span>
                        : <span className="ea-estado">{r.correo === 'enviada' ? '📧 ✓ Correo enviado' : '📧 Sin correo (no se pidió)'}</span>}
                      {abiertos.has(r.id) && <span className="ea-estado">💬 ✓ WhatsApp abierto</span>}
                    </>
                  )}
                </div>
                {r.enlace && r.ws && (
                  <button type="button" className={abiertos.has(r.id) ? 'secundario chico' : 'wa chico'} onClick={() => abrirWhatsApp(r)}>
                    {abiertos.has(r.id) ? '💬 Abrir otra vez' : siguiente?.id === r.id ? '💬 WhatsApp (siguiente)' : '💬 WhatsApp'}
                  </button>
                )}
              </div>
            ))}
          </div>
          {listos.length > 0 && !siguiente && <p className="tel-contacto-ok">✓ Ya abriste el WhatsApp de todos. Quedan en «📨 Enviados» hasta que entren a la app.</p>}
          <div className="pie-modal">
            <button type="button" className="secundario" onClick={() => { setResultados(null); setGrupo('enviados'); cargar(); }}>← Volver a la lista</button>
            <button type="button" onClick={onCerrar}>Listo</button>
          </div>
        </div>
      </div>
    );
  }

  // ---- Lista por grupos ----
  return (
    <div className="modal-fondo" onClick={onCerrar}>
      <div className="modal ea-modal" onClick={(e) => e.stopPropagation()}>
        <h3>📨 Enviar el acceso a varios propietarios</h3>
        <p className="descripcion">Solo salen los que todavía no entran a la app. A nadie se le cambia la contraseña. El enlace va a su correo automáticamente y por WhatsApp a su chat privado, uno por uno.</p>
        {error && <p className="error">{error}</p>}
        {!datos ? <div className="cargando">Cargando propietarios…</div> : (
          <>
            <div className="periodo-chips" role="group" aria-label="Grupos">
              {GRUPOS.map(([g, txt]) => (
                <button type="button" key={g} className={`periodo-chip ${grupo === g ? 'sel' : ''}`} aria-pressed={grupo === g} onClick={() => cambiarGrupo(g)}>
                  {txt} ({deGrupo(g).length})
                </button>
              ))}
            </div>
            <p className="ea-ayuda">{AYUDA[grupo]}</p>
            <input type="search" className="ea-buscar" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nombre, carnet o correo…" aria-label="Buscar en la lista" />
            {seleccionable && visibles.length > 0 && (
              <label className="ag-check ea-todos"><input type="checkbox" checked={marcadosAqui.length === visibles.length} onChange={todos} /> Marcar todos ({visibles.length})</label>
            )}
            <div className="ea-lista">
              {visibles.length === 0 && <p className="descripcion">{t ? 'Nadie coincide con la búsqueda. Borra lo escrito para ver a todos.' : 'No hay nadie en este grupo.'}</p>}
              {visibles.map((p) => (
                <div key={p.id} className="ea-fila">
                  {seleccionable && <input type="checkbox" className="ea-check" checked={marcados.has(p.id)} onChange={() => marcar(p.id)} aria-label={`Marcar a ${p.nombre}`} />}
                  <div className="ea-datos">
                    <strong>{p.nombre}{p.carnet ? <small> · Carnet {p.carnet}</small> : null}</strong>
                    {grupo !== 'ya_entran' && (
                      <span className="ea-contacto">📧 {p.email || '—'} · 📱 {p.telefono || '—'}</span>
                    )}
                    {grupo === 'incompletos' && p.problemas.map((x) => <span key={x} className="tel-contacto-aviso">{x}</span>)}
                    {(grupo === 'listos' || grupo === 'enviados') && p.verificado_en && (
                      <span className="ea-estado">✓ Confirmado por {p.verificado_por} el {fechaHora(p.verificado_en)}
                        {' '}<button type="button" className="av-link" onClick={() => confirmar(p, false)}>Quitar</button></span>
                    )}
                    {grupo === 'enviados' && <span className="ea-estado">📨 Enviado el {fechaHora(p.enviado_en)}{canales(p.enviado_por) ? ` por ${canales(p.enviado_por)}` : ''}</span>}
                  </div>
                  {grupo === 'por_verificar' && (
                    <div className="ea-acciones">
                      <a className="secundario chico boton-enlace" href={`tel:${String(p.telefono).replace(/[^\d+]/g, '')}`}>📞 Llamar</a>
                      <a className="secundario chico boton-enlace" href={`https://wa.me/${p.ws}?text=${encodeURIComponent(mensajeConfirmar(p))}`} target="_blank" rel="noreferrer">💬 Preguntarle</a>
                      <button type="button" className="chico" onClick={() => confirmar(p)}>✓ Datos confirmados</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {aviso && <p className="tel-contacto-aviso">{aviso}</p>}
        <div className="pie-modal">
          <button type="button" className="secundario" onClick={onCerrar}>Cerrar</button>
          {seleccionable && (
            <>
              <label className="ag-check ea-correo"><input type="checkbox" checked={conCorreo} onChange={(e) => setConCorreo(e.target.checked)} /> También por correo</label>
              <button type="button" onClick={generar} disabled={!marcados.size || generando}>
                {generando ? 'Generando…' : `Generar enlaces (${marcados.size})`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
