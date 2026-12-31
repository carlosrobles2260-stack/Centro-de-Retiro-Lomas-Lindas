// ERP: publicar avisos de seguridad para los residentes (oficina, supervisor y
// jefe de garita). Sin nombres de vecinos: es un aviso general.
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import TextoDictado from '../components/TextoDictado.jsx';
import { AvisoTarjeta, NIVEL } from '../components/AvisosSeguridad.jsx';
import { TEMAS } from '../components/Temas.jsx';

export default function AvisosSeguridadPagina() {
  const [lista, setLista] = useState(null);
  const VACIO = { titulo: '', mensaje: '', nivel: 'precaucion', vigente_hasta: '', tema: 'auto' };
  const [f, setF] = useState(VACIO);
  const [abierto, setAbierto] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const cargar = () => api.get('/avisos-seguridad').then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);
  const pon = (k, v) => setF((x) => ({ ...x, [k]: v }));
  async function publicar(e) {
    e.preventDefault(); setError(null);
    try {
      const r = await api.post('/avisos-seguridad', f);
      setMsg(`✅ Aviso publicado. Les llegó a ${r.avisados} residentes en la campanita.`);
      setF(VACIO); setAbierto(false); cargar();
    } catch (err) { setError(err.message); }
  }
  async function retirar(a) {
    if (!window.confirm(`¿Retirar el aviso «${a.titulo}»? Dejará de verse en el portal.`)) return;
    try { await api.del(`/avisos-seguridad/${a.id}`); cargar(); } catch (err) { alert(err.message); }
  }
  return (
    <div className="avisos-seg">
      <h2>Avisos de seguridad</h2>
      <p className="descripcion">Avisos para propietarios e inquilinos: les llegan a la campanita y al celular. <b>No pongas nombres de vecinos</b>: es un aviso general.</p>
      {msg && <p className="ok-msg">{msg}</p>}
      {!abierto ? <button type="button" className="den-nueva" onClick={() => { setMsg(null); setAbierto(true); }}>📢 Publicar aviso</button> : (
        <form className="card" onSubmit={publicar} style={{ marginBottom: 14 }}>
          <div className="campo"><label>Nivel</label>
            <div className="pv-chips">{Object.entries(NIVEL).map(([k, [i, t]]) => (
              <button type="button" key={k} className={`pv-chip ${f.nivel === k ? 'sel' : ''}`} onClick={() => pon('nivel', k)}>{i} {t}</button>
            ))}</div>
          </div>
          <div className="campo"><label>Título *</label><input value={f.titulo} onChange={(e) => pon('titulo', e.target.value)} maxLength={120} required placeholder="Ej.: Personas sospechosas en la calle 3" /></div>
          <div className="campo"><label>Mensaje *</label><TextoDictado rows={3} value={f.mensaje} onChange={(v) => pon('mensaje', v)} required placeholder="Qué pasa y qué deben hacer los residentes." /></div>
          <div className="campo"><label>Tema</label>
            <div className="pv-chips">{[['auto', '✨ Automático'], ['general', '📢 General'], ...Object.entries(TEMAS).map(([k, v]) => [k, `${v.i} ${v.t}`])].map(([k, t]) => (
              <button type="button" key={k} className={`pv-chip ${f.tema === k ? 'sel' : ''}`} onClick={() => pon('tema', k)}>{t}</button>
            ))}</div>
            <small className="descripcion">Los avisos de religión o política no les llegan a los residentes que los desactivaron en su perfil. «Automático» los reconoce por el texto.</small>
          </div>
          <div className="campo"><label>Mostrar en el Inicio hasta (opcional)</label><input type="date" value={f.vigente_hasta} onChange={(e) => pon('vigente_hasta', e.target.value)} /></div>
          {error && <p className="error">{error}</p>}
          <div className="pv-botones"><button type="submit">📢 Publicar a los residentes</button><button type="button" className="secundario" onClick={() => setAbierto(false)}>Cancelar</button></div>
        </form>
      )}
      {!lista ? <div className="cargando">Cargando…</div> : lista.length === 0
        ? <div className="card"><p className="descripcion" style={{ margin: 0 }}>Aún no hay avisos publicados.</p></div>
        : lista.map((a) => <AvisoTarjeta key={a.id} a={a} acciones={<button type="button" className="av-link" onClick={() => retirar(a)}>Retirar aviso</button>} />)}
    </div>
  );
}
